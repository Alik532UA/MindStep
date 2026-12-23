import type { TranslationKey } from '#lib/types/i18n.ts';

const OFFLINE_CODES = new Set(['auth/network-request-failed', 'auth/timeout']);
/** Обидва коди про пароль: старий SDK каже перший, захист від перебору — другий. */
const WRONG_PASSWORD_CODES = new Set(['auth/wrong-password', 'auth/invalid-credential']);

/**
 * Текст невдачі там, де людина ВЖЕ увійшла й підтверджує дію паролем: видалення
 * акаунта, зміна пароля. На вході цього вживати не можна — «неправильний пароль»
 * сказало б сторонньому, що така пошта зареєстрована.
 */
export function confirmProblemKey(code: string, fallback: TranslationKey): TranslationKey {
	if (WRONG_PASSWORD_CODES.has(code)) return 'ui.auth.wrongPassword';
	if (OFFLINE_CODES.has(code)) return 'onlineMenu.errors.offline';
	return fallback;
}

/**
 * Текст невдачі входу. Розрізняє лише мережу: решта причин сказала б сторонньому,
 * чи зареєстрована така пошта.
 */
export function signInProblemKey(code: string): TranslationKey {
	return OFFLINE_CODES.has(code) ? 'onlineMenu.errors.offline' : 'ui.auth.authFailed';
}

/** Текст невдачі реєстрації. Зайняту пошту називаємо: інакше людина не знає, що робити. */
export function signUpProblemKey(code: string): TranslationKey {
	if (code === 'auth/email-already-in-use') return 'ui.auth.emailTaken';
	if (code === 'auth/weak-password') return 'ui.auth.weakPassword';
	return signInProblemKey(code);
}
