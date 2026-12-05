/** Префікс усіх ключів сховища залежить від середовища розгортання. */
export type StorageEnvironment = 'dev' | 'prod';

export function getStoragePrefix(environment: StorageEnvironment): string {
	return environment === 'dev' ? 'mindstep-dev_' : 'mindstep_';
}

export function shouldMigrateLegacyStorage(environment: StorageEnvironment): boolean {
	return environment === 'prod';
}

const configuredEnvironment = import.meta.env.VITE_ENV;
if (configuredEnvironment !== undefined && configuredEnvironment !== 'dev' && configuredEnvironment !== 'prod') {
	throw new Error(`Unsupported VITE_ENV value: ${configuredEnvironment}`);
}

export const STORAGE_ENVIRONMENT: StorageEnvironment =
	configuredEnvironment ?? (import.meta.env.MODE === 'development' ? 'dev' : 'prod');
export const STORAGE_PREFIX = getStoragePrefix(STORAGE_ENVIRONMENT);

/** Єдиний спосіб отримати повний ключ. */
export function getStorageKey(key: string): string {
	return STORAGE_PREFIX + key;
}
