// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** ДВІ ВКЛАДКИ, ОДИН ВУЗОЛ: закрита вкладка не мусить робити людину зниклою. */
type Listener = (snapshot: { val: () => unknown }) => void;
const listeners = new Map<string, Listener>();
const writes: Array<[string, string]> = [];

vi.mock('./firebaseSdk', () => ({
	ref: (_db: unknown, path: string) => ({ path }),
	onValue: ({ path }: { path: string }, listener: Listener) => {
		listeners.set(path, listener);
		return () => listeners.delete(path);
	},
	set: async ({ path }: { path: string }, data: { state: string }) => {
		writes.push([path, data.state]);
	},
	onDisconnect: () => ({ set: async () => {} }),
	rtdbServerTimestamp: () => 0
}));
vi.mock('./firebaseService', () => ({ getRealtimeDb: () => ({}) }));
vi.mock('./logService.svelte', () => ({ logService: new Proxy({}, { get: () => () => {} }) }));

const { presenceService } = await import('./presenceService');
const ME = '/status/room/me';
const say = (path: string, value: unknown) => listeners.get(path)?.({ val: () => value });
const connection = () => [...listeners.keys()].find((path) => path.includes('connected'))!;

describe('presenceService.trackPresence', () => {
	beforeEach(() => {
		listeners.clear();
		writes.length = 0;
	});

	it('жива вкладка відповідає «я тут» на чуже «офлайн»', async () => {
		const stop = presenceService.trackPresence('room', 'me');
		say(connection(), true);
		await vi.waitFor(() => expect(writes).toEqual([[ME, 'online']]));

		say(ME, { state: 'offline' });
		expect(writes).toHaveLength(2);
		expect(writes[1]).toEqual([ME, 'online']);

		stop();
		expect(listeners.size, 'обидва слухачі знято').toBe(0);
	});

	it('свідомий вихід не перебиває', async () => {
		presenceService.trackPresence('room', 'me');
		say(connection(), true);
		await vi.waitFor(() => expect(writes).toHaveLength(1));

		await presenceService.setOffline('room', 'me');
		say(ME, { state: 'offline' });
		expect(writes.map(([, state]) => state)).toEqual(['online', 'offline']);
	});
});
