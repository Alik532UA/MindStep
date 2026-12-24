import { beforeEach, describe, expect, it, vi } from 'vitest';
import { confirmProblemKey, signInProblemKey, signUpProblemKey } from '#lib/utils/authProblem.ts';

/** НЕЗВОРОТНІ ДІЇ: чим підтверджує вхід той, хто не має пароля, і що чує після відмови. */
const byGoogle = [{ providerId: 'google.com' }];
const user = { uid: 'u1', email: 'me@example.com', providerData: byGoogle };
const order: string[] = [];
const byPopup = vi.fn();
const byPassword = vi.fn();
const link = vi.fn();
const update = vi.fn();

vi.mock('./firebaseSdk', () => ({
	isFirebaseLoaded: () => true,
	firebaseSdk: () => ({
		GoogleAuthProvider: class {},
		EmailAuthProvider: { credential: (email: string, pass: string) => ({ email, pass }) }
	}),
	reauthenticateWithPopup: (...args: unknown[]) => byPopup(...args),
	reauthenticateWithCredential: (...args: unknown[]) => byPassword(...args),
	linkWithCredential: (...args: unknown[]) => link(...args),
	updatePassword: (...args: unknown[]) => update(...args),
	deleteUser: async () => void order.push('user')
}));
vi.mock('./firebaseService', () => ({ getFirebaseAuth: () => ({ currentUser: user }) }));
vi.mock('./logService.svelte', () => ({
	logService: { init: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() }
}));
vi.mock('./auth/userProfileService', () => ({
	userProfileService: {
		eraseCloudData: async () => void order.push('cloud'),
		clearLocalUserData: () => void order.push('local')
	}
}));

const { authService } = await import('./authService');

describe('authService.deleteAccount', () => {
	beforeEach(() => {
		order.length = 0;
		byPopup.mockReset().mockResolvedValue({});
		byPassword.mockReset().mockResolvedValue({});
	});

	it('без пароля підтверджує вікно Google', async () => {
		expect(await authService.deleteAccount()).toBe(true);
		expect(byPopup).toHaveBeenCalledTimes(1);
		expect(byPassword).not.toHaveBeenCalled();
		expect(order).toEqual(['cloud', 'user', 'local']);
	});

	it('закрите вікно нічого не стирає, а причина лишається для екрана', async () => {
		byPopup.mockRejectedValue({ code: 'auth/popup-closed-by-user' });
		expect(await authService.deleteAccount()).toBe(false);
		expect(order).toEqual([]);
		expect(authService.lastError).toBe('auth/popup-closed-by-user');
	});

	it('з паролем вікна не показує', async () => {
		expect(await authService.deleteAccount('secret')).toBe(true);
		expect(byPopup).not.toHaveBeenCalled();
	});
});

describe('authService.changePassword', () => {
	beforeEach(() => {
		user.providerData = byGoogle;
		for (const mock of [byPopup, byPassword, link, update]) mock.mockReset().mockResolvedValue({});
	});

	it('хто входить лише через Google, той СТВОРЮЄ пароль після вікна Google', async () => {
		expect(await authService.changePassword('new-secret')).toBe(true);
		expect(byPopup).toHaveBeenCalledTimes(1);
		expect(link).toHaveBeenCalledWith(user, { email: 'me@example.com', pass: 'new-secret' });
		expect(update).not.toHaveBeenCalled();
	});

	it('закрите вікно Google пароля не створює', async () => {
		byPopup.mockRejectedValue({ code: 'auth/popup-closed-by-user' });
		expect(await authService.changePassword('new-secret')).toBe(false);
		expect(link).not.toHaveBeenCalled();
	});

	it('наявний пароль міняється за поточним', async () => {
		user.providerData = [...byGoogle, { providerId: 'password' }];
		expect(await authService.changePassword('new-secret', 'old')).toBe(true);
		expect(byPassword).toHaveBeenCalledWith(user, { email: 'me@example.com', pass: 'old' });
		expect(update).toHaveBeenCalledWith(user, 'new-secret');
		expect(link).not.toHaveBeenCalled();
	});
});

describe('confirmProblemKey', () => {
	it('розрізняє пароль, мережу й решту', () => {
		const key = (code: string) => confirmProblemKey(code, 'ui.auth.deleteFailed');
		expect(key('auth/invalid-credential')).toBe('ui.auth.wrongPassword');
		expect(key('auth/network-request-failed')).toBe('onlineMenu.errors.offline');
		expect(key('auth/popup-closed-by-user')).toBe('ui.auth.deleteFailed');
	});
});

describe('невдача входу й реєстрації', () => {
	it('реєстрація називає зайняту пошту, слабкий пароль і мережу', () => {
		expect(signUpProblemKey('auth/email-already-in-use')).toBe('ui.auth.emailTaken');
		expect(signUpProblemKey('auth/weak-password')).toBe('ui.auth.weakPassword');
		expect(signUpProblemKey('auth/network-request-failed')).toBe('onlineMenu.errors.offline');
	});

	it('вхід не каже, чи є така пошта', () => {
		for (const code of ['auth/user-not-found', 'auth/wrong-password', 'auth/email-already-in-use']) {
			expect(signInProblemKey(code)).toBe('ui.auth.authFailed');
		}
	});
});
