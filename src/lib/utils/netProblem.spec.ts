// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { AuthError, NetworkError, NotFoundError } from '#lib/errors/index.ts';
import { classifyNetProblem, isTransientNetProblem, withRetry } from './netProblem';

describe('classifyNetProblem', () => {
	it('позначає офлайн пріоритетніше за інші помилки', () => {
		const res = classifyNetProblem({ code: 'unavailable', message: 'client offline' }, { online: false });
		expect(res.kind).toBe('offline');
		expect(res.messageKey).toBe('onlineMenu.errors.offline');
		expect(res.retryable).toBe(true);
	});

	it('розрізняє відмову правил Firestore та RTDB без retry', () => {
		const fsErr = classifyNetProblem({ code: 'permission-denied', message: 'Missing or insufficient permissions' }, { online: true });
		const rtdbErr = classifyNetProblem(new Error('PERMISSION_DENIED at /status/abc'), { online: true });
		expect(fsErr).toMatchObject({ kind: 'rules', messageKey: 'onlineMenu.errors.permissionDenied', retryable: false });
		expect(rtdbErr).toMatchObject({ kind: 'rules', messageKey: 'onlineMenu.errors.permissionDenied', retryable: false });
	});

	it('розрізняє доменні коди кімнати (NOT_FOUND, FULL, ALREADY_STARTED, RECONNECT_ABORTED)', () => {
		expect(classifyNetProblem(new NotFoundError('Room'), { online: true }).kind).toBe('not-found');
		expect(classifyNetProblem({ code: 'NOT_FOUND', message: 'Room not found' }, { online: true }).messageKey).toBe('onlineMenu.errors.roomNotFound');
		expect(classifyNetProblem({ code: 'FULL', message: 'Room is full' }, { online: true })).toMatchObject({
			kind: 'full',
			messageKey: 'onlineMenu.errors.roomFull',
			retryable: false
		});
		expect(classifyNetProblem({ code: 'ALREADY_STARTED', message: 'started' }, { online: true }).messageKey).toBe('onlineMenu.errors.alreadyStarted');
		expect(classifyNetProblem({ code: 'RECONNECT_ABORTED', message: 'left' }, { online: true }).messageKey).toBe('onlineMenu.errors.reconnectAborted');
	});

	it('класифікує таймаути, мережеві збої та помилки автентифікації', () => {
		expect(classifyNetProblem({ code: 'deadline-exceeded' }, { online: true }).kind).toBe('timeout');
		expect(classifyNetProblem(new Error('Timeout fetching rooms'), { online: true }).messageKey).toBe('onlineMenu.errors.timeout');
		expect(classifyNetProblem(new NetworkError('down'), { online: true }).kind).toBe('unavailable');
		expect(classifyNetProblem(new AuthError('expired'), { online: true })).toMatchObject({
			kind: 'auth',
			messageKey: 'common.errorOccurred',
			retryable: true
		});
	});

	it('isTransientNetProblem повертає true лише для тимчасових проблем', () => {
		expect(isTransientNetProblem({ code: 'unavailable' })).toBe(true);
		expect(isTransientNetProblem(new Error('Timeout waiting'))).toBe(true);
		expect(isTransientNetProblem({ code: 'permission-denied' })).toBe(false);
		expect(isTransientNetProblem({ code: 'NOT_FOUND' })).toBe(false);
	});
});

describe('withRetry', () => {
	it('повторює тимчасовий збій з експоненційною затримкою та досягає успіху', async () => {
		const sleep = vi.fn(async () => {});
		let count = 0;
		const result = await withRetry(
			async () => {
				count++;
				if (count < 3) throw new NetworkError('temporary drop');
				return 'ok';
			},
			{ attempts: 4, baseDelayMs: 100, sleep }
		);

		expect(result).toBe('ok');
		expect(count).toBe(3);
		expect(sleep).toHaveBeenNthCalledWith(1, 100);
		expect(sleep).toHaveBeenNthCalledWith(2, 200);
	});

	it('не повторює нетимчасові помилки (rules / full)', async () => {
		const sleep = vi.fn(async () => {});
		const fn = vi.fn(async () => {
			throw { code: 'permission-denied', message: 'denied' };
		});

		await expect(withRetry(fn, { attempts: 3, sleep })).rejects.toMatchObject({ code: 'permission-denied' });
		expect(fn).toHaveBeenCalledTimes(1);
		expect(sleep).not.toHaveBeenCalled();
	});
});
