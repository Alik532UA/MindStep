// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MatchMove, MatchSetup, MatchSnapshot } from './matchLog';

/**
 * ЧАС ПОЧАТКУ ХОДУ. Свій щойно записаний хід база віддає одразу, але ще без часу:
 * `serverTimestamp()` доїжджає другим знімком, а доти поле дорівнює `null`.
 */
let emit: (snapshot: MatchSnapshot) => void = () => {};

vi.mock('./FirestoreMatchLog', () => ({
	FirestoreMatchLog: class {
		watch(callback: typeof emit) {
			emit = callback;
			return () => {};
		}
		cleanup() {}
	}
}));
vi.mock('./matchLogSideChannel', () => ({
	MatchLogSideChannel: class {
		side = { over: null, votes: {}, finishRequests: {}, claim: null };
		rawDocs = new Map();
		watch() {}
		recompute() {}
		cleanup() {}
	}
}));
vi.mock('#lib/services/serverClock.ts', () => ({ serverNow: () => Date.now() + 5_000 }));
vi.mock('#lib/services/logService.svelte.ts', () => ({
	logService: new Proxy({}, { get: () => () => {} })
}));

const { MatchLogGameStateSync } = await import('./MatchLogGameStateSync');

const START = 1_000_000;
const player = (id: number) => ({ id, name: `P${id}`, color: '#fff', score: 0, type: 'human', isComputer: false });
const setup = {
	seed: 1,
	segment: 1,
	boardSize: 4,
	players: [player(1), player(2)],
	playerIds: ['me', 'him'],
	settings: { blockModeEnabled: false, blockOnVisitCount: 0, boardSize: 4 },
	startCell: { row: 0, col: 0 },
	startedAt: START
} as unknown as MatchSetup;
const move = (seq: number, by: string, direction: string, at: unknown) =>
	({ segment: 1, seq, by, direction, distance: 1, at }) as unknown as MatchMove;

describe('MatchLogGameStateSync: коли почався хід', () => {
	let sync: InstanceType<typeof MatchLogGameStateSync>;
	const startedAt = (moves: MatchMove[]) => {
		emit({ setup, moves, lastSegment: 1 });
		return sync.pullSync()?.updatedAt;
	};

	beforeEach(async () => {
		vi.useFakeTimers({ now: START + 25_000 });
		sync = new MatchLogGameStateSync('me');
		const ready = sync.initialize('room');
		emit({ setup, moves: [], lastSegment: 1 });
		await ready;
	});
	afterEach(() => void vi.useRealTimers());

	it('свій хід, якого сервер ще не позначив часом, починає хід суперника ЗАРАЗ', () => {
		expect(startedAt([move(1, 'me', 'down', null)])).toBe(START + 30_000);
	});

	it('підтверджений хід дає час сервера', () => {
		expect(startedAt([move(1, 'me', 'down', START + 26_000)])).toBe(START + 26_000);
	});

	it('відкинутий хід без часу відліку не зсуває', () => {
		const moves = [move(1, 'me', 'down', START + 26_000), move(2, 'me', 'down', null)];
		expect(startedAt(moves)).toBe(START + 26_000);
	});
});
