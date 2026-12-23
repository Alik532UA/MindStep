// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Room } from '#lib/types/online.ts';
import type { SyncableGameState } from '#lib/sync/gameStateSync.interface.ts';
import type { MoveDirectionType } from '#lib/models/Piece.ts';

const { clock, appendMoveMock, sendHeartbeatMock, showNotificationMock } = vi.hoisted(() => ({
	clock: { offset: 0 },
	appendMoveMock: vi.fn<() => Promise<boolean>>(),
	sendHeartbeatMock: vi.fn(async () => {}),
	showNotificationMock: vi.fn()
}));

vi.mock('#lib/services/roomService.ts', () => ({
	roomService: {
		getSession: () => ({ roomId: 'r1', playerId: 'uid-guest' }),
		getRoom: vi.fn(),
		subscribeToRoom: vi.fn(() => () => {})
	}
}));
vi.mock('#lib/services/room/roomPlayerService.ts', () => ({
	roomPlayerService: {
		sendHeartbeat: sendHeartbeatMock
	}
}));
vi.mock('#lib/services/notificationService.ts', () => ({
	notificationService: { show: showNotificationMock }
}));
vi.mock('#lib/services/endGameService.ts', () => ({
	endGameService: { endGame: vi.fn() }
}));
vi.mock('#lib/services/navigationService.ts', () => ({
	navigationService: { goTo: vi.fn() }
}));
vi.mock('#lib/services/noMovesService.ts', () => ({
	noMovesService: {}
}));
vi.mock('#lib/services/gameModeService.ts', () => ({
	gameModeService: {}
}));
vi.mock('#lib/services/logService.svelte.ts', () => ({
	logService: {
		GAME_MODE: vi.fn(),
		init: vi.fn(),
		score: vi.fn(),
		error: vi.fn(),
		warn: vi.fn(),
		presence: vi.fn(),
		state: vi.fn()
	}
}));
vi.mock('#lib/services/serverClock.ts', () => ({
	serverNow: () => Date.now() + clock.offset,
	syncServerClock: vi.fn()
}));
vi.mock('#lib/components/modals/ReconnectionModal.svelte', () => ({ default: {} }));

import { OnlineGameMode } from '../OnlineGameMode';
import { computeRemainingTurnSeconds, resolveInitiatorPlayerIndex } from './onlineGameHelpers';
import { playerState } from '#lib/stores/playerState.svelte.ts';
import { uiState } from '#lib/stores/uiState.svelte.ts';
import { boardState } from '#lib/stores/boardState.svelte.ts';

interface OnlineModeHarness {
	roomId: string | null;
	myPlayerId: string | null;
	myPlayerIndex: number;
	roomData: unknown;
	stateSync: {
		appendMove?: () => Promise<boolean>;
		getPlayerSeatIndex?: (uid: string) => number | null;
	};
	reconciler: { apply: (state: SyncableGameState) => void };
	matchController: { checkVotes: (state: SyncableGameState) => void };
	determineRole: () => void;
	applyRemoteState: (state: SyncableGameState) => void;
	handlePlayerMove: (direction: MoveDirectionType, distance: number, onEnd?: () => void) => Promise<void>;
}

const asHarness = (mode: OnlineGameMode): OnlineModeHarness => mode as unknown as OnlineModeHarness;

describe('OnlineGameMode guards', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		boardState.set(null);
		uiState.update((s) => ({ ...s, isGameOver: false }));
		playerState.set({
			players: [
				{ id: 1, name: 'Host', color: '#fff', score: 0, roundScore: 0, penaltyPoints: 0, bonusPoints: 0, bonusHistory: [], type: 'human', isComputer: false },
				{ id: 2, name: 'Guest', color: '#000', score: 0, roundScore: 0, penaltyPoints: 0, bonusPoints: 0, bonusHistory: [], type: 'human', isComputer: false }
			],
			currentPlayerIndex: 1
		});
	});

	it('блокує повторне надсилання ходу поки попередній appendMove у польоті', async () => {
		let resolveMove!: (value: boolean) => void;
		appendMoveMock.mockImplementation(() => new Promise<boolean>((r) => (resolveMove = r)));

		const mode = asHarness(new OnlineGameMode());
		mode.roomId = 'r1';
		mode.myPlayerId = 'uid-guest';
		mode.myPlayerIndex = 1;
		mode.stateSync = { appendMove: appendMoveMock };

		const first = mode.handlePlayerMove('up', 1);
		const second = mode.handlePlayerMove('up', 1);

		expect(appendMoveMock).toHaveBeenCalledTimes(1);

		resolveMove(true);
		await Promise.all([first, second]);

		appendMoveMock.mockResolvedValueOnce(true);
		await mode.handlePlayerMove('down', 1);
		expect(appendMoveMock).toHaveBeenCalledTimes(2);
	});

	it('скидає стан відправки і показує локалізоване сповіщення при збої мережі', async () => {
		appendMoveMock.mockRejectedValueOnce({ code: 'unavailable', message: 'offline' });

		const mode = asHarness(new OnlineGameMode());
		mode.roomId = 'r1';
		mode.myPlayerId = 'uid-guest';
		mode.myPlayerIndex = 1;
		mode.stateSync = { appendMove: appendMoveMock };

		const done = vi.fn();
		await mode.handlePlayerMove('left', 2, done);

		expect(done).toHaveBeenCalledTimes(1);
		expect(showNotificationMock).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));

		appendMoveMock.mockResolvedValueOnce(true);
		await mode.handlePlayerMove('left', 2);
		expect(appendMoveMock).toHaveBeenCalledTimes(2);
	});

	it('оновлює myPlayerIndex згідно setup.playerIds навіть після зміни хоста', () => {
		const mode = asHarness(new OnlineGameMode());
		mode.myPlayerId = 'uid-guest';
		mode.myPlayerIndex = 0;
		mode.stateSync = { getPlayerSeatIndex: (uid: string) => (uid === 'uid-guest' ? 1 : 0) };
		mode.reconciler = { apply: vi.fn() };
		mode.matchController = { checkVotes: vi.fn() };

		mode.applyRemoteState({
			boardState: {
				boardSize: 4,
				board: [
					[0, 0, 0, 0],
					[0, 0, 0, 0],
					[0, 0, 0, 0],
					[0, 0, 0, 0]
				],
				playerRow: 0,
				playerCol: 0,
				cellVisitCounts: { '0-0': 1 },
				moveHistory: [],
				moveQueue: []
			},
			playerState: playerState.state!,
			scoreState: { penaltyPoints: 0, movesInBlockMode: 0, jumpedBlockedCells: 0, distanceBonus: 0, noMovesBonus: 0 },
			settings: { boardSize: 4 },
			version: 1,
			updatedAt: 100
		});

		expect(mode.myPlayerIndex).toBe(1);
		expect(uiState.state.onlinePlayerIndex).toBe(1);
	});

	it('відкидає хід спостерігача (myPlayerIndex === -1)', async () => {
		const mode = asHarness(new OnlineGameMode());
		mode.myPlayerId = 'spectator-uid';
		mode.roomData = {
			hostId: 'uid-host',
			players: {
				'uid-host': { id: 'uid-host' },
				'uid-guest': { id: 'uid-guest' }
			}
		};
		mode.determineRole();
		mode.stateSync = { appendMove: appendMoveMock };

		expect(mode.myPlayerIndex).toBe(-1);
		await mode.handlePlayerMove('up', 1);
		expect(appendMoveMock).not.toHaveBeenCalled();
	});
});

describe('resolveInitiatorPlayerIndex', () => {
	const room = {
		hostId: 'b',
		players: { a: { id: 'a' }, b: { id: 'b' }, c: { id: 'c' } }
	} as unknown as Room;

	it('кожен із трьох має своє місце, а не «господар або перший»', () => {
		const seats = ['b', 'a', 'c'].map((uid) => resolveInitiatorPlayerIndex(room, uid));
		expect(seats).toEqual([0, 1, 2]);
		expect(resolveInitiatorPlayerIndex(room, 'stranger')).toBeUndefined();
	});

	it('опис партії головніший за склад кімнати, який міг змінитися', () => {
		const match = { getPlayerSeatIndex: (uid: string) => ['x', 'a', 'c', 'b'].indexOf(uid) };
		expect(resolveInitiatorPlayerIndex(room, 'b', match)).toBe(3);
		expect(resolveInitiatorPlayerIndex(room, 'stranger', match)).toBeUndefined();
	});
});

describe('computeRemainingTurnSeconds', () => {
	it('годинник, що поспішає на хід, не з’їдає часу на хід', () => {
		clock.offset = -30_000;
		const turnJustStarted = Date.now() - 30_000;
		expect(computeRemainingTurnSeconds(30, turnJustStarted)).toBe(30);
		clock.offset = 0;
	});
});
