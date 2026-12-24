/**
 * ПЕРЕЇЗД ХЕШУ ПОШТИ З ПУБЛІЧНОГО ПРОФІЛЮ В `emailLookup/{хеш}`.
 *
 * ## Навіщо
 *
 * Хеш без солі в `profiles/{uid}` читає кожен, хто увійшов: маючи список відомих
 * адрес, так з'ясовують пошту людини за її `uid`. `emailLookup` читається лише по
 * одному документу, тобто тим, хто вже знає адресу.
 *
 * ## Порядок — і чому саме такий
 *
 *  1. Викласти правила й сайт, які пишуть хеш у ОБИДВА місця. Відкриті вкладки з
 *     попередньою версією далі шукають у профілях і нічого не помічають.
 *  2. `--apply` — створити покажчики тим, хто профілю відтоді не зберігав.
 *  3. За кілька тижнів, коли попередньої версії ні в кого не лишилося: у
 *     `profilesService.ts` писати `searchableEmailHash: deleteField()` завжди й
 *     прибрати з `findByEmail` запит до `profiles`; викласти.
 *  4. `--strip --apply` — прибрати хеш із решти профілів. НЕЗВОРОТНО: відтоді
 *     попередня версія сайту цих людей не знаходить.
 *  5. У `firestore.rules` закрити `list` на `profiles` і прибрати поле з переліку
 *     дозволених, а в `firestore.indexes.json` — індекс. Не раніше за крок 4:
 *     правило звіряє ВЕСЬ документ, і профіль зі старим полем не зберігся б.
 *
 * Витік закривають кроки 3–5; перші два лише готують до них без перерви в пошуку.
 *
 * ## Запуск
 *
 *   GOOGLE_APPLICATION_CREDENTIALS=/шлях/до/ключа.json \
 *   node scripts/migrate-email-lookup.mjs [--strip] [--apply]
 *
 * Без `--apply` лише ПОКАЗУЄ, що зробив би. Повторний запуск безпечний. З
 * `FIRESTORE_EMULATOR_HOST` ходить в емулятор, і ключ тоді не потрібен.
 */
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

const APPLY = process.argv.includes('--apply');
const STRIP = process.argv.includes('--strip');
const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST;
const KEY_FILE = process.env.GOOGLE_APPLICATION_CREDENTIALS;
const CONFIG_SOURCE = 'src/lib/services/firebaseService.ts';

if (!EMULATOR && !KEY_FILE) {
	console.error('Немає GOOGLE_APPLICATION_CREDENTIALS — шляху до ключа сервісного акаунта.');
	process.exit(2);
}

const PROJECT = EMULATOR
	? (process.env.GCLOUD_PROJECT ?? 'demo-mindstep')
	: /projectId:\s*["']([^"']+)["']/.exec(readFileSync(CONFIG_SOURCE, 'utf8'))?.[1];
if (!PROJECT) {
	console.error(`У ${CONFIG_SOURCE} немає projectId — невідомо, у яку базу йти.`);
	process.exit(2);
}

/** Access token сервісного акаунта — той самий потік, що у `firestore-ttl.mjs`. */
async function accessToken() {
	if (EMULATOR) return 'owner';
	const key = JSON.parse(readFileSync(KEY_FILE, 'utf8'));
	const now = Math.floor(Date.now() / 1000);
	const encode = (part) => Buffer.from(JSON.stringify(part)).toString('base64url');
	const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
		iss: key.client_email,
		scope: 'https://www.googleapis.com/auth/datastore',
		aud: 'https://oauth2.googleapis.com/token',
		iat: now,
		exp: now + 3600
	})}`;
	const signature = createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url');
	const res = await fetch('https://oauth2.googleapis.com/token', {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
			assertion: `${unsigned}.${signature}`
		})
	});
	const body = await res.json();
	if (!res.ok) throw new Error(`не вдалося отримати токен (${res.status}): ${JSON.stringify(body)}`);
	return body.access_token;
}

const token = await accessToken();
const BASE = `${EMULATOR ? `http://${EMULATOR}` : 'https://firestore.googleapis.com'}/v1/projects/${PROJECT}/databases/(default)/documents`;

/** Запит до бази. `expected` — відмови, які викличник розбирає сам. */
async function call(path, { method = 'GET', body, expected = [] } = {}) {
	const res = await fetch(`${BASE}/${path}`, {
		method,
		headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
		...(body ? { body: JSON.stringify(body) } : {})
	});
	if (!res.ok && !expected.includes(res.status)) {
		throw new Error(`${method} дало ${res.status}: ${await res.text()}`);
	}
	return { status: res.status, body: await res.json() };
}

/** Профілі, у яких хеш є. */
async function profilesWithHash() {
	const found = [];
	let pageToken = '';
	do {
		const params = new URLSearchParams({ pageSize: '300', ...(pageToken ? { pageToken } : {}) });
		params.append('mask.fieldPaths', 'searchableEmailHash');
		params.append('mask.fieldPaths', 'privacy');
		const { body } = await call(`profiles?${params}`);
		for (const entry of body.documents ?? []) {
			const hash = entry.fields?.searchableEmailHash?.stringValue;
			if (hash === undefined) continue;
			found.push({
				uid: entry.name.split('/').pop(),
				hash,
				// Рівно та умова, з якою шукає попередня версія сайту.
				searchable: entry.fields?.privacy?.mapValue?.fields?.search?.booleanValue === true
			});
		}
		pageToken = body.nextPageToken ?? '';
	} while (pageToken);
	return found;
}

/** На кого вказує покажчик. `null` — його немає. */
async function lookupOwner(hash) {
	const { status, body } = await call(`emailLookup/${hash}`, { expected: [404] });
	return status === 404 ? null : (body.fields?.uid?.stringValue ?? '');
}

const profiles = await profilesWithHash();
/*
 * Хеш у профілі правило не звіряло з поштою, тож його міг записати хто завгодно.
 * Коли той самий хеш у двох профілях, справжнього власника звідси не видно: покажчик
 * створить він сам, щойно збереже профіль, — там пошту звіряє правило.
 */
const claims = new Map();
for (const { hash } of profiles) claims.set(hash, (claims.get(hash) ?? 0) + 1);

const count = { done: 0, ready: 0, skipped: 0 };
const skip = (uid, why) => {
	count.skipped += 1;
	console.log(`  пропущено ${uid}: ${why}`);
};

for (const { uid, hash, searchable } of profiles) {
	// Хеш іде в адресу документа, тож нічого, крім хешу, там бути не може.
	const isHash = /^[0-9a-f]{64}$/.test(hash);
	const owner = isHash && searchable ? await lookupOwner(hash) : null;

	if (STRIP) {
		if (isHash && searchable && owner === null) {
			skip(uid, 'покажчика ще немає, без хешу людину не знайти');
			continue;
		}
		if (APPLY) {
			await call(
				`profiles/${encodeURIComponent(uid)}?updateMask.fieldPaths=searchableEmailHash&currentDocument.exists=true`,
				{ method: 'PATCH', body: { fields: {} } }
			);
		}
		count.done += 1;
		continue;
	}

	if (!searchable) skip(uid, 'пошук вимкнено');
	else if (!isHash) skip(uid, 'у полі не хеш');
	else if (owner === uid) count.ready += 1;
	else if (owner !== null) skip(uid, 'покажчик уже належить іншому');
	else if (claims.get(hash) > 1) skip(uid, 'той самий хеш у кількох профілях');
	else {
		if (APPLY) {
			const { status } = await call(`emailLookup?documentId=${hash}`, {
				method: 'POST',
				body: { fields: { uid: { stringValue: uid } } },
				// Людина встигла зберегти профіль сама — її запис точніший за наш.
				expected: [409]
			});
			if (status === 409) {
				count.ready += 1;
				continue;
			}
		}
		count.done += 1;
	}
}

const verb = STRIP ? 'хеш прибрано' : 'покажчик створено';
console.log(`Проєкт: ${PROJECT}. Профілів із хешем: ${profiles.length}.`);
console.log(`${APPLY ? verb : `БУЛО Б: ${verb}`}: ${count.done}; уже готово: ${count.ready}; пропущено: ${count.skipped}.`);
if (!APPLY) console.log('Нічого не змінено. Додайте --apply, щоб виконати.');
