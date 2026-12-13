// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Room } from '#lib/types/online.ts';

let rtdbCallback: ((statuses: Record<string, { state: string; last_changed: number }>) => void) | null = null;

vi.mock('#lib/components/modals/ReconnectionModal.svelte', () => ({ default: {} }));
vi.mock('#lib/services/timeService.ts', () => ({
	timeService: {
		pauseTurnTimer: vi.fn(),
		resumeTurnTimer: vi.fn()
	}
}));
vi.mock('#lib/services/presenceService.ts', () => ({
	presenceService: {
		trackPresence: vi.fn(() => () => {}),
		subscribeToRoomPresence: vi.fn((_roomId: string, cb: typeof rtdbCallback) => {
			rtdbCallback = cb;
			return () => {
				rtdbCallback = null;
			};
		}),
		setOffline: vi.fn(async () => {})
	}
}));
vi.mock('#lib/services/room/roomPlayerService.ts', () => ({
	roomPlayerService: {
		sendHeartbeat: vi.fn(async () => {}),
		updatePlayer: vi.fn(async () => {}),
		leaveRoom: vi.fn(async () => {})
	}
}));

import { OnlinePresenceManager } from './OnlinePresenceManager';
import { reconnectionState } from '#lib/stores/reconnectionState.svelte.ts';
import { roomPlayerService } from '#lib/services/room/roomPlayerService.ts';

function makeRoom(overrides: Partial<Room> = {}): Room {
	return {
		id: 'room-1',
		name: 'Room',
		hostId: 'host-1',
		status: 'playing',
		isPrivate: false,
		maxPlayers: 2,
		createdAt: 1000,
		players: {
			'host-1': { id: 'host-1', name: 'Host', color: '#fff', isReady: true, joinedAt: 1000 },
			'guest-1': { id: 'guest-1', name: 'Guest', color: '#000', isReady: true, joinedAt: 1000 }
		},
		settings: { boardSize: 4, blockModeEnabled: false, blockOnVisitCount: 1, moveTimeoutSeconds: 30 },
		...overrides
	} as Room;
}

describe('OnlinePresenceManager', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(100_000);
		rtdbCallback = null;
		reconnectionState.reset();
		vi.clearAllMocks();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('зберігає RTDB offline-сигнал хоста попри чергові оновлення Firestore кімнати', () => {
		const isHost = false;
		const room = makeRoom();
		const manager = new OnlinePresenceManager({
			roomId: 'room-1',
			myPlayerId: 'guest-1',
			isHost: () => isHost,
			getPlayers: () => Object.values(room.players)
		});

		manager.start();
		vi.advanceTimersByTime(5000);

		rtdbCallback?.({
			'host-1': { state: 'offline', last_changed: 105_000 },
			'guest-1': { state: 'online', last_changed: 100_000 }
		});
		expect(reconnectionState.state.players.map((p) => p.id)).toEqual(['host-1']);

		// Firestore snapshot без прапорця host.isDisconnected не повинен знімати офлайн хоста
		manager.handleRoomUpdate(room);
		expect(reconnectionState.state.players.map((p) => p.id)).toEqual(['host-1']);

		// Лише повернення RTDB в online знімає гравця зі стану очікування
		rtdbCallback?.({
			'host-1': { state: 'online', last_changed: 108_000 },
			'guest-1': { state: 'online', last_changed: 100_000 }
		});
		manager.handleRoomUpdate(room);
		expect(reconnectionState.state.players).toEqual([]);

		manager.stop();
	});

	it('вмикає моніторинг суперників після міграції хоста на цього клієнта', async () => {
		let amIHost = false;
		const room = makeRoom({
			players: {
				'guest-1': { id: 'guest-1', name: 'NewHost', color: '#000', isReady: true, joinedAt: 1000, isOnline: true },
				'guest-2': {
					id: 'guest-2',
					name: 'Other',
					color: '#f00',
					isReady: true,
					joinedAt: 1000,
					isOnline: true,
					lastSeen: 100_000
				}
			}
		});

		const manager = new OnlinePresenceManager({
			roomId: 'room-1',
			myPlayerId: 'guest-1',
			isHost: () => amIHost,
			getPlayers: () => Object.values(room.players)
		});

		manager.start();
		amIHost = true;
		room.hostId = 'guest-1';
		manager.handleRoomUpdate(room);

		// Позначаємо guest-2 як офлайн у RTDB та прокручуємо 6с (мине grace period 4с + інтервал 2с)
		rtdbCallback?.({
			'guest-1': { state: 'online', last_changed: 100_000 },
			'guest-2': { state: 'offline', last_changed: 101_000 }
		});
		await vi.advanceTimersByTimeAsync(6500);

		expect(roomPlayerService.updatePlayer).toHaveBeenCalledWith(
			'room-1',
			'guest-2',
			expect.objectContaining({ isDisconnected: true })
		);

		manager.stop();
	});

	it('скидає disconnectStartedAt при поверненні гравця в онлайн', async () => {
		const room = makeRoom({
			players: {
				'host-1': { id: 'host-1', name: 'Host', color: '#fff', isReady: true, isOnline: true, joinedAt: 1000 },
				'guest-1': {
					id: 'guest-1',
					name: 'Guest',
					color: '#000',
					isReady: true,
					isOnline: false,
					joinedAt: 1000,
					isDisconnected: true,
					disconnectStartedAt: 99_000,
					lastSeen: 99_000
				}
			}
		});
		const manager = new OnlinePresenceManager({
			roomId: 'room-1',
			myPlayerId: 'host-1',
			isHost: () => true,
			getPlayers: () => Object.values(room.players)
		});

		manager.start();
		rtdbCallback?.({
			'host-1': { state: 'online', last_changed: 100_000 },
			'guest-1': { state: 'online', last_changed: 105_000 }
		});
		await vi.advanceTimersByTimeAsync(6500);

		expect(roomPlayerService.updatePlayer).toHaveBeenCalledWith('room-1', 'guest-1', {
			isDisconnected: false,
			disconnectStartedAt: undefined
		});

		manager.stop();
	});
});
