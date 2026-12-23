import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * НАГОРОДИ Й ХМАРА. Доти нагорода йшла в базу лише при наступному вході, а вихід
 * стирав місцеву копію — тобто все здобуте за сеанс зникало.
 */
const merge = vi.fn();
vi.mock('#lib/services/rewardsCloudService.ts', () => ({
	rewardsCloudService: { merge: (...args: unknown[]) => merge(...args) }
}));

const { rewardsState } = await import('./rewardsState.svelte.ts');
const { currentUserStore } = await import('./authState.svelte.ts');

const signIn = (user: { uid: string; isAnonymous: boolean } | null) => {
	currentUserStore.user = user as never;
};

describe('rewardsState і хмара', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		merge.mockReset();
		merge.mockImplementation(async (_uid: string, local: object) => ({ ...local }));
		rewardsState.reset();
		signIn({ uid: 'u1', isAnonymous: false });
	});

	it('кілька нагород поспіль ідуть у базу одним записом', async () => {
		rewardsState.unlock('a');
		rewardsState.unlock('b');
		await vi.runAllTimersAsync();
		expect(merge).toHaveBeenCalledTimes(1);
		expect(merge.mock.calls[0][0]).toBe('u1');
		expect(Object.keys(merge.mock.calls[0][1])).toEqual(['a', 'b']);
	});

	it('анонімна гра в хмару не пише', async () => {
		signIn({ uid: 'anon', isAnonymous: true });
		rewardsState.unlock('a');
		await vi.runAllTimersAsync();
		expect(merge).not.toHaveBeenCalled();
	});

	it('нагорода, здобута під час синхронізації, не губиться', async () => {
		let answer: (merged: object) => void = () => {};
		merge.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
		const syncing = rewardsState.syncWithCloud('u1');
		rewardsState.unlock('нова');
		answer({ хмарна: { id: 'хмарна', unlockedAt: 1 } });
		expect(await syncing).toBe(true);
		expect(Object.keys(rewardsState.state.unlockedRewards).sort()).toEqual(['нова', 'хмарна']);
	});

	it('відповідь після виходу не повертає чужих нагород', async () => {
		let answer: (merged: object) => void = () => {};
		merge.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
		const syncing = rewardsState.syncWithCloud('u1');
		rewardsState.reset();
		answer({ чужа: { id: 'чужа', unlockedAt: 1 } });
		await syncing;
		expect(rewardsState.state.unlockedRewards).toEqual({});
	});

	it('збій бази — `false`, а місцеве ціле', async () => {
		merge.mockResolvedValueOnce(null);
		rewardsState.unlock('a');
		expect(await rewardsState.syncWithCloud('u1')).toBe(false);
		expect(rewardsState.state.unlockedRewards).toHaveProperty('a');
	});
});
