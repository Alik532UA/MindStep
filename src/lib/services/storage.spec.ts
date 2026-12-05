import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { sessionService, storageService } from './storage';
import { getStoragePrefix, STORAGE_PREFIX, shouldMigrateLegacyStorage } from '#lib/config/storage.ts';

/** Мінімальне сховище в пам'яті — обходить особливості localStorage у jsdom. */
function makeMemoryStorage(
	overrides: Partial<Storage> = {},
	shouldFailWrite: (key: string) => boolean = () => false
): Storage {
	const m = new Map<string, string>();
	return {
		get length() {
			return m.size;
		},
		key: (i: number) => Array.from(m.keys())[i] ?? null,
		getItem: (k: string) => (m.has(k) ? (m.get(k) as string) : null),
		setItem: (k: string, v: string) => {
			if (shouldFailWrite(k)) throw new DOMException('quota', 'QuotaExceededError');
			m.set(k, String(v));
		},
		removeItem: (k: string) => {
			m.delete(k);
		},
		clear: () => {
			m.clear();
		},
		...overrides
	} as Storage;
}

/**
 * Прапорець «сховище відмовило» живе в модулі й не скидається між тестами,
 * тому кожен тест на відмову бере СВІЙ екземпляр модуля. Інакше перший із них
 * вимкнув би сховище для решти, і ті проходили б з неправильної причини.
 */
async function freshStorage(localStorageStub: unknown) {
	vi.resetModules();
	vi.stubGlobal('localStorage', localStorageStub);
	return (await import('./storage')).storageService;
}

async function freshMigration(localStorageStub: unknown) {
	vi.resetModules();
	vi.stubGlobal('localStorage', localStorageStub);
	return (await import('./storageMigration')).migrateStorage;
}

describe('storageService', () => {
	beforeEach(() => vi.stubGlobal('localStorage', makeMemoryStorage()));
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('додає префікс середовища до кожного ключа', () => {
		storageService.set('theme', 'dark');
		expect(localStorage.getItem(STORAGE_PREFIX + 'theme')).toBe('dark');
		// Ключ без префікса — чужий, його не чіпаємо.
		expect(localStorage.getItem('theme')).toBeNull();
		expect(storageService.get('theme')).toBe('dark');
	});

	it('розділяє production і dev namespaces та не запускає legacy-міграцію в dev', () => {
		expect(getStoragePrefix('prod')).toBe('mindstep_');
		expect(getStoragePrefix('dev')).toBe('mindstep-dev_');
		expect(shouldMigrateLegacyStorage('prod')).toBe(true);
		expect(shouldMigrateLegacyStorage('dev')).toBe(false);
	});

	it('не читає тему до гідрації у SPA shell без first-frame metadata', () => {
		const html = readFileSync('src/app.html', 'utf8');
		const metadataGuard = html.indexOf("if (!meta) return;");
		const storageRead = html.indexOf('localStorage.getItem(data.key)');

		expect(html).not.toContain('name="theme-first-frame" content=');
		expect(metadataGuard).toBeGreaterThan(-1);
		expect(storageRead).toBeGreaterThan(metadataGuard);
	});

	it('clear() чистить лише свої ключі, а сусідні застосунки не чіпає', () => {
		storageService.set('theme', 'dark');
		localStorage.setItem('slovko_theme', 'light');
		localStorage.setItem('theme', 'light');

		storageService.clear();

		expect(storageService.get('theme')).toBeNull();
		expect(localStorage.getItem('slovko_theme')).toBe('light');
		expect(localStorage.getItem('theme')).toBe('light');
	});

	it('clearExcept() зберігає вибрані власні ключі й не чіпає сусідні', () => {
		storageService.set('theme', 'dark');
		storageService.set('language', 'uk');
		localStorage.setItem('slovko_theme', 'light');

		storageService.clearExcept(['theme']);

		expect(storageService.get('theme')).toBe('dark');
		expect(storageService.get('language')).toBeNull();
		expect(localStorage.getItem('slovko_theme')).toBe('light');
	});

	it('sessionStorage використовує префікс середовища й чистить лише власні ключі', () => {
		vi.stubGlobal('sessionStorage', makeMemoryStorage());
		sessionService.set('gameMode', 'local');
		sessionStorage.setItem('slovko_gameMode', 'online');

		sessionService.clear();

		expect(sessionStorage.getItem(STORAGE_PREFIX + 'gameMode')).toBeNull();
		expect(sessionStorage.getItem('slovko_gameMode')).toBe('online');
	});

	it('getJSON повертає null на зіпсованому JSON, а не кидає', () => {
		localStorage.setItem(STORAGE_PREFIX + 'settings', '{не json');
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(storageService.getJSON('settings', isStringRecord)).toBeNull();
	});

	it('getJSON відхиляє JSON із неправильною структурою', () => {
		localStorage.setItem(STORAGE_PREFIX + 'settings', '{"enabled":"yes"}');
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(storageService.getJSON('settings', isStringRecord)).toBeNull();
		expect(warn).toHaveBeenCalledOnce();
	});

	// --- Далі — те, через що фасад узагалі переписаний: він не кидає. ---

	it('set() повертає false, а не кидає, коли скінчилася квота', async () => {
		const s = await freshStorage(
			makeMemoryStorage({
				setItem: () => {
					throw new DOMException('quota', 'QuotaExceededError');
				}
			})
		);
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(() => s.set('theme', 'dark')).not.toThrow();
		expect(s.set('theme', 'dark')).toBe(false);
	});

	function isStringRecord(value: unknown): value is { enabled: boolean } {
		return typeof value === 'object' && value !== null && !Array.isArray(value) &&
			'enabled' in value && typeof value.enabled === 'boolean';
	}

	describe('storage migration', () => {
		afterEach(() => {
			vi.unstubAllGlobals();
			vi.restoreAllMocks();
		});

		it('copies legacy keys without deleting ambiguous origin-wide data', async () => {
			const migrateStorage = await freshMigration(makeMemoryStorage());
			localStorage.setItem('theme', 'dark');
			localStorage.setItem('flexibleMenu:main', '{"open":true}');

			migrateStorage();

			expect(localStorage.getItem(`${STORAGE_PREFIX}theme`)).toBe('dark');
			expect(localStorage.getItem('theme')).toBe('dark');
			expect(localStorage.getItem(`${STORAGE_PREFIX}flexibleMenu:main`)).toBe('{"open":true}');
			expect(localStorage.getItem('flexibleMenu:main')).toBe('{"open":true}');
		});

		it('retains the legacy value and leaves migration retryable when copying fails', async () => {
			const migrateStorage = await freshMigration(
				makeMemoryStorage({}, (key) => key === 'mindstep_theme')
			);
			vi.spyOn(console, 'warn').mockImplementation(() => {});
			localStorage.setItem('theme', 'dark');

			migrateStorage();

			expect(localStorage.getItem('theme')).toBe('dark');
			expect(localStorage.getItem('mindstep_migrated_to_v5')).toBeNull();
		});

		it('retries migration when the completion marker cannot be written', async () => {
			let failMarkerWrite = true;
			const storage = makeMemoryStorage(
				{},
				(key) => failMarkerWrite && key === 'mindstep_migrated_to_v5'
			);
			const migrateStorage = await freshMigration(storage);

			migrateStorage();
			expect(localStorage.getItem('mindstep_migrated_to_v5')).toBeNull();

			failMarkerWrite = false;
			const retryMigration = await freshMigration(storage);
			retryMigration();
			expect(localStorage.getItem('mindstep_migrated_to_v5')).toBe('true');
		});
	});

	it('setJSON() не кидає на переповненні — саме через нього пишуться налаштування', async () => {
		const s = await freshStorage(
			makeMemoryStorage({
				setItem: () => {
					throw new DOMException('quota', 'QuotaExceededError');
				}
			})
		);
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(() => s.setJSON('gameSettings', { size: 4 })).not.toThrow();
		expect(s.setJSON('gameSettings', { size: 4 })).toBe(false);
	});

	it('setJSON() повертає false на циклічній структурі й не вимикає сховище', () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const cyclic: Record<string, unknown> = {};
		cyclic.self = cyclic;
		expect(storageService.setJSON('cyclic', cyclic)).toBe(false);
		// Сховище справне — зіпсовані були дані, тому наступний запис проходить.
		expect(storageService.set('theme', 'dark')).toBe(true);
	});

	it('виживає, коли кидає сам доступ до localStorage (iframe без прав)', async () => {
		vi.resetModules();
		Object.defineProperty(globalThis, 'localStorage', {
			configurable: true,
			get() {
				throw new DOMException('blocked', 'SecurityError');
			}
		});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const s = (await import('./storage')).storageService;
		expect(s.get('theme')).toBeNull();
		expect(s.set('theme', 'dark')).toBe(false);
		expect(() => s.clear()).not.toThrow();
	});

	it('попереджає в консоль один раз, а не на кожен виклик', async () => {
		const s = await freshStorage(
			makeMemoryStorage({
				setItem: () => {
					throw new DOMException('quota', 'QuotaExceededError');
				}
			})
		);
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		s.set('a', '1');
		s.set('b', '2');
		s.set('c', '3');
		expect(warn).toHaveBeenCalledTimes(1);
	});
});
