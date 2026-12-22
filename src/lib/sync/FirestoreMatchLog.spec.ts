// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface SnapshotCall {
	target: { type: string; path: string; filters?: unknown[] };
	onNext: (snap: unknown) => void;
	unsub: ReturnType<typeof vi.fn>;
}

const subscriptions: SnapshotCall[] = [];

vi.mock('firebase/firestore', () => ({
	doc: vi.fn((_db, col, id) => ({ type: 'doc', path: `${col}/${id}` })),
	collection: vi.fn((parent, sub) => ({ type: 'collection', path: `${parent.path}/${sub}` })),
	where: vi.fn((field, op, value) => ({ kind: 'where', field, op, value })),
	limit: vi.fn((count) => ({ kind: 'limit', count })),
	query: vi.fn((col, ...constraints) => ({
		type: 'query',
		path: col.path,
		filters: constraints
	})),
	setDoc: vi.fn(async () => {}),
	serverTimestamp: vi.fn(() => ({ '.sv': 'timestamp' })),
	onSnapshot: vi.fn((target, onNext) => {
		const unsub = vi.fn();
		subscriptions.push({ target, onNext, unsub });
		return unsub;
	})
}));

vi.mock('#lib/services/firebaseService.ts', () => ({
	getFirestoreDb: () => ({})
}));

vi.mock('#lib/services/logService.svelte.ts', () => ({
	logService: { error: vi.fn(), state: vi.fn(), GAME_MODE: vi.fn() }
}));

const { loadFirebase } = await import('#lib/services/firebaseSdk.ts');
await loadFirebase();
const { FirestoreMatchLog } = await import('./FirestoreMatchLog');

describe('FirestoreMatchLog', () => {
	beforeEach(() => {
		subscriptions.length = 0;
		vi.clearAllMocks();
	});

	it('підписується лише на поточний segment і перепідписується при його зміні', () => {
		const log = new FirestoreMatchLog('room-1');
		const snapshots: Array<{ segment: number; seqs: number[] }> = [];

		const stop = log.watch((snap) => {
			snapshots.push({
				segment: snap.setup?.segment ?? 0,
				seqs: snap.moves.map((m) => m.seq)
			});
		});

		expect(subscriptions).toHaveLength(1);
		const roomSub = subscriptions[0];
		expect(roomSub.target.path).toBe('rooms/room-1');

		roomSub.onNext({
			data: () => ({
				match: { seed: 1, segment: 0, boardSize: 4, players: [] }
			})
		});

		expect(subscriptions).toHaveLength(2);
		const seg0Sub = subscriptions[1];
		expect(seg0Sub.target.type).toBe('query');
		expect(seg0Sub.target.filters).toEqual([
			{ kind: 'where', field: 'segment', op: '==', value: 0 },
			{ kind: 'limit', count: 1000 }
		]);

		seg0Sub.onNext({
			docChanges: () => [
				{
					type: 'added',
					doc: { id: '000-000001', data: () => ({ segment: 0, seq: 1, by: 'u1', direction: 'up', distance: 1 }) }
				}
			]
		});

		// Переходимо до сегмента 1 — стара підписка має знятися
		roomSub.onNext({
			data: () => ({
				match: { seed: 2, segment: 1, boardSize: 4, players: [] }
			})
		});

		expect(seg0Sub.unsub).toHaveBeenCalledTimes(1);
		expect(subscriptions).toHaveLength(3);
		const seg1Sub = subscriptions[2];
		expect(seg1Sub.target.filters).toEqual([
			{ kind: 'where', field: 'segment', op: '==', value: 1 },
			{ kind: 'limit', count: 1000 }
		]);

		seg1Sub.onNext({
			docChanges: () => [
				{
					type: 'added',
					doc: { id: '001-000001', data: () => ({ segment: 1, seq: 1, by: 'u2', direction: 'down', distance: 1 }) }
				}
			]
		});

		expect(snapshots).toEqual([
			{ segment: 0, seqs: [1] },
			{ segment: 1, seqs: [1] }
		]);

		stop();
		expect(roomSub.unsub).toHaveBeenCalledTimes(1);
		expect(seg1Sub.unsub).toHaveBeenCalledTimes(1);
	});
});
