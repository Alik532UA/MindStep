// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface SnapshotCall {
	target: { type: string; path: string; filters?: unknown[] };
	onNext: (snap: unknown) => void;
	unsub: ReturnType<typeof vi.fn>;
}

const subscriptions: SnapshotCall[] = [];

/** База на один документ: що лежить у кімнаті й що в неї пишуть. */
let stored: Record<string, unknown> | undefined;
const tx = {
	get: vi.fn(async () => ({ data: () => stored })),
	update: vi.fn((_ref: unknown, data: Record<string, unknown>) => {
		stored = { ...stored, ...data };
	})
};

const roomSnap = (match: unknown, fromCache = false) => ({
	metadata: { fromCache },
	data: () => (match ? { match } : {})
});
const movesSnap = (ids: Array<[string, number, number]>, fromCache = false) => ({
	metadata: { fromCache },
	docChanges: () =>
		ids.map(([id, segment, seq]) => ({
			type: 'added',
			doc: { id, data: () => ({ segment, seq, by: 'u1', direction: 'up', distance: 1 }) }
		}))
});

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
	runTransaction: vi.fn(async (_db, run) => run(tx)),
	serverTimestamp: vi.fn(() => ({ '.sv': 'timestamp' })),
	onSnapshot: vi.fn((target, _options, onNext) => {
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

		roomSub.onNext(roomSnap({ seed: 1, segment: 0, boardSize: 4, players: [] }));

		expect(subscriptions).toHaveLength(2);
		const seg0Sub = subscriptions[1];
		expect(seg0Sub.target.type).toBe('query');
		expect(seg0Sub.target.filters).toEqual([
			{ kind: 'where', field: 'segment', op: '==', value: 0 },
			{ kind: 'limit', count: 1000 }
		]);

		seg0Sub.onNext(movesSnap([['000-000001', 0, 1]]));

		// Переходимо до сегмента 1 — стара підписка має знятися
		roomSub.onNext(roomSnap({ seed: 2, segment: 1, boardSize: 4, players: [] }));

		expect(seg0Sub.unsub).toHaveBeenCalledTimes(1);
		expect(subscriptions).toHaveLength(3);
		const seg1Sub = subscriptions[2];
		expect(seg1Sub.target.filters).toEqual([
			{ kind: 'where', field: 'segment', op: '==', value: 1 },
			{ kind: 'limit', count: 1000 }
		]);

		seg1Sub.onNext(movesSnap([['001-000001', 1, 1]]));

		expect(snapshots).toEqual([
			{ segment: 0, seqs: [1] },
			{ segment: 1, seqs: [1] }
		]);

		stop();
		expect(roomSub.unsub).toHaveBeenCalledTimes(1);
		expect(seg1Sub.unsub).toHaveBeenCalledTimes(1);
	});

	it('знімок із кешу не видає за «партії немає»', () => {
		const seen: unknown[] = [];
		new FirestoreMatchLog('room-1').watch((snap) => seen.push(snap.setup?.seed ?? null));

		subscriptions[0].onNext(roomSnap(null, true));
		expect(seen, 'кеш порожній, сервер ще не відповів').toEqual([]);

		subscriptions[0].onNext(roomSnap({ seed: 7, segment: 0, boardSize: 4, players: [] }));
		subscriptions[1].onNext(movesSnap([['000-000001', 0, 1]], true));
		expect(seen, 'ходи поки що лише з кешу').toEqual([]);

		subscriptions[1].onNext(movesSnap([]));
		expect(seen).toEqual([7]);
	});

	it('закрита партія читається як «партії немає», а номер відрізка лишається', () => {
		const seen: unknown[] = [];
		new FirestoreMatchLog('room-1').watch((snap) => seen.push([snap.setup, snap.lastSegment]));
		subscriptions[0].onNext(roomSnap({ seed: 7, segment: 4, boardSize: 4, players: [], closed: true }));
		subscriptions[1].onNext(movesSnap([]));
		expect(seen).toEqual([[null, 4]]);
	});

	it('хід під чужою назвою документа не потрапляє в партію', () => {
		let seqs: number[] = [];
		new FirestoreMatchLog('room-1').watch((snap) => (seqs = snap.moves.map((m) => m.seq)));
		subscriptions[0].onNext(roomSnap({ seed: 7, segment: 0, boardSize: 4, players: [] }));
		subscriptions[1].onNext(movesSnap([['000-000001', 0, 1], ['0000-000001', 0, 1], ['zzz', 0, 2]]));
		expect(seqs).toEqual([1]);
	});

	it('start() не чіпає живої партії й не лишає полів минулої', async () => {
		const log = new FirestoreMatchLog('room-1');
		const next = { seed: 9, segment: 1, boardSize: 3, players: [], settings: {} } as never;

		stored = { match: { seed: 7, segment: 1, boardSize: 6 } };
		expect(await log.start(next), 'відрізок 1 уже зайнятий').toBe(false);
		expect(tx.update).not.toHaveBeenCalled();

		stored = { match: { seed: 7, segment: 0, boardSize: 6, startCell: { row: 5, col: 5 }, closed: true } };
		expect(await log.start(next)).toBe(true);
		expect(stored.match).not.toHaveProperty('startCell');
		expect(stored.match).not.toHaveProperty('closed');
	});
});
