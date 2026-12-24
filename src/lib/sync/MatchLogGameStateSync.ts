import { logService } from '#lib/services/logService.svelte.ts';
import { serverNow } from '#lib/services/serverClock.ts';
import { gameSettingsState } from '#lib/stores/gameSettingsState.svelte.ts';
import { FirstSnapshotGate } from './firstSnapshotGate';
import { FirestoreMatchLog } from './FirestoreMatchLog';
import { replayMatch, initialState, rulesOf } from './matchReplay';
import { segmentOf, toTimestampMs, type MatchLog, type MatchMove, type MatchSetup, type MatchSnapshot } from './matchLog';
import { MatchLogSideChannel } from './matchLogSideChannel';
import type {
	IGameStateSync,
	SyncableGameState,
	GameStateSyncCallback,
	GameStateSyncEvent,
	VoteType
} from './gameStateSync.interface';
import type { MoveDirectionType } from '#lib/models/Piece.ts';
import type { Player } from '#lib/models/player.ts';

/**
 * Синхронізація онлайн-партії через ЖУРНАЛ ХОДІВ.
 *
 * Замінює `FirebaseGameStateSync`, який тримав усю партію полем `gameState`
 * одного документа. Різниця не в реалізації, а в тому, ЩО лежить у базі:
 *
 * | | було | стало |
 * |---|---|---|
 * | стан партії | поле `gameState`, пишуть обидва | **не зберігається** — перепрогін журналу |
 * | хід | перезапис усього стану | окремий документ `moves/{seq}`, лише створити |
 * | голос | поле в `gameState` | власний документ `votes/{playerId}` |
 * | кінець партії | поле в `gameState` | `matchOver` у кімнаті, пише господар |
 *
 * **Що це полагодило.**
 *
 *  1. *Правило доступу.* Документ без власника вимагав `allow write: if true`.
 *     Тепер у кожного запису є автор, і правило звужене до нього.
 *  2. *Перетирання.* Двоє більше не пишуть той самий документ: ходи — різні
 *     документи, голоси — різні документи. Зникає і межа «~1 запис/с».
 *  3. *«Що нового».* Раніше це виводили порівнянням довжини `moveQueue`, і
 *     кожен злитий чи переставлений снапшот означав втрачену або двічі показану
 *     подію. Тепер стан — детермінована функція журналу, тож він просто
 *     перераховується.
 *
 * **Інтерфейс `IGameStateSync` лишився тим самим навмисно.** Він і був швом:
 * решта онлайн-коду говорить `SyncableGameState`, а звідки цей стан узявся —
 * прочитаний із бази чи обчислений із журналу — її не стосується. Завдяки цьому
 * заміна моделі не розповзлася по грі.
 */
export class MatchLogGameStateSync implements IGameStateSync {
	#roomId: string | null = null;
	#myPlayerId: string;
	#log: MatchLog | null = null;
	#unwatch: (() => void) | null = null;
	#sideChannel: MatchLogSideChannel;
	#subscribers = new Set<GameStateSyncCallback>();

	#snapshot: MatchSnapshot = { setup: null, moves: [], lastSegment: 0 };
	#gate: FirstSnapshotGate | null = null;
	#lastScopeKey = '';
	#connected = false;

	constructor(myPlayerId: string) {
		this.#myPlayerId = myPlayerId;
		this.#sideChannel = new MatchLogSideChannel(myPlayerId);
	}

	get sessionId(): string | null {
		return this.#roomId;
	}

	get isConnected(): boolean {
		return this.#connected;
	}

	/** Номер, під яким піде наступний хід. Журнал відкине повтор сам. */
	get nextSeq(): number {
		return this.#snapshot.moves.length > 0
			? Math.max(...this.#snapshot.moves.map((move) => move.seq)) + 1
			: 1;
	}

	get hasMatch(): boolean {
		return this.#snapshot.setup !== null;
	}

	/** Номер поточного відрізка. Входить у ключ кожного ходу. */
	get #segment(): number {
		return segmentOf(this.#snapshot.setup);
	}

	/**
	 * Під'єднатися до кімнати й ДОЧЕКАТИСЯ першого серверного знімка.
	 *
	 * Доки він не прийшов, `pullState()` не має права відповідати «партії немає»:
	 * господар за такою відповіддю починав нову, і F5 стирав живу партію всім.
	 *
	 * Кидає, якщо знімка немає. Почати партію «про всяк випадок» — це і є та вада.
	 */
	async initialize(sessionId?: string): Promise<void> {
		if (!sessionId) throw new Error('MatchLogGameStateSync: потрібен roomId');
		this.#roomId = sessionId;
		this.#log = new FirestoreMatchLog(sessionId);

		const gate = new FirstSnapshotGate();
		this.#gate = gate;

		this.#unwatch = this.#log.watch((snapshot) => {
			this.#snapshot = snapshot;
			const nextScope = `${segmentOf(snapshot.setup)}:${snapshot.setup?.seed ?? 0}`;
			if (this.#lastScopeKey && this.#lastScopeKey !== nextScope) {
				this.#sideChannel.recompute(this.#segment, this.#snapshot.setup?.seed);
				const mine = this.#sideChannel.rawDocs.get(this.#myPlayerId);
				if (mine && (mine.segment !== this.#segment || mine.seed !== (snapshot.setup?.seed ?? 0))) {
					void this.#sideChannel.clearMine(this.#scope);
				}
			}
			this.#lastScopeKey = nextScope;
			gate.open();
			this.#emitState();
		}, (error) => {
			gate.fail(error);
			if (!this.#connected) return;
			this.#connected = false;
			this.#notify({ type: 'connection_lost' });
		});
		this.#sideChannel.watch(
			sessionId,
			() => ({ segment: this.#segment, seed: this.#snapshot.setup?.seed }),
			() => this.#emitState(),
			() => {
				this.#connected = false;
				this.#notify({ type: 'connection_lost' });
			}
		);
		try {
			await gate.wait();
		} catch (error) {
			await this.cleanup();
			throw error;
		}
		this.#connected = true;
		logService.init(`[MatchLogGameStateSync] під'єднано до кімнати ${sessionId}`);
	}

	/**
	 * Почати партію: записати опис і стерти журнал. Кличе ГОСПОДАР.
	 *
	 * Зерно тут — єдине джерело початкової розкладки. Одне число замість усього
	 * стану дошки, і саме воно робить дошку однаковою в усіх без обміну станом.
	 */
	get #scope(): { segment: number; seed: number } {
		return { segment: this.#segment, seed: this.#snapshot.setup?.seed ?? 0 };
	}

	async startMatch(
		players: Player[],
		boardSize: number,
		options: {
			seed?: number;
			startCell?: { row: number; col: number };
			startTurnIndex?: number;
			/** Підписи місць — `auth.uid` кожного гравця в порядку `players`. */
			playerIds?: string[];
		} = {}
	): Promise<void> {
		if (!this.#log) return;
		const settings = gameSettingsState.state;
		const setup: MatchSetup = {
			seed: options.seed ?? Math.floor(Math.random() * 2 ** 31),
			/*
			 * НАСТУПНИЙ відрізок, а не стертий журнал.
			 *
			 * Ходи попередніх відрізків лишаються в базі назавжди — саме тому їх не
			 * треба ні читати, ні видаляти, — а перепрогін бере лише ті, чий сегмент
			 * збігається з цим числом (CLOUD-DATABASE-v8 § 8.7).
			 */
			segment: this.#snapshot.lastSegment + 1,
			boardSize,
			/*
			 * Рахунок обнуляється тут, а не в перепрогоні. Різниця важлива: свіжа
			 * партія починається з нуля, а ПРОДОВЖЕННЯ після «немає ходів» передає
			 * накопичений рахунок через `players` — і перепрогін бере його як є.
			 */
			players: players.map((player) => ({
				...player,
				score: options.startCell ? player.score : 0
			})),
			/*
			 * БЕЗ ЦЬОГО РЯДКА ПАРТІЯ НЕ ЙДЕ ВЗАГАЛІ: перепрогін не зіставить підпис
			 * ходу (`auth.uid`) з місцем і відкине геть усі ходи, не сказавши нічого.
			 */
			...(options.playerIds ? { playerIds: options.playerIds } : {}),
			settings: {
				blockModeEnabled: settings.blockModeEnabled,
				blockOnVisitCount: settings.blockOnVisitCount,
				boardSize
			},
			...(options.startCell ? { startCell: options.startCell } : {}),
			...(options.startTurnIndex !== undefined ? { startTurnIndex: options.startTurnIndex } : {})
		};
		if (await this.#log.start(setup)) await this.#sideChannel.clearAll();
	}

	/**
	 * Продовжити партію після «немає ходів»: нові лічильники, та сама позиція,
	 * той самий рахунок, наступна черга.
	 *
	 * У моделі журналу це НОВИЙ ВІДРІЗОК, а не правка стану — опис переписується,
	 * журнал стирається. Тому обнулення лічильників відвідувань не потребує
	 * жодного «скинути поле»: їх просто немає в новому відрізку.
	 */
	async continueMatch(): Promise<void> {
		const current = this.pullSync();
		if (!current || !this.#snapshot.setup) return;

		const board = current.boardState;
		const next =
			(current.playerState.currentPlayerIndex + 1) % current.playerState.players.length;

		await this.startMatch(current.playerState.players, board.boardSize, {
			seed: this.#snapshot.setup.seed,
			startCell: { row: board.playerRow ?? 0, col: board.playerCol ?? 0 },
			startTurnIndex: next,
			/*
			 * Підписи ПЕРЕНОСЯТЬСЯ, а не збираються заново: склад відрізка той самий,
			 * а зібрані заново вони залежали б від поточного списку кімнати — і той,
			 * хто вийшов між відрізками, зсунув би місця решті.
			 */
			...(this.#snapshot.setup.playerIds ? { playerIds: this.#snapshot.setup.playerIds } : {})
		});
	}

	/**
	 * Дописати хід.
	 *
	 * `false` означає, що номер уже зайнятий — тобто цей хід НЕ відбувся. Не
	 * помилка: журнал і є правда, а клієнтської перевірки «чи вільний номер» тут
	 * немає навмисно — між перевіркою й записом лежить мережа.
	 */
	async appendMove(direction: MoveDirectionType, distance: number): Promise<boolean> {
		if (!this.#log || !this.#snapshot.setup) return false;
		const move: MatchMove = {
			segment: this.#segment,
			seq: this.nextSeq,
			by: this.#myPlayerId,
			direction,
			distance
		};
		return this.#log.append(move);
	}

	/**
	 * Стан партії — обчислений, а не прочитаний.
	 *
	 * Повертає `null`, доки господар не написав опис: партії ще немає, і показувати
	 * нема чого.
	 */
	getPlayerSeatIndex(playerId: string): number | null {
		const ids = this.#snapshot.setup?.playerIds;
		return ids ? ids.indexOf(playerId) : null;
	}

	pullSync(): SyncableGameState | null {
		const setup = this.#snapshot.setup;
		if (!setup) return null;

		/*
		 * ПРАВИЛА БЕРУТЬСЯ З ОПИСУ ПАРТІЇ, А НЕ З МОЇХ НАЛАШТУВАНЬ.
		 *
		 * Законність ходу залежить від `blockModeEnabled`, `blockOnVisitCount` і
		 * розміру дошки. Доти сюди йшов ЛОКАЛЬНИЙ стан налаштувань — тобто той
		 * самий журнал у двох браузерах міг згорнутися в різні дошки, і вся
		 * властивість «сервер для узгодження не потрібен» трималася лише на тому,
		 * що налаштування випадково збігаються.
		 *
		 * Заміряно 2026-08-25 у грі вдвох: після перезавантаження сторінки господар
		 * відкинув хід гостя, який гість застосував, — двоє з одного журналу
		 * побачили різну чергу. Решта полів `GameSettingsState` (мова, звук,
		 * показ дошки) на законність не впливають і лишаються місцевими.
		 */
		const replayed = replayMatch(setup, this.#snapshot.moves, rulesOf(setup, gameSettingsState.state));

		/*
		 * ВІДКИНУТИЙ ХІД МУСИТЬ БУТИ ЧУТНИМ.
		 *
		 * Один-два — це нормальна робота правил: хід позачергово, хід у заблоковану
		 * клітинку. А от коли відкинуто ВСЕ, це вже не про правила, а про те, що
		 * перепрогін не впізнає підписів — саме так виглядав дефект, за якого дошка
		 * не рухалася жодного разу й не було ні помилки, ні попередження.
		 */
		if (replayed.rejected.length > 0) {
			const all = replayed.applied === 0;
			const signatures = [...new Set(replayed.rejected.map((move) => move.by))].join(', ');
			logService[all ? 'error' : 'state'](
				`[MatchLog] перепрогін відкинув ${replayed.rejected.length} ` +
					`${all ? 'ходів — УСІ до одного' : 'хід(ів)'}; підписи: ${signatures}; ` +
					`місця: ${(setup.playerIds ?? setup.players.map((p) => String(p.id))).join(', ')}`
			);
		}

		const rejectedSet = new Set(replayed.rejected);
		let lastAppliedAt = 0;
		for (let i = this.#snapshot.moves.length - 1; i >= 0; i--) {
			const move = this.#snapshot.moves[i];
			if (!rejectedSet.has(move)) {
				// `null` — свій хід, якому сервер ще не проставив час: він щойно зроблений.
				// Без цього відлік суперника починався б від ПОПЕРЕДНЬОГО ходу.
				lastAppliedAt = move.at === null ? serverNow() : toTimestampMs(move.at);
				if (lastAppliedAt > 0) break;
			}
		}

		return {
			boardState: replayed.boardState,
			playerState: replayed.playerState,
			scoreState: replayed.scoreState,
			settings: setup.settings,
			// Версія = скільки ходів застосовано. Монотонна за побудовою, тож
			// «регресія версії» тут неможлива в принципі.
			version: replayed.applied,
			updatedAt: lastAppliedAt || toTimestampMs(setup.startedAt),
			gameOver: this.#sideChannel.side.over,
			noMovesVotes: this.#sideChannel.side.votes,
			finishRequests: this.#sideChannel.side.finishRequests,
			noMovesClaim: this.#sideChannel.side.claim
		};
	}

	async pullState(): Promise<SyncableGameState | null> {
		return this.pullSync();
	}

	/**
	 * Сумісність з інтерфейсом: у моделі журналу «запхати стан» не існує.
	 *
	 * Стан обчислюється, тож із усього, що приходить сюди, до бази потрапляє лише
	 * те, що журналом не виводиться: кінець партії й заявка «немає ходів».
	 */
	async pushState(state: SyncableGameState): Promise<void> {
		await this.patchState(state);
	}

	async patchState(updates: Partial<SyncableGameState>): Promise<void> {
		if (!this.#roomId) return;

		if (updates.gameOver !== undefined) await this.#sideChannel.writeOver(updates.gameOver, this.#scope);
		if (updates.noMovesClaim !== undefined) await this.#sideChannel.writeMine({ claim: updates.noMovesClaim }, this.#scope);
		if (updates.settings) await this.#sideChannel.writeSettings(updates.settings);

		// Порожній обʼєкт голосів означає «скинути голосування» — це робить
		// господар після того, як більшість вирішила продовжити.
		if (updates.noMovesVotes && Object.keys(updates.noMovesVotes).length === 0) {
			await this.#sideChannel.clearAll();
		}
	}

	/** Голос гравця — його ВЛАСНИЙ документ, тож перетирати нема чого. */
	async updateVote(playerId: string, vote: VoteType): Promise<void> {
		await this.#sideChannel.writeMine({ vote }, this.#scope, playerId);
	}

	async updateFinishRequest(playerId: string, requested: boolean): Promise<void> {
		await this.#sideChannel.writeMine({ finishRequested: requested }, this.#scope, playerId);
	}

	/**
	 * Історичний метод інтерфейсу. У моделі журналу хід дописує `appendMove`, і
	 * окремої «копії ходу» більше не існує — вона й була дублюванням.
	 */
	async pushMove(): Promise<void> {
		/* нічого: журнал уже містить хід */
	}

	subscribe(callback: GameStateSyncCallback): () => void {
		this.#subscribers.add(callback);
		return () => this.#subscribers.delete(callback);
	}

	async cleanup(): Promise<void> {
		// Сторінку покинули, не дочекавшись: очікування не мусить висіти.
		this.#gate?.fail(new Error('MatchLogGameStateSync: під\'єднання скасовано'));
		this.#unwatch?.();
		this.#sideChannel.cleanup();
		this.#log?.cleanup();
		this.#unwatch = null;
		this.#log = null;
		this.#subscribers.clear();
		this.#connected = false;
		this.#roomId = null;
		this.#snapshot = { setup: null, moves: [], lastSegment: 0 };
		logService.init('[MatchLogGameStateSync] прибрано');
	}

	#emitState(): void {
		const state = this.pullSync();
		if (!state) return;
		this.#notify({ type: 'state_updated', state });
	}

	#notify(event: GameStateSyncEvent): void {
		this.#subscribers.forEach((callback) => {
			try {
				callback(event);
			} catch (error) {
				logService.error('[MatchLogGameStateSync] підписник кинув', error);
			}
		});
	}
}

/** Стан партії до першого ходу — потрібен, щоб показати дошку одразу. */
export { initialState as initialMatchState };

export function createMatchLogGameStateSync(myPlayerId: string): MatchLogGameStateSync {
	return new MatchLogGameStateSync(myPlayerId);
}
