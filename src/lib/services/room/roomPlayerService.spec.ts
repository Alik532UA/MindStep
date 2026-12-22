// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const updateDoc = vi.fn(async () => {});
const deleteField = vi.fn(() => ({ __type: 'deleteField' }));

vi.mock('firebase/firestore', () => ({
	doc: vi.fn((_db, col, id) => ({ path: `${col}/${id}` })),
	updateDoc,
	getDoc: vi.fn(),
	deleteDoc: vi.fn(),
	deleteField
}));

vi.mock('#lib/services/firebaseService.ts', () => ({
	getFirestoreDb: () => ({})
}));

vi.mock('#lib/services/presenceService.ts', () => ({
	presenceService: { setOffline: vi.fn(async () => {}) }
}));

vi.mock('./roomSessionService', () => ({
	roomSessionService: { getSession: () => ({}), clearSession: vi.fn() }
}));

const { loadFirebase } = await import('#lib/services/firebaseSdk.ts');
await loadFirebase();
const { roomPlayerService } = await import('./roomPlayerService');

describe('RoomPlayerService.updatePlayer', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('перетворює undefined-поля на Firestore deleteField()', async () => {
		await roomPlayerService.updatePlayer('room-1', 'guest-1', {
			isDisconnected: false,
			disconnectStartedAt: undefined
		});

		expect(deleteField).toHaveBeenCalledTimes(1);
		expect(updateDoc).toHaveBeenCalledWith(
			{ path: 'rooms/room-1' },
			{
				'players.guest-1.isDisconnected': false,
				'players.guest-1.disconnectStartedAt': { __type: 'deleteField' }
			}
		);
	});
});
