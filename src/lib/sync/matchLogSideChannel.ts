import type { Unsubscribe } from 'firebase/firestore';
import {
	collection,
	deleteField,
	doc,
	onSnapshot,
	serverTimestamp,
	setDoc,
	updateDoc
} from '#lib/services/firebaseSdk.ts';
import { getFirestoreDb } from '#lib/services/firebaseService.ts';
import { logService } from '#lib/services/logService.svelte.ts';
import type { SyncableGameState } from './gameStateSync.interface';
import { computeSideState, type ComputedSideState, type RawSideDoc } from './sideState';
import type { GameOverPayload } from '#lib/stores/gameOverState.svelte.ts';

/**
 * Додатковий канал стану онлайн-партії: голоси, заявки, завершення та налаштування кімнати.
 */
export class MatchLogSideChannel {
	rawDocs = new Map<string, RawSideDoc>();
	side: ComputedSideState = { votes: {}, finishRequests: {}, claim: null, over: null };
	#roomId: string | null = null;
	#myPlayerId: string;
	#unsubscribe: Unsubscribe | null = null;

	constructor(myPlayerId: string) {
		this.#myPlayerId = myPlayerId;
	}

	watch(
		roomId: string,
		getScope: () => { segment: number; seed: number | undefined },
		onUpdate: () => void,
		onConnectionLost: () => void
	): void {
		this.#roomId = roomId;
		const db = getFirestoreDb();
		this.#unsubscribe = onSnapshot(
			collection(doc(db, 'rooms', roomId), 'votes'),
			(snapshot) => {
				this.rawDocs.clear();
				snapshot.forEach((entry) => this.rawDocs.set(entry.id, entry.data() as RawSideDoc));
				const { segment, seed } = getScope();
				this.recompute(segment, seed);
				onUpdate();
			},
			(error) => {
				logService.error('[MatchLogGameStateSync] підписка на голоси впала', error);
				onConnectionLost();
			}
		);
	}

	recompute(segment: number, seed: number | undefined): void {
		this.side = computeSideState(this.rawDocs, segment, seed);
	}

	async writeMine(patch: Record<string, unknown>, scope: { segment: number; seed: number }, playerId = this.#myPlayerId): Promise<void> {
		if (!this.#roomId) return;
		await setDoc(
			doc(getFirestoreDb(), 'rooms', this.#roomId, 'votes', playerId),
			{ ...patch, ...scope, at: serverTimestamp() },
			{ merge: true }
		);
	}

	async clearMine(scope: { segment: number; seed: number }): Promise<void> {
		if (!this.#roomId) return;
		await setDoc(
			doc(getFirestoreDb(), 'rooms', this.#roomId, 'votes', this.#myPlayerId),
			{ vote: deleteField(), finishRequested: deleteField(), claim: deleteField(), over: deleteField(), ...scope },
			{ merge: true }
		).catch(() => {});
	}

	async writeOver(over: GameOverPayload | null | undefined, scope: { segment: number; seed: number }): Promise<void> {
		if (!this.#roomId) return;
		await setDoc(
			doc(getFirestoreDb(), 'rooms', this.#roomId, 'votes', this.#myPlayerId),
			over ? { over, ...scope, at: serverTimestamp() } : { over: deleteField() },
			{ merge: true }
		);
	}

	async writeSettings(settings: Partial<SyncableGameState['settings']>): Promise<void> {
		if (!this.#roomId) return;
		await updateDoc(doc(getFirestoreDb(), 'rooms', this.#roomId), {
			settings: { ...settings },
			lastActivity: Date.now()
		});
	}

	async clearAll(): Promise<void> {
		if (!this.#roomId) return;
		const db = getFirestoreDb();
		const ids = new Set([...Object.keys(this.side.votes), this.#myPlayerId]);
		await Promise.all(
			[...ids].map((id) =>
				setDoc(
					doc(db, 'rooms', this.#roomId!, 'votes', id),
					{ vote: deleteField(), finishRequested: deleteField(), claim: deleteField(), over: deleteField() },
					{ merge: true }
				).catch(() => {
					/* чужий документ прибрати не дадуть — і правильно */
				})
			)
		);
	}

	cleanup(): void {
		this.#unsubscribe?.();
		this.#unsubscribe = null;
		this.#roomId = null;
		this.rawDocs.clear();
		this.side = { votes: {}, finishRequests: {}, claim: null, over: null };
	}
}
