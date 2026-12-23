import { onValue, ref } from './firebaseSdk';
import { getRealtimeDb } from './firebaseService';

/**
 * ГОДИННИК СЕРВЕРА.
 *
 * Початок ходу позначає сервер, а відлік іде на пристрої. Годинник, що поспішає
 * на довжину ходу, лишав людині одну секунду на кожен хід. Realtime Database
 * сама повідомляє різницю між ними — додаємо її до місцевого часу.
 */
let offsetMs = 0;

/** Котра година на сервері. Доки різниця невідома — місцевий час. */
export function serverNow(): number {
	return Date.now() + offsetMs;
}

/**
 * Дізнатися різницю. Чекає не довше за `timeoutMs`: партія не мусить стояти через
 * базу, яка мовчить. Пізня відповідь теж зарахується, а слухач зніметься сам.
 */
export async function syncServerClock(timeoutMs = 2000): Promise<void> {
	let settle = () => {};
	const answered = new Promise<void>((resolve) => (settle = resolve));
	const stop = onValue(ref(getRealtimeDb(), '.info/serverTimeOffset'), (snapshot) => {
		const value: unknown = snapshot.val();
		// До з'єднання різниці ще немає, і вузол порожній.
		if (typeof value !== 'number') return;
		offsetMs = value;
		settle();
	});
	void answered.then(stop);

	let timer: ReturnType<typeof setTimeout> | undefined;
	const tooLong = new Promise<void>((resolve) => (timer = setTimeout(resolve, timeoutMs)));
	await Promise.race([answered, tooLong]);
	clearTimeout(timer);
}
