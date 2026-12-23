import type { Firestore } from 'firebase/firestore';
import { collection, doc, getDocs, limit, query, writeBatch } from '../firebaseSdk';
import { getFirestoreDb } from '../firebaseService';
import { logService } from '../logService.svelte';

/**
 * ПІДПИСКИ, і друзі як їхня взаємність.
 *
 * ## Дві половини, а не дві копії
 *
 * `users/{uid}/following/{target}` відповідає «на кого підписаний я»,
 * `users/{target}/followers/{uid}` — «хто підписаний на нього». Це РІЗНІ питання,
 * і обидва треба відповідати одним читанням: без дзеркала друге вимагало б
 * перебрати всіх користувачів, а перелічувати `users` заборонено правилом.
 *
 * Автор кожної половини свій: у `following` пише лише власник, у `followers` —
 * лише той, хто підписується. Тому це не дублювання, а дві половини з різними
 * правами (`firestore.rules`).
 *
 * ## ДРУГ — ВЗАЄМНА ПІДПИСКА
 *
 * Так само, як у сусідніх `Slovko` і `VetCrewGames`, і причина не в наслідуванні:
 * односторонню підписку видно лише тому, хто підписався, а «друзі» — це
 * відношення, у якому погодилися обидва. Перевірити взаємність можна рівно одним
 * способом — подивившись з обох боків, і саме тому дзеркало обовʼязкове.
 *
 * ## Обидві половини — ОДНИМ записом
 *
 * Два окремі записи рвалися посередині, і списки двох людей розходилися назавжди.
 * Тепер відмова однієї половини (людина закрила підписки на себе) скасовує й другу.
 */

/** Скільком підпискам читатися за раз. Правило вимагає межі. */
const FOLLOW_LIMIT = 100;

/** Хто вважається другом: підписка є з обох боків. */
export interface Follow {
	uid: string;
	/** Чи взаємно. `false` — я підписаний, а він на мене ні. */
	mutual: boolean;
}

function db(): Firestore {
	return getFirestoreDb();
}

/**
 * Підписатися.
 *
 * КИДАЄ, і навмисно: це дія, яку людина щойно натиснула. Найчастіша відмова —
 * `permission-denied`, і вона означає конкретну річ: той, на кого підписуються,
 * закрив підписки на себе. Мовчазна невдача виглядала б як кнопка, що не працює.
 */
export async function follow(me: string, target: string): Promise<void> {
	if (me === target) throw new Error('self-follow');
	const at = Date.now();
	const batch = writeBatch(db());
	batch.set(doc(db(), 'users', target, 'followers', me), { at });
	batch.set(doc(db(), 'users', me, 'following', target), { at });
	await batch.commit();
}

/** Прибрати обидві половини кожної пари «хто → на кого». */
async function dropFollows(pairs: { from: string; to: string }[]): Promise<void> {
	const batch = writeBatch(db());
	for (const { from, to } of pairs) {
		batch.delete(doc(db(), 'users', from, 'following', to));
		batch.delete(doc(db(), 'users', to, 'followers', from));
	}
	await batch.commit();
}

/** Відписатися. */
export async function unfollow(me: string, target: string): Promise<void> {
	await dropFollows([{ from: me, to: target }]);
}

/** Прибрати чужу підписку на себе — «прибери мене зі своїх підписок». */
export async function removeFollower(me: string, who: string): Promise<void> {
	await dropFollows([{ from: who, to: me }]);
}

type Branch = 'following' | 'followers';

const readBranch = (uid: string, branch: Branch) =>
	getDocs(query(collection(db(), 'users', uid, branch), limit(FOLLOW_LIMIT)));

/** Для екрана: збій читання дає порожній список, а не зламану панель. */
async function idsOf(uid: string, branch: Branch): Promise<string[]> {
	try {
		return (await readBranch(uid, branch)).docs.map((entry) => entry.id);
	} catch (error) {
		logService.error(`[FriendsService] ${branch} not read`, error);
		return [];
	}
}

/**
 * Позначити взаємні — ЧИСТА функція, і саме тому вона окремо.
 *
 * Взаємність — це факт про ДВА списки, і єдине, що тут можна зламати, — саме її
 * підрахунок: показати «друг» там, де підписка одностороння. Мережі для цього не
 * треба, тож і тест не потребує ні емулятора, ні моків
 * (`friendsService.spec.ts`).
 */
export function markMutual(mine: string[], theirs: string[]): Follow[] {
	const other = new Set(theirs);
	return mine.map((uid) => ({ uid, mutual: other.has(uid) }));
}

/**
 * Мої підписки з позначкою взаємності.
 *
 * Два читання, а не одне: взаємність можна порахувати лише маючи обидва боки.
 * Обидва запити обмежені — межа тут умова доступу, а не оптимізація.
 */
export async function listFollowing(uid: string): Promise<Follow[]> {
	const [following, followers] = await Promise.all([
		idsOf(uid, 'following'),
		idsOf(uid, 'followers')
	]);
	return markMutual(following, followers);
}

/** Хто підписаний на мене. Взаємність рахується так само, з обох боків. */
export async function listFollowers(uid: string): Promise<Follow[]> {
	const [following, followers] = await Promise.all([
		idsOf(uid, 'following'),
		idsOf(uid, 'followers')
	]);
	return markMutual(followers, following);
}

/**
 * Прибрати всі свої підписки — обидві половини кожної.
 *
 * Потрібне видаленню акаунта: після `deleteUser()` токена немає, а правила
 * вимагають `request.auth != null`, тож усе, що не прибрано ДО, лишається в чужих
 * списках рядками, які вказують у порожнє.
 *
 * Права рівно на це вже є: правило дозволяє видалити запис і тому, на кого
 * підписані («прибери мене зі своїх підписок»).
 *
 * КИДАЄ на збої: порожня відповідь замість помилки означала б «прибрано», і
 * акаунт видалявся б, лишаючи все. Сторінками — бо зв'язків буває понад сотню.
 */
export async function eraseFollows(uid: string): Promise<void> {
	for (const branch of ['following', 'followers'] as const) {
		for (;;) {
			const page = await readBranch(uid, branch);
			// Без мережі запит відповідає порожнім кешем, а не помилкою.
			if (page.metadata.fromCache) throw new Error(`${branch}: no server answer`);
			if (page.empty) break;
			await dropFollows(
				page.docs.map(({ id }) =>
					branch === 'following' ? { from: uid, to: id } : { from: id, to: uid }
				)
			);
		}
	}
}
