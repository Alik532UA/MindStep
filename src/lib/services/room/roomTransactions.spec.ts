import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Room } from '#lib/types/online.ts';

/** РІШЕННЯ ПРО КІМНАТУ: що саме пишуть вихід, старт і повернення в лобі. */
const DELETE = 'deleteField()';
let room: Room;
let raw: Record<string, unknown>;
let decision: unknown;
let failing = false;

vi.mock('../firebaseSdk', () => ({
	loadFirebase: async () => {},
	deleteField: () => DELETE,
	doc: vi.fn(),
	firebaseSdk: () => ({ Timestamp: { fromMillis: (ms: number) => ms } }),
	updateDoc: vi.fn()
}));
vi.mock('./roomFirestoreService', () => ({
	roomFirestoreService: {
		transactRoom: async (_id: string, decide: (room: Room, raw: object) => unknown) => {
			if (failing) throw new Error('offline');
			decision = decide(room, raw);
			return true;
		}
	}
}));
/** У node сховища браузера немає — вистачає мапи. */
const kept = new Map<string, string>();
vi.mock('#lib/services/storage.ts', () => ({
	storageService: {
		get: (key: string) => kept.get(key) ?? null,
		set: (key: string, value: string) => void kept.set(key, value),
		remove: (key: string) => void kept.delete(key)
	}
}));
vi.mock('#lib/services/firebaseService.ts', () => ({ getFirestoreDb: () => ({}) }));
vi.mock('#lib/services/authService.ts', () => ({ authService: { ensureUser: async () => ({ uid: 'a' }) } }));
vi.mock('#lib/services/presenceService.ts', () => ({ presenceService: { setOffline: async () => {} } }));
vi.mock('#lib/services/logService.svelte.ts', () => ({ logService: new Proxy({}, { get: () => () => {} }) }));

const { roomPlayerService } = await import('./roomPlayerService');
const { roomSessionService } = await import('./roomSessionService');
const { returnPlayerToLobby, startRoomGame } = await import('./roomMutationsService');

const seat = (id: string, extra = {}) => ({ id, name: id, color: '#fff', isReady: false, isOnline: true, joinedAt: 1, ...extra });

beforeEach(() => {
	failing = false;
	decision = undefined;
	raw = {};
	room = {
		id: 'r',
		hostId: 'a',
		status: 'playing',
		players: { a: seat('a'), b: seat('b', { isDisconnected: true }), c: seat('c') }
	} as unknown as Room;
	roomSessionService.clearSession();
	roomSessionService.clearPendingLeave();
});

describe('вихід із кімнати', () => {
	it('прибирає лише свій рядок і передає кімнату тому, хто на зв’язку', async () => {
		expect(await roomPlayerService.leaveRoom('r', 'a')).toBe(true);
		expect(decision).toMatchObject({ 'players.a': DELETE, hostId: 'c' });
		expect(decision).not.toHaveProperty('players');
	});

	it('останній гравець зносить кімнату', async () => {
		room.players = { a: seat('a') } as Room['players'];
		await roomPlayerService.leaveRoom('r', 'a');
		expect(decision).toBe('delete');
	});

	it('невдалий власний вихід запам’ятовується й доводиться до кінця', async () => {
		roomSessionService.saveSession('r', 'a');
		failing = true;
		expect(await roomPlayerService.leaveRoom('r', 'a')).toBe(false);
		expect(roomSessionService.getSession().roomId).toBeFalsy();
		expect(roomSessionService.getPendingLeave()).toEqual({ roomId: 'r', playerId: 'a' });

		await roomPlayerService.flushPendingLeave();
		expect(roomSessionService.getPendingLeave(), 'мережі ще немає').not.toBeNull();

		failing = false;
		await roomPlayerService.flushPendingLeave();
		expect(decision).toMatchObject({ 'players.a': DELETE });
		expect(roomSessionService.getPendingLeave()).toBeNull();
	});

	it('виключення іншого не стирає сесії господаря', async () => {
		roomSessionService.saveSession('r', 'a');
		await roomPlayerService.leaveRoom('r', 'b');
		expect(roomSessionService.getSession().roomId).toBe('r');
		expect(decision).not.toHaveProperty('hostId');
	});
});

describe('старт і повернення', () => {
	it('старт закриває минулу партію й пише поля точково', async () => {
		raw = { match: { seed: 1 } };
		await startRoomGame('r');
		expect(decision).toMatchObject({ status: 'playing', 'match.closed': true, 'players.b.isReady': false });
		expect(decision).not.toHaveProperty('players');
		raw = {};
		await startRoomGame('r');
		expect(decision).not.toHaveProperty('match.closed');
	});

	it('лобі відкривається, коли повернулися всі', async () => {
		await returnPlayerToLobby('r', 'a');
		expect(decision).toMatchObject({ status: 'finished', 'players.a.isReady': true });
		room.players = { a: seat('a'), b: seat('b', { isReady: true }) } as Room['players'];
		await returnPlayerToLobby('r', 'a');
		expect(decision).toMatchObject({ status: 'waiting' });
	});

	it('того, кого вже виключили, повернення не воскрешає', async () => {
		await returnPlayerToLobby('r', 'ghost');
		expect(decision).toBeNull();
	});
});
