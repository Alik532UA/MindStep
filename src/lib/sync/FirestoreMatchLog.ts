import type { DocumentReference, Unsubscribe } from 'firebase/firestore';
import {
	collection,
	doc,
	limit,
	onSnapshot,
	query,
	runTransaction,
	serverTimestamp,
	setDoc,
	where
} from '#lib/services/firebaseSdk.ts';
import { getFirestoreDb } from '#lib/services/firebaseService.ts';
import { logService } from '#lib/services/logService.svelte.ts';
import {
	liveSetup,
	moveKey,
	segmentOf,
	type MatchLog,
	type MatchMove,
	type MatchSetup,
	type MatchSnapshot
} from './matchLog';

/**
 * Журнал партії у Firestore.
 *
 * **Дві підписки, а не одна, і це навмисно.** Опис партії (`rooms/{id}.match`)
 * змінюється двічі за партію — на початку й на перезапуску. Журнал зростає на
 * кожен хід. Тримати їх в одному документі означало б перечитувати опис на
 * кожен хід і платити за це на кожному підписнику.
 *
 * **Кожен хід — окремий документ, і його можна лише СТВОРИТИ.** Звідси все
 * інше: журнал не переписати, хід не підписати чужим імʼям, повторний запис того
 * самого номера відкидає БАЗА (а не клієнт), і межа «~1 запис/с на документ» не
 * діє, бо документи різні. Доти обидва гравці писали той самий документ на
 * кожен хід — і впиралися і в контенцію, і в перетирання.
 */
export class FirestoreMatchLog implements MatchLog {
	#roomId: string;
	#setup: MatchSetup | null = null;
	#moves = new Map<string, MatchMove>();
	#listeners = new Set<(snapshot: MatchSnapshot) => void>();
	#errorListeners = new Set<(error: unknown) => void>();
	#unsubscribeRoom: Unsubscribe | null = null;
	#unsubscribeMoves: Unsubscribe | null = null;
	/** Чи вже приїхали ОБИДВА джерела. До того знімок віддавати не можна. */
	#gotRoom = false;
	#gotMoves = false;
	#movesSegment: number | null = null;

	constructor(roomId: string) {
		this.#roomId = roomId;
	}

	watch(onSnapshotCallback: (snapshot: MatchSnapshot) => void, onError?: (error: unknown) => void): () => void {
		this.#listeners.add(onSnapshotCallback);
		if (onError) this.#errorListeners.add(onError);
		if (this.#gotRoom && this.#gotMoves) onSnapshotCallback(this.#snapshot());
		this.#subscribe();
		return () => {
			this.#listeners.delete(onSnapshotCallback);
			if (onError) this.#errorListeners.delete(onError);
			if (this.#listeners.size === 0) this.cleanup();
		};
	}

	async append(move: MatchMove): Promise<boolean> {
		const db = getFirestoreDb();
		const ref = doc(db, 'rooms', this.#roomId, 'moves', moveKey(move.segment, move.seq));
		try {
			/*
			 * `setDoc` без merge на документ, який правило дозволяє лише СТВОРИТИ.
			 * Зайнятий номер відкидає база: клієнтської перевірки «а чи вільно» тут
			 * немає навмисно — між перевіркою й записом лежить мережа, і саме в цей
			 * проміжок два гравці й займали той самий номер.
			 */
			await setDoc(ref, { ...move, at: serverTimestamp() });
			return true;
		} catch (error) {
			const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code) : '';
			const denied =
				code === 'permission-denied' ||
				code === 'already-exists' ||
				(error instanceof Error && /permission|denied|already exists/i.test(error.message ?? ''));
			if (!denied) {
				/*
				 * Решту кидаємо далі. Загальний `catch { return false }` перетворював би
				 * будь-який дефект на «хід не пройшов» без слова в журналі — а це рівно
				 * той клас помилки, через який дошка чекає на те, чого не буде.
				 */
				logService.error('[FirestoreMatchLog] append failed', error);
				throw error;
			}
			logService.state(`[FirestoreMatchLog] seq ${move.seq} вже зайнятий — хід не відбувся`);
			return false;
		}
	}

	/**
	 * Почати новий відрізок — ОДНИМ записом одного поля.
	 *
	 * Доти тут стояло читання всього журналу плюс батч видалень, і це давало три
	 * дефекти одразу: платню за кожен хід удруге, межу батча 500 (партія довша за
	 * 499 ходів не перезапускалася взагалі) і `get()` на кімнату в правилі
	 * `delete`, по одному зверненню на кожен видалений хід при межі 20 звернень на
	 * батч — тобто перезапуск після довгої партії впирався у ПРАВИЛА, а не в код.
	 *
	 * Причина всіх трьох одна: видалення журналу суперечить самій моделі журналу.
	 * Тепер відрізок отримує наступний `segment`, старі ходи лишаються назавжди, а
	 * перепрогін їх не бачить. Атомарність § 8.6 виходить сама — записується одне
	 * поле, тож проміжку «опис уже новий, а ходи ще старі» не існує в принципі
	 * (CLOUD-DATABASE-v8 § 8.7).
	 */
	async start(setup: MatchSetup): Promise<boolean> {
		const db = getFirestoreDb();
		const roomRef = doc(db, 'rooms', this.#roomId);
		const segment = segmentOf(setup);

		/*
		 * ТРАНЗАКЦІЯ, бо «партії ще немає» — це твердження про базу, а не про мій
		 * останній знімок: інакше запізнілий клієнт перероздав би живу дошку всім.
		 *
		 * `update`, а не `set` із `merge`: злиття мапи лишало в новій партії
		 * `startCell` і `startTurnIndex` попередньої, і на меншій дошці перепрогін
		 * падав у всіх гравців.
		 */
		const started = await runTransaction(db, async (tx) => {
			const current = (await tx.get(roomRef)).data()?.match as MatchSetup | undefined;
			if (current && segmentOf(current) >= segment) return false;
			tx.update(roomRef, { match: { ...setup, segment, startedAt: serverTimestamp() } });
			return true;
		});
		if (!started) {
			logService.GAME_MODE(`[FirestoreMatchLog] відрізок ${segment} уже почато — лишаємо його`);
			return false;
		}

		logService.GAME_MODE(`[FirestoreMatchLog] відрізок ${segment} почато: seed ${setup.seed}`);
		return true;
	}

	cleanup(): void {
		this.#unsubscribeRoom?.();
		this.#unsubscribeMoves?.();
		this.#unsubscribeRoom = null;
		this.#unsubscribeMoves = null;
		this.#listeners.clear();
		this.#errorListeners.clear();
		this.#moves.clear();
		this.#gotRoom = false;
		this.#gotMoves = false;
		this.#movesSegment = null;
	}

	#notifyError(label: string, error: unknown): void {
		logService.error(`[FirestoreMatchLog] ${label}`, error);
		for (const listener of this.#errorListeners) listener(error);
	}

	#subscribe(): void {
		if (this.#unsubscribeRoom) return;
		const db = getFirestoreDb();
		const roomRef = doc(db, 'rooms', this.#roomId);

		/*
		 * ПЕРШИЙ знімок мусить бути СЕРВЕРНИЙ. З кешу кімната приходить застарілою
		 * або порожньою, і господар прочитав би це як «партії ще немає».
		 * `includeMetadataChanges` потрібен, щоб після кешу прийшов серверний знімок,
		 * навіть якщо вміст той самий.
		 */
		this.#unsubscribeRoom = onSnapshot(
			roomRef,
			{ includeMetadataChanges: true },
			(snapshot) => {
				if (!this.#gotRoom && snapshot.metadata.fromCache) return;
				const data = snapshot.data();
				this.#setup = (data?.match as MatchSetup | undefined) ?? null;
				const activeSegment = segmentOf(this.#setup);
				this.#gotRoom = true;
				if (this.#movesSegment !== activeSegment) {
					this.#subscribeMoves(roomRef, activeSegment);
				}
				this.#emit();
			},
			(error) => this.#notifyError('room subscription failed', error)
		);
	}

	#subscribeMoves(roomRef: DocumentReference, segment: number): void {
		this.#unsubscribeMoves?.();
		this.#moves.clear();
		this.#movesSegment = segment;
		this.#gotMoves = false;

		this.#unsubscribeMoves = onSnapshot(
			query(collection(roomRef, 'moves'), where('segment', '==', segment), limit(1000)),
			{ includeMetadataChanges: true },
			(snapshot) => {
				/*
				 * Читаємо ЗМІНИ й лише ПОТОЧНИЙ сегмент: `where('segment', '==', segment)`
				 * не завантажує ходи попередніх відрізків при повторному підключенні, а
				 * `docChanges()` віддає лише дельту нових ходів.
				 *
				 * Ключ мапи — ІДЕНТИФІКАТОР документа (`{segment}-{seq}`), а не число:
				 * `Number('001-000002')` дало б `NaN`, і всі ходи склалися б в один ключ.
				 */
				for (const change of snapshot.docChanges()) {
					if (change.type === 'removed') {
						this.#moves.delete(change.doc.id);
						continue;
					}
					const move = change.doc.data() as MatchMove;
					// Один номер — один хід. Другий документ із тим самим номером під іншою
					// назвою розвів би партію в різних гравців.
					if (change.doc.id === moveKey(move.segment ?? 0, move.seq)) {
						this.#moves.set(change.doc.id, move);
					}
				}
				// Зміни з кешу збираємо, але знімком вони стають лише після сервера.
				if (!this.#gotMoves && snapshot.metadata.fromCache) return;
				this.#gotMoves = true;
				this.#emit();
			},
			(error) => this.#notifyError('moves subscription failed', error)
		);
	}

	#snapshot(): MatchSnapshot {
		return {
			setup: liveSetup(this.#setup),
			lastSegment: segmentOf(this.#setup),
			// Порядок ЗАДАЄМО самі: покладатися на порядок, у якому приїхали
			// документи, означало б грати ту саму партію в різній послідовності на
			// різних пристроях.
			moves: [...this.#moves.values()]
				// Лише ПОТОЧНИЙ відрізок. Ходи попередніх лежать у журналі назавжди —
				// саме тому їх не треба видаляти, — але до стану цієї партії не належать.
				// Кімнати старішої збірки ходів без `segment` не мають, і `segmentOf`
				// трактує це як нуль.
				.filter((move) => (move.segment ?? 0) === segmentOf(this.#setup))
				.sort((a, b) => a.seq - b.seq)
		};
	}

	#emit(): void {
		// Доки не приїхали обидва джерела, знімок неповний: опис без ходів дав би
		// «партія щойно почалася», а ходи без опису — нічого.
		if (!this.#gotRoom || !this.#gotMoves) return;
		const snapshot = this.#snapshot();
		for (const listener of this.#listeners) listener(snapshot);
	}
}
