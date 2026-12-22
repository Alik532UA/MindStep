import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Завантажувач SDK: три обіцянки, на яких тримаються всі сервіси.
 *  1. До завантаження виклик КИДАЄ, а не мовчить.
 *  2. Відписка, зроблена до завантаження, скасовує ще не початі підписки.
 *  3. Невдале завантаження не запам'ятовується: мережа повернулася — пробуємо знову.
 */
vi.mock('./logService.svelte', () => ({
	logService: { warn: vi.fn(), error: vi.fn() },
}));

/*
 * Підміна SDK ОДНА на файл. Перереєстрація через `vi.doMock` перед кожним
 * тестом інколи віддавала модуль із попереднього, і тест падав через раз.
 * Успішний результат vitest запам'ятовує, невдалий — ні, тому сценарій без
 * мережі стоїть ПЕРШИМ: після першого успіху зіграти його вже неможливо.
 */
const state = vi.hoisted(() => ({ networkUp: false }));
vi.mock('./firebaseSdkBundle', () => {
	if (!state.networkUp) throw new Error('offline');
	return { doc: (...args: unknown[]) => args, onSnapshot: vi.fn() };
});

describe('відкладене завантаження Firebase SDK', () => {
	let online: (() => void) | null = null;

	beforeEach(() => {
		vi.resetModules();
		online = null;
		vi.stubGlobal('window', {
			addEventListener: (_: string, fn: () => void) => (online = fn),
			removeEventListener: () => (online = null),
		});
	});

	it('невдача — це NetworkError, а з мережею завантаження пробується знову', async () => {
		const { loadFirebase, whenFirebaseLoaded } = await import('./firebaseSdk');
		await expect(loadFirebase()).rejects.toMatchObject({ name: 'NetworkError' });

		const subscribe = vi.fn(() => vi.fn());
		whenFirebaseLoaded(subscribe);
		await vi.waitFor(() => expect(online).not.toBeNull());
		expect(subscribe).not.toHaveBeenCalled();

		state.networkUp = true;
		online?.();
		await vi.waitFor(() => expect(subscribe).toHaveBeenCalledOnce());
	});

	it('до завантаження виклик кидає, після — передає аргументи', async () => {
		state.networkUp = true;
		const sdk = await import('./firebaseSdk');
		expect(() => sdk.doc({} as never, 'users')).toThrow(/ще не завантажено/);
		await sdk.loadFirebase();
		expect(sdk.doc('db' as never, 'users', 'me')).toEqual([
			'db',
			'users',
			'me',
		]);
	});

	it('підписка починається після завантаження', async () => {
		state.networkUp = true;
		const { whenFirebaseLoaded } = await import('./firebaseSdk');
		const stop = vi.fn();
		const subscribe = vi.fn(() => stop);
		const unsubscribe = whenFirebaseLoaded(subscribe);
		expect(subscribe).not.toHaveBeenCalled();
		await vi.waitFor(() => expect(subscribe).toHaveBeenCalledOnce());
		unsubscribe();
		expect(stop).toHaveBeenCalledOnce();
	});

	it('відписка до завантаження скасовує підписку', async () => {
		state.networkUp = true;
		const { loadFirebase, whenFirebaseLoaded } = await import('./firebaseSdk');
		const subscribe = vi.fn(() => vi.fn());
		whenFirebaseLoaded(subscribe)();
		await loadFirebase();
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(subscribe).not.toHaveBeenCalled();
	});
});
