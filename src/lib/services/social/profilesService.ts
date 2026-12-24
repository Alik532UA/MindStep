import type { Firestore } from 'firebase/firestore';
import {
	collection,
	deleteField,
	doc,
	getDoc,
	getDocs,
	limit,
	query,
	where,
	writeBatch
} from '../firebaseSdk';
import { getFirestoreDb } from '../firebaseService';
import { logService } from '../logService.svelte';
import { hashEmail } from './emailHash';
import { isAvatar } from '#lib/config/avatars.ts';
import { isCountry } from '#lib/config/countries.ts';

/**
 * ПУБЛІЧНИЙ ПРОФІЛЬ: те, що видно іншим, — і рівно це.
 *
 * ## Чому окрема колекція, а не `users/{uid}`
 *
 * `users/{uid}` читає ЛИШЕ власник, і це правильно: там рекорд, нікнейм і час
 * останньої активності. Але щоб людину можна було знайти й підписатися на неї,
 * частину цього мусить бачити хтось інший — тобто потрібен документ, який
 * читається публічно. Одна колекція на дві задачі означала б або відкрити
 * приватне, або зробити профіль непошуковим.
 *
 * ## Що тут лежить і чого тут НЕ лежить
 *
 * Імʼя, аватар (`значок:колір`), країна двома літерами, перемикачі приватності —
 * і ХЕШ пошти замість самої пошти. Правил рівня поля у Firestore не існує: дозвіл
 * читати документ означає дозвіл читати всі його поля (`emailHash.ts`).
 *
 * Рекорду тут немає: він уже публічний у `leaderboards`, і другий екземпляр того
 * самого числа розійшовся б із першим.
 *
 * ## Згоду на пошук тримає ПРАВИЛО
 *
 * Запит без `where('privacy.search', '==', true)` Firestore відкидає цілком —
 * так написане правило `list`. Тобто вимкнений пошук означає відсутність у
 * знахідках, а не фільтр на клієнті, який видно лише тому, хто дивиться екраном.
 */

/** Перемикачі приватності. Типово дозволено все — див. `OPEN_PRIVACY`. */
export interface Privacy {
	/** Бути в пошуку людей. */
	search: boolean;
	/** Дозволяти підписуватися на себе. */
	follow: boolean;
	/** Показуватися в таблиці лідерів. */
	board: boolean;
}

/** Публічний профіль однієї людини. */
export interface PublicProfile {
	uid: string;
	displayName: string;
	avatar?: string;
	country?: string;
	privacy: Privacy;
}

/**
 * Типово дозволено все, і це не оптимізм: документа може ще не бути, і його
 * відсутність означає «людина не торкалася перемикачів». Показати їх вимкненими
 * означало б збрехати про стан, якого ніхто не задавав.
 */
export const OPEN_PRIVACY: Privacy = { search: true, follow: true, board: true };

/** Скільком знахідкам показуватися. Те саме число вимагає правило `list`. */
const SEARCH_LIMIT = 20;

const COLLECTION = 'profiles';

/**
 * Покажчик «хеш пошти → `uid`». Читається лише по одному документу, тобто тим, хто
 * вже знає адресу; дізнатися з нього пошту людини за її `uid` не можна.
 *
 * Перехідний стан: хеш поки що пишеться і в профіль, бо попередня версія сайту
 * шукає там. Порядок завершення — у `scripts/migrate-email-lookup.mjs`.
 */
const LOOKUP = 'emailLookup';

function db(): Firestore {
	return getFirestoreDb();
}

/** Привести прочитане до форми, якій можна вірити. */
function sanitize(uid: string, raw: Record<string, unknown>): PublicProfile {
	const privacy = (raw.privacy ?? {}) as Partial<Privacy>;
	return {
		uid,
		displayName: typeof raw.displayName === 'string' ? raw.displayName : '',
		// Невідомий аватар і невідома країна не малюються зовсім: `<img>` на
		// неіснуючий прапор дає порожню рамку, тобто дефект, видний лише розробнику.
		avatar: isAvatar(raw.avatar) ? (raw.avatar as string) : undefined,
		country: isCountry(raw.country) ? String(raw.country).toLowerCase() : undefined,
		privacy: {
			search: privacy.search !== false,
			follow: privacy.follow !== false,
			board: privacy.board !== false
		}
	};
}

/**
 * Те саме, але збій КИДАЄ, а `null` означає рівно «документа немає».
 *
 * Свій профіль читаємо так: інакше обрив зв'язку виглядав би як новий гравець, і
 * поверх справжнього імені ліг би порожній профіль.
 */
export async function loadProfile(uid: string): Promise<PublicProfile | null> {
	const snap = await getDoc(doc(db(), COLLECTION, uid));
	return snap.exists() ? sanitize(uid, snap.data() as Record<string, unknown>) : null;
}

/** Документ профілю — для транзакції, яка звіряє згоду разом зі своїм записом. */
export function profileRef(uid: string) {
	return doc(db(), COLLECTION, uid);
}

/** Чи дозволено показ у таблиці лідерів. Немає документа — перемикачів не торкалися. */
export function showsOnBoard(raw: Record<string, unknown> | undefined): boolean {
	return raw ? sanitize('', raw).privacy.board : OPEN_PRIVACY.board;
}

/** Публічний профіль за `uid`. `null` — його ще немає або читання не вдалося. */
export async function readProfile(uid: string): Promise<PublicProfile | null> {
	try {
		return await loadProfile(uid);
	} catch (error) {
		logService.error('[ProfilesService] Profile not read', error);
		return null;
	}
}

/**
 * Кілька профілів за їхніми `uid` — для списку підписок.
 *
 * По одному читанню на людину, а не запитом: `documentId() in [...]` обмежений
 * тридцятьма значеннями й вимагає окремого індексу, а список підписок і так
 * короткий. Кого немає — той просто зникає зі списку. Збій читання КИДАЄ.
 */
export async function readProfiles(uids: string[]): Promise<PublicProfile[]> {
	const found = await Promise.all(uids.map((uid) => loadProfile(uid)));
	return found.filter((profile): profile is PublicProfile => profile !== null);
}

/**
 * Зберегти свій публічний профіль.
 *
 * КИДАЄ: це дія, яку людина щойно натиснула, і мовчазна невдача виглядала б як
 * збережений профіль, якого немає.
 *
 * Хеш пошти оновлюється разом із рештою, однією дією: інакше профіль уже був би, а
 * знайти людину ще не можна — або пошук вимкнено, а покажчик лишився.
 *
 * Поле, якого не передано, лишається як було; `null` його ПРИБИРАЄ. Запис зливає
 * документ, тож пропущене порожнє поле означало б «прапор лишився назавжди».
 */
export async function saveProfile(
	uid: string,
	email: string | null,
	profile: {
		displayName?: string;
		avatar?: string | null;
		country?: string | null;
		privacy: Privacy;
	}
): Promise<void> {
	// Вимкнений пошук не лишає в публічному документі й хешу пошти.
	const ownHash = await hashEmail(email);
	const emailHash = profile.privacy.search ? ownHash : null;
	const batch = writeBatch(db());
	batch.set(
		doc(db(), COLLECTION, uid),
		{
			// `undefined` у `setDoc` кидає ще до мережі, тож такого поля тут не буде.
			...(profile.displayName === undefined
				? {}
				: { displayName: profile.displayName.slice(0, 32) }),
			...(profile.avatar === undefined ? {} : { avatar: profile.avatar || deleteField() }),
			...(profile.country === undefined ? {} : { country: profile.country || deleteField() }),
			searchableEmailHash: emailHash || deleteField(),
			privacy: profile.privacy,
			updatedAt: Date.now()
		},
		{ merge: true }
	);
	if (emailHash) batch.set(doc(db(), LOOKUP, emailHash), { uid });
	else if (ownHash) batch.delete(doc(db(), LOOKUP, ownHash));
	await batch.commit();
}

/** Прибрати свій публічний профіль і покажчик на нього — частина видалення акаунта. */
export async function removeProfile(uid: string, email: string | null): Promise<void> {
	const ownHash = await hashEmail(email);
	const batch = writeBatch(db());
	batch.delete(doc(db(), COLLECTION, uid));
	if (ownHash) batch.delete(doc(db(), LOOKUP, ownHash));
	await batch.commit();
}

/** Кого називає покажчик. Згоду звіряємо ще раз: попередня версія сайту його не прибирає. */
async function findByLookup(emailHash: string): Promise<PublicProfile | null> {
	const entry = await getDoc(doc(db(), LOOKUP, emailHash));
	if (entry.metadata.fromCache) throw new Error('Search: no server answer');
	const uid: unknown = entry.data()?.uid;
	const profile = typeof uid === 'string' ? await loadProfile(uid) : null;
	return profile?.privacy.search ? profile : null;
}

/**
 * Знайти людину за ПОШТОЮ — точним збігом, по хешу.
 *
 * ## Чому не за іменем
 *
 * Пошук за префіксом імені знаходить випадкових людей і дозволяє добирати
 * схожі імена, тобто вдавати іншого. У сусідньому `Slovko` він саме тому й
 * вимкнений — прямо в коді, з підписом. Пошта ж — те, що людина сама комусь
 * сказала: знайти за нею можна лише того, кого вже знаєш.
 *
 * ## Чому хеш працює так само добре
 *
 * Точний збіг порівнює рівні значення, а SHA-256 рівність зберігає. Витягти з
 * колекції саму адресу при цьому неможливо — тобто пошук лишається, а перелік
 * пошт зникає.
 *
 * КИДАЄ на збої: порожній список означає «такої людини немає».
 */
export async function findByEmail(email: string): Promise<PublicProfile[]> {
	const emailHash = await hashEmail(email);
	if (!emailHash) return [];

	const known = await findByLookup(emailHash);
	if (known) return [known];

	// Хто не відкривав профіль від появи покажчика, той є лише в самих профілях.
	const found = await getDocs(
		query(
			collection(db(), COLLECTION),
			where('searchableEmailHash', '==', emailHash),
			// Умова згоди — не фільтр, а вимога правила: без неї запит відкидається.
			where('privacy.search', '==', true),
			limit(SEARCH_LIMIT)
		)
	);
	if (found.metadata.fromCache) throw new Error('Search: no server answer');
	return found.docs.map((entry) => sanitize(entry.id, entry.data() as Record<string, unknown>));
}
