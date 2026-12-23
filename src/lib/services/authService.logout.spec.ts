import { beforeEach, describe, expect, it, vi } from 'vitest';

/** ВИХІД стирає місцеве, тож спершу мусить упевнитися, що воно є в хмарі. */
const auth: { currentUser: { uid: string; isAnonymous: boolean } | null } = { currentUser: null };
const order: string[] = [];
const syncWithCloud = vi.fn();

vi.mock('./firebaseSdk', () => ({
	isFirebaseLoaded: () => true,
	signOut: vi.fn(async () => void order.push('signOut'))
}));
vi.mock('./firebaseService', () => ({ getFirebaseAuth: () => auth }));
vi.mock('./logService.svelte', () => ({
	logService: { init: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() }
}));
vi.mock('./auth/userProfileService', () => ({
	userProfileService: {
		clearLocalUserData: () => void order.push('clear'),
		resetLocalProfile: vi.fn()
	}
}));
vi.mock('#lib/stores/rewardsState.svelte.ts', () => ({
	rewardsState: {
		syncWithCloud: (...args: unknown[]) => {
			order.push('sync');
			return syncWithCloud(...args);
		},
		reset: vi.fn()
	}
}));

const { authService } = await import('./authService');

describe('authService.logout', () => {
	beforeEach(() => {
		order.length = 0;
		syncWithCloud.mockReset();
		auth.currentUser = { uid: 'u1', isAnonymous: false };
	});

	it('спершу зберігає, потім стирає, потім виходить', async () => {
		syncWithCloud.mockResolvedValue(true);
		expect(await authService.logout()).toBe(true);
		expect(order).toEqual(['sync', 'clear', 'signOut']);
	});

	it('не збереглося — нічого не стерто, вирішує людина', async () => {
		syncWithCloud.mockResolvedValue(false);
		expect(await authService.logout()).toBe(false);
		expect(order).toEqual(['sync']);
		expect(await authService.logout(true)).toBe(true);
		expect(order).toEqual(['sync', 'clear', 'signOut']);
	});

	it('база мовчить — вихід не висить довше п’яти секунд', async () => {
		vi.useFakeTimers();
		syncWithCloud.mockReturnValue(new Promise(() => {}));
		const leaving = authService.logout();
		await vi.advanceTimersByTimeAsync(5000);
		expect(await leaving).toBe(false);
		vi.useRealTimers();
	});

	it('анонімному зберігати нікуди', async () => {
		auth.currentUser = { uid: 'anon', isAnonymous: true };
		expect(await authService.logout()).toBe(true);
		expect(order).toEqual(['clear', 'signOut']);
	});
});
