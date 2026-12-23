import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { flushPendingLeave } = vi.hoisted(() => ({ flushPendingLeave: vi.fn(async () => {}) }));
const { session } = vi.hoisted(() => {
	let pending: { roomId: string; playerId: string } | null = null;
	return {
		session: {
			getPendingLeave: () => pending,
			savePendingLeave: (roomId: string, playerId: string) => (pending = { roomId, playerId }),
			clearPendingLeave: () => (pending = null)
		}
	};
});
vi.mock('./roomSessionService', () => ({ roomSessionService: session }));
vi.mock('./roomPlayerService', () => ({ roomPlayerService: { flushPendingLeave } }));

import { watchPendingLeave } from './pendingLeave';

describe('watchPendingLeave', () => {
	// Середовище без DOM: досить місця, куди вішаються слухачі.
	beforeEach(() => {
		vi.stubGlobal('window', new EventTarget());
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		session.clearPendingLeave();
		flushPendingLeave.mockClear();
	});

	it('доводить вихід одразу і знову, коли повертається мережа', async () => {
		session.savePendingLeave('room', 'player');
		const stop = watchPendingLeave();
		await vi.waitFor(() => expect(flushPendingLeave).toHaveBeenCalledTimes(1));
		window.dispatchEvent(new Event('online'));
		await vi.waitFor(() => expect(flushPendingLeave).toHaveBeenCalledTimes(2));
		stop();
	});

	it('мовчить без недозавершеного виходу і після зняття', async () => {
		const stop = watchPendingLeave();
		stop();
		session.savePendingLeave('room', 'player');
		window.dispatchEvent(new Event('online'));
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(flushPendingLeave).not.toHaveBeenCalled();
	});
});
