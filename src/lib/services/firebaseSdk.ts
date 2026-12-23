import { NetworkError } from '#lib/errors/index.ts';
import { logService } from './logService.svelte';

/**
 * Відкладене завантаження Firebase SDK.
 *
 * SDK важить більше за весь код гри в критичному шляху, а потрібен лише
 * онлайну. Тому важкий код лежить у `firebaseSdkBundle.ts` і приїжджає
 * динамічним імпортом, а сервіси кличуть ТІ САМІ функції звідси: кожна з них
 * лише передає виклик завантаженому SDK.
 *
 * **Умова для того, хто кличе.** До завантаження виклик кидає. Його гарантує
 * один із двох шляхів: або є користувач (`authService.ensureUser()` і слухач
 * входу спершу вантажать SDK), або функція сама чекає `loadFirebase()`.
 * `authService.getCurrentUser()` до завантаження чесно каже «нікого» — рівно
 * те, що SDK казав до відновлення сеансу.
 */
type Sdk = typeof import('./firebaseSdkBundle');
type SdkFunction = {
	[K in keyof Sdk]: Sdk[K] extends (...args: never[]) => unknown ? K : never;
}[keyof Sdk];

let loaded: Sdk | null = null;
let loading: Promise<Sdk> | null = null;

/**
 * Завантажити SDK. Повторні виклики ділять одне завантаження; невдача не
 * запам'ятовується і завжди є `NetworkError`: тексти браузерів про незавантажений
 * модуль різні, а екрани онлайну мають показати одне — «немає зв'язку».
 */
export function loadFirebase(): Promise<Sdk> {
	loading ??= import('./firebaseSdkBundle').then(
		(sdk) => (loaded = sdk),
		(error: unknown) => {
			loading = null;
			throw new NetworkError('Firebase SDK не завантажився', { cause: error });
		}
	);
	return loading;
}

export function isFirebaseLoaded(): boolean {
	return loaded !== null;
}

/** Завантажений SDK. Кидає, якщо його ще немає: тихе `undefined` сховало б пропущене очікування. */
export function firebaseSdk(): Sdk {
	if (!loaded) throw new Error('Firebase SDK ще не завантажено');
	return loaded;
}

/**
 * Підписатися, щойно SDK є. Відписка діє й тоді, коли підписка ще не почалася.
 *
 * Немає мережі — чекаємо на неї й пробуємо знову: інакше людина, яка відкрила
 * гру офлайн, лишалася б без свого сеансу до перезавантаження.
 */
export function whenFirebaseLoaded(subscribe: () => () => void): () => void {
	if (loaded) return subscribe();

	let cancelled = false;
	let unsubscribe: (() => void) | null = null;
	const attempt = () => {
		if (cancelled) return;
		loadFirebase().then(
			() => {
				if (!cancelled) unsubscribe = subscribe();
			},
			(error: unknown) => {
				// `warn`: без мережі гра працює далі, і це не поломка застосунку.
				logService.warn('[FirebaseSdk] SDK не завантажився — чекаємо на мережу', error);
				if (!cancelled) window.addEventListener('online', attempt, { once: true });
			}
		);
	};
	attempt();

	return () => {
		cancelled = true;
		window.removeEventListener('online', attempt);
		unsubscribe?.();
	};
}

/** Функція SDK під тим самим іменем і типом (з перевантаженнями включно). */
function forward<K extends SdkFunction>(name: K): Sdk[K] {
	const call = (...args: unknown[]) =>
		(firebaseSdk()[name] as (...args: unknown[]) => unknown)(...args);
	return call as unknown as Sdk[K];
}

export const deleteUser = forward('deleteUser');
export const linkWithCredential = forward('linkWithCredential');
export const linkWithPopup = forward('linkWithPopup');
export const onAuthStateChanged = forward('onAuthStateChanged');
export const reauthenticateWithCredential = forward('reauthenticateWithCredential');
export const reauthenticateWithPopup = forward('reauthenticateWithPopup');
export const sendPasswordResetEmail = forward('sendPasswordResetEmail');
export const signInAnonymously = forward('signInAnonymously');
export const signInWithCredential = forward('signInWithCredential');
export const signInWithEmailAndPassword = forward('signInWithEmailAndPassword');
export const signInWithPopup = forward('signInWithPopup');
export const signOut = forward('signOut');
export const updatePassword = forward('updatePassword');
export const updateProfile = forward('updateProfile');

export const addDoc = forward('addDoc');
export const collection = forward('collection');
export const deleteDoc = forward('deleteDoc');
export const deleteField = forward('deleteField');
export const doc = forward('doc');
export const getDoc = forward('getDoc');
export const getDocs = forward('getDocs');
export const limit = forward('limit');
export const onSnapshot = forward('onSnapshot');
export const orderBy = forward('orderBy');
export const query = forward('query');
export const runTransaction = forward('runTransaction');
export const serverTimestamp = forward('serverTimestamp');
export const setDoc = forward('setDoc');
export const updateDoc = forward('updateDoc');
export const where = forward('where');
export const writeBatch = forward('writeBatch');

export const onDisconnect = forward('onDisconnect');
export const onValue = forward('onValue');
export const ref = forward('ref');
export const rtdbServerTimestamp = forward('rtdbServerTimestamp');
export const set = forward('set');
