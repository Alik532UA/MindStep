// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ЗАПИСИ, ЩО ГУБИЛИ ДАНІ: рекорд, підписки, публічний профіль. База тут — мапа
 * «шлях → документ» з тими властивостями SDK, на яких стояли вади: сторінка не
 * більша за сто, злиття документа й порожня відповідь із кешу без мережі.
 */
const store = new Map<string, Record<string, unknown>>();
const net = { offline: false, denied: '' };
const me = { uid: 'me', displayName: 'Я', isAnonymous: false };
const DELETE = Symbol('deleteField');

interface Ref {
	path: string;
}
const write = (path: string, data: Record<string, unknown>, merge: boolean) => {
	const next = { ...(merge ? store.get(path) : {}), ...data };
	store.set(path, Object.fromEntries(Object.entries(next).filter(([, v]) => v !== DELETE)));
};

vi.mock('./firebaseSdk', () => ({
	loadFirebase: async () => {},
	doc: (parent: Partial<Ref>, ...parts: string[]) => ({ path: [parent.path, ...parts].filter(Boolean).join('/') }),
	collection: (_db: unknown, ...parts: string[]) => ({ path: parts.join('/') }),
	limit: (count: number) => ({ count }),
	where: (field: string, _op: string, value: unknown) => ({ field, value }),
	orderBy: () => ({}),
	query: (from: Ref, ...rules: object[]) => ({ ...from, rules }),
	serverTimestamp: () => 0,
	deleteField: () => DELETE,
	getDoc: async ({ path }: Ref) => {
		if (net.offline) throw new Error('offline');
		return { exists: () => store.has(path), data: () => store.get(path), metadata: { fromCache: false } };
	},
	getDocs: async ({ path, rules }: Ref & { rules: Array<{ count?: number; field?: string; value?: unknown }> }) => {
		const max = rules.find((rule) => rule.count)?.count ?? 0;
		const by = rules.find((rule) => rule.field);
		const docs = [...store.keys()]
			.filter((key) => key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes('/'))
			.filter((key) => !by || store.get(key)?.[by.field!] === by.value)
			.slice(0, net.offline ? 0 : max)
			.map((key) => ({ id: key.split('/').pop(), ref: { path: key }, data: () => store.get(key) }));
		return { docs, empty: docs.length === 0, metadata: { fromCache: net.offline } };
	},
	setDoc: async ({ path }: Ref, data: Record<string, unknown>, options?: { merge: boolean }) =>
		write(path, data, !!options?.merge),
	deleteDoc: async ({ path }: Ref) => void store.delete(path),
	writeBatch: () => {
		const steps: Array<[string, (() => void)]> = [];
		return {
			set: ({ path }: Ref, data: Record<string, unknown>, options?: { merge: boolean }) =>
				steps.push([path, () => write(path, data, !!options?.merge)]),
			delete: ({ path }: Ref) => steps.push([path, () => void store.delete(path)]),
			commit: async () => {
				if (steps.some(([path]) => path === net.denied)) throw new Error('permission-denied');
				steps.forEach(([, step]) => step());
			}
		};
	},
	runTransaction: async (_db: unknown, run: (tx: object) => Promise<unknown>) => {
		if (net.offline) throw Object.assign(new Error('offline'), { code: 'unavailable' });
		return run({
			get: async ({ path }: Ref) => {
				if (path === net.denied) throw new Error('permission-denied');
				return { data: () => store.get(path) };
			},
			set: ({ path }: Ref, data: Record<string, unknown>) => write(path, data, true)
		});
	}
}));
vi.mock('./firebaseService', () => ({ getFirestoreDb: () => ({}) }));
vi.mock('./logService.svelte', () => ({ logService: new Proxy({}, { get: () => () => {} }) }));
vi.mock('./authService', () => ({
	authService: { getCurrentUser: () => me }
}));

const { leaderboardService } = await import('./leaderboardService');
const { chatService } = await import('./chatService');
const { eraseFollows, follow, listFollowing, unfollow } = await import('./social/friendsService');
const { findByEmail, loadProfile, readProfile, removeProfile, saveProfile } = await import('./social/profilesService');

beforeEach(() => {
	store.clear();
	net.offline = false;
	net.denied = '';
	me.isAnonymous = false;
});

describe('таблиця лідерів', () => {
	const at = 'leaderboards/me_timed_4';
	const submit = (score: number) => leaderboardService.submitScore(score, { mode: 'timed', size: 4 });

	it('гірша партія не стирає рекорду, краща — оновлює', async () => {
		await submit(500);
		await submit(100);
		expect(store.get(at)?.score).toBe(500);
		await submit(700);
		expect(store.get(at)?.score).toBe(700);
	});

	it('схований гравець не повертається після наступної партії', async () => {
		store.set('profiles/me', { privacy: { search: true, follow: true, board: false } });
		await submit(500);
		expect(store.has(at)).toBe(false);
	});

	it('згода не прочиталася — рядка немає', async () => {
		net.denied = 'profiles/me';
		await submit(500);
		expect(store.has(at)).toBe(false);
	});

	it('анонімного гравця в таблиці немає', async () => {
		me.isAnonymous = true;
		await submit(500);
		expect(store.has(at)).toBe(false);
	});

	it('без мережі рекорд чекає на неї і звіряє згоду вже тоді', async () => {
		const page = new EventTarget();
		vi.stubGlobal('window', page);
		net.offline = true;
		await submit(500);
		expect(store.has(at)).toBe(false);

		net.offline = false;
		page.dispatchEvent(new Event('online'));
		await vi.waitFor(() => expect(store.get(at)?.score).toBe(500));
		vi.unstubAllGlobals();
	});

	it('стирає всі свої рядки, а не першу сотню; без мережі — помилка', async () => {
		for (let i = 0; i < 150; i++) store.set(`leaderboards/me_m${i}_4`, { uid: 'me' });
		store.set('leaderboards/other_timed_4', { uid: 'other' });
		net.offline = true;
		await expect(leaderboardService.eraseEntries('me')).rejects.toThrow();
		net.offline = false;
		await leaderboardService.eraseEntries('me');
		expect([...store.keys()]).toEqual(['leaderboards/other_timed_4']);
	});
});

describe('спільний чат', () => {
	it('видалення акаунта прибирає всі свої повідомлення й жодного чужого', async () => {
		const at = 'rooms/global-chat/messages';
		for (let i = 0; i < 150; i++) store.set(`${at}/m${i}`, { senderId: 'me' });
		store.set(`${at}/other`, { senderId: 'him' });

		net.offline = true;
		await expect(chatService.eraseMyMessages('me')).rejects.toThrow();
		net.offline = false;
		await chatService.eraseMyMessages('me');
		expect([...store.keys()]).toEqual([`${at}/other`]);
	});
});

describe('підписки', () => {
	it('відмова однієї половини не лишає другої', async () => {
		net.denied = 'users/him/followers/me';
		await expect(follow('me', 'him')).rejects.toThrow();
		expect(store.size).toBe(0);

		net.denied = '';
		await follow('me', 'him');
		expect(store.size).toBe(2);
		await unfollow('me', 'him');
		expect(store.size).toBe(0);
	});

	it('видалення акаунта прибирає понад сотню зв’язків з обох боків', async () => {
		for (let i = 0; i < 150; i++) await follow('me', `t${i}`);
		for (let i = 0; i < 5; i++) await follow(`f${i}`, 'me');
		await eraseFollows('me');
		expect(store.size).toBe(0);
	});

	it('без мережі ні видалення, ні список не вдають, що підписок немає', async () => {
		await follow('me', 'him');
		net.offline = true;
		await expect(eraseFollows('me')).rejects.toThrow();
		await expect(listFollowing('me')).rejects.toThrow();
		expect(store.size).toBe(2);
	});
});

describe('публічний профіль', () => {
	const open = { search: true, follow: true, board: true };

	it('`null` прибирає поле, а не передане лишає як було', async () => {
		await saveProfile('me', 'me@example.com', { displayName: 'Я', avatar: 'user:teal', country: 'ua', privacy: open });
		await saveProfile('me', 'me@example.com', { privacy: { ...open, follow: false } });
		expect(store.get('profiles/me')).toMatchObject({ displayName: 'Я', avatar: 'user:teal', country: 'ua' });

		await saveProfile('me', 'me@example.com', { displayName: 'Я', avatar: 'user:teal', country: null, privacy: open });
		expect(store.get('profiles/me')).not.toHaveProperty('country');
	});

	it('вимкнений пошук прибирає хеш пошти', async () => {
		await saveProfile('me', 'me@example.com', { displayName: 'Я', privacy: open });
		expect(store.get('profiles/me')).toHaveProperty('searchableEmailHash');
		await saveProfile('me', 'me@example.com', { privacy: { ...open, search: false } });
		expect(store.get('profiles/me')).not.toHaveProperty('searchableEmailHash');
	});

	it('покажчик пошти живе рівно доти, доки людина дозволяє себе шукати', async () => {
		const lookups = () => [...store.keys()].filter((key) => key.startsWith('emailLookup/'));
		await saveProfile('me', 'me@example.com', { displayName: 'Я', privacy: open });
		expect(lookups()).toHaveLength(1);
		await saveProfile('me', 'me@example.com', { privacy: { ...open, search: false } });
		expect(lookups()).toHaveLength(0);

		await saveProfile('me', 'me@example.com', { privacy: open });
		await removeProfile('me', 'me@example.com');
		expect(store.size).toBe(0);
	});

	it('пошук знаходить і за покажчиком, і профіль, записаний попередньою версією', async () => {
		await saveProfile('me', 'me@example.com', { displayName: 'Я', privacy: open });
		const [lookup] = [...store.keys()].filter((key) => key.startsWith('emailLookup/'));
		const names = async () => (await findByEmail(' Me@example.com')).map((found) => found.displayName);

		const { searchableEmailHash, ...moved } = store.get('profiles/me')!;
		store.set('profiles/me', moved);
		expect(await names()).toEqual(['Я']);

		store.set('profiles/me', { ...moved, searchableEmailHash });
		store.delete(lookup);
		expect(await names()).toEqual(['Я']);
	});

	it('попередня версія вимкнула пошук, а покажчик лишила — людини не видно', async () => {
		await saveProfile('me', 'me@example.com', { displayName: 'Я', privacy: open });
		store.set('profiles/me', { displayName: 'Я', privacy: { ...open, search: false } });
		expect(await findByEmail('me@example.com')).toEqual([]);
	});

	it('пошук і таблиця без мережі — помилка, а не порожньо', async () => {
		net.offline = true;
		await expect(findByEmail('me@example.com')).rejects.toThrow();
		await expect(leaderboardService.getTopPlayers('timed', 'all')).rejects.toThrow();
	});

	it('збій читання свого профілю — помилка, а не «профілю немає»', async () => {
		net.offline = true;
		await expect(loadProfile('me')).rejects.toThrow();
		expect(await readProfile('me')).toBeNull();
	});
});
