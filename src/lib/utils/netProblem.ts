import { AuthError, NetworkError, NotFoundError } from '#lib/errors/index.ts';
import type { TranslationKey } from '#lib/types/i18n.ts';

type NetProblemKind =
	| 'offline'
	| 'rules'
	| 'timeout'
	| 'auth'
	| 'not-found'
	| 'full'
	| 'already-started'
	| 'reconnect-aborted'
	| 'unavailable'
	| 'unknown';

export interface NetProblem {
	kind: NetProblemKind;
	code: string;
	messageKey: TranslationKey;
	retryable: boolean;
}

interface ClassifyOptions {
	online?: boolean;
	fallbackKey?: TranslationKey;
}

interface RetryOptions {
	attempts?: number;
	baseDelayMs?: number;
	maxDelayMs?: number;
	shouldRetry?: (err: unknown) => boolean;
	sleep?: (ms: number) => Promise<void>;
}

const TRANSIENT_KINDS = new Set<NetProblemKind>(['offline', 'timeout', 'unavailable']);

function readCodeAndMessage(err: unknown): { code: string; message: string } {
	if (err && typeof err === 'object') {
		const record = err as { code?: unknown; message?: unknown };
		return {
			code: typeof record.code === 'string' ? record.code : '',
			message: typeof record.message === 'string' ? record.message : ''
		};
	}
	return { code: '', message: typeof err === 'string' ? err : '' };
}

function isBrowserOffline(explicitOnline?: boolean): boolean {
	if (explicitOnline !== undefined) return !explicitOnline;
	return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/**
 * Класифікує мережеві й Firebase-помилки в стабільний тип проблеми та ключ локалізації,
 * щоб користувач замість сирого `err.message` або порожнього списку бачив точну причину.
 */
export function classifyNetProblem(err: unknown, options: ClassifyOptions = {}): NetProblem {
	const fallbackKey = options.fallbackKey ?? 'onlineMenu.errors.joinFailed';
	const { code, message } = readCodeAndMessage(err);
	const lowerCode = code.toLowerCase();
	const lowerMsg = message.toLowerCase();

	if (isBrowserOffline(options.online)) {
		return { kind: 'offline', code: code || 'OFFLINE', messageKey: 'onlineMenu.errors.offline', retryable: true };
	}

	if (lowerCode === 'permission-denied' || lowerMsg.includes('permission_denied') || lowerMsg.includes('missing or insufficient permissions')) {
		return { kind: 'rules', code: code || 'permission-denied', messageKey: 'onlineMenu.errors.permissionDenied', retryable: false };
	}

	if (err instanceof NotFoundError || lowerCode === 'not-found' || lowerCode === 'not_found') {
		return { kind: 'not-found', code: code || 'NOT_FOUND', messageKey: 'onlineMenu.errors.roomNotFound', retryable: false };
	}

	if (lowerCode === 'full') {
		return { kind: 'full', code: 'FULL', messageKey: 'onlineMenu.errors.roomFull', retryable: false };
	}

	if (lowerCode === 'already_started') {
		return { kind: 'already-started', code: 'ALREADY_STARTED', messageKey: 'onlineMenu.errors.alreadyStarted', retryable: false };
	}

	if (lowerCode === 'room_finished') {
		return { kind: 'already-started', code: 'ROOM_FINISHED', messageKey: 'onlineMenu.errors.roomFinished', retryable: true };
	}

	if (lowerCode === 'reconnect_aborted') {
		return { kind: 'reconnect-aborted', code: 'RECONNECT_ABORTED', messageKey: 'onlineMenu.errors.reconnectAborted', retryable: false };
	}

	if (
		lowerCode === 'deadline-exceeded' ||
		lowerMsg.includes('timeout') ||
		lowerMsg.includes('timed out')
	) {
		return { kind: 'timeout', code: code || 'TIMEOUT', messageKey: 'onlineMenu.errors.timeout', retryable: true };
	}

	if (
		err instanceof NetworkError ||
		lowerCode === 'unavailable' ||
		lowerCode === 'aborted' ||
		lowerCode === 'network-request-failed' ||
		lowerCode === 'auth/network-request-failed' ||
		lowerMsg.includes('network error') ||
		lowerMsg.includes('failed to fetch') ||
		lowerMsg.includes('client is offline')
	) {
		return { kind: 'unavailable', code: code || 'unavailable', messageKey: fallbackKey, retryable: true };
	}

	if (
		err instanceof AuthError ||
		(err instanceof Error && err.name === 'AuthError') ||
		lowerCode === 'auth_error' ||
		lowerCode === 'unauthenticated' ||
		lowerCode.startsWith('auth/')
	) {
		return { kind: 'auth', code: code || 'AUTH_ERROR', messageKey: 'common.errorOccurred', retryable: true };
	}

	return { kind: 'unknown', code: code || 'UNKNOWN', messageKey: fallbackKey, retryable: true };
}

export function bindOnlineRecovery(onRecover: () => void): () => void {
	if (typeof window === 'undefined') return () => {};
	const handle = () => {
		if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
		onRecover();
	};
	window.addEventListener('online', handle);
	if (typeof document !== 'undefined') document.addEventListener('visibilitychange', handle);
	return () => {
		window.removeEventListener('online', handle);
		if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', handle);
	};
}

export function isTransientNetProblem(errOrProblem: unknown): boolean {
	if (errOrProblem && typeof errOrProblem === 'object' && 'kind' in errOrProblem) {
		return TRANSIENT_KINDS.has((errOrProblem as NetProblem).kind);
	}
	return TRANSIENT_KINDS.has(classifyNetProblem(errOrProblem).kind);
}

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Повторює ідемпотентну мережеву операцію з обмеженим експоненційним backoff
 * лише для тимчасових збоїв (offline, timeout, unavailable).
 */
export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
	const attempts = Math.max(1, options.attempts ?? 3);
	const baseDelayMs = Math.max(1, options.baseDelayMs ?? 250);
	const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 2000);
	const shouldRetry = options.shouldRetry ?? ((err) => isTransientNetProblem(err));
	const sleep = options.sleep ?? defaultSleep;

	let lastError: unknown;
	for (let attempt = 1; attempt <= attempts; attempt++) {
		try {
			return await fn();
		} catch (err) {
			lastError = err;
			if (attempt >= attempts || !shouldRetry(err)) {
				throw err;
			}
			const delay = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
			await sleep(delay);
		}
	}
	throw lastError;
}
