// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** ГОДИННИК ПОСПІШАЄ: відлік ходу мусить зважати на час сервера, а не пристрою. */
let report: ((value: unknown) => void) | null = null;
vi.mock('./firebaseSdk', () => ({
	ref: (_db: unknown, path: string) => ({ path }),
	onValue: (_ref: unknown, listener: (snapshot: { val: () => unknown }) => void) => {
		report = (value) => listener({ val: () => value });
		return () => (report = null);
	}
}));
vi.mock('./firebaseService', () => ({ getRealtimeDb: () => ({}) }));

const { serverNow, syncServerClock } = await import('./serverClock');

describe('serverClock', () => {
	beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
	afterEach(() => void vi.useRealTimers());

	it('додає різницю, про яку сказала база', async () => {
		const ready = syncServerClock();
		report?.(null);
		expect(report, 'порожній вузол — ще не відповідь').not.toBeNull();
		report?.(-30_000);
		await ready;
		expect(serverNow()).toBe(970_000);
		expect(report, 'слухача знято').toBeNull();
	});

	it('мовчазна база не тримає партію довше за межу', async () => {
		const ready = syncServerClock(2000);
		await vi.advanceTimersByTimeAsync(2000);
		await expect(ready).resolves.toBeUndefined();

		// Відповідь, що спізнилася, усе одно зараховується.
		report?.(5000);
		expect(serverNow()).toBe(1_007_000);
	});
});
