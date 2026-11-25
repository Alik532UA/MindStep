import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';
import { visualizer } from 'rollup-plugin-visualizer';
import { VitePWA, type ManifestOptions, type Display } from 'vite-plugin-pwa';
import { readFileSync } from 'fs';

const pkg = JSON.parse(readFileSync('./package.json', 'utf-8'));

// ВАЖЛИВО: у vite.config.ts треба використовувати process.env
// Синхронізуємо з svelte.config.js: для prod використовуємо /MindStep
const isProd = process.env.NODE_ENV === 'production';
const base = process.env.BASE_PATH || (isProd ? '/MindStep' : '/');

const manifest: Partial<ManifestOptions> = {
	name: 'MindStep',
	short_name: 'MindStep',
	description: 'Стратегічна гра на витривалість та просторову уяву',
	id: base.endsWith('/') ? base : `${base}/`, // Унікальний ідентифікатор додатка
	scope: base.endsWith('/') ? base : `${base}/`,
	start_url: base.endsWith('/') ? base : `${base}/`,
	display: 'standalone' as Display,
	background_color: '#1a1a1a',
	theme_color: '#1a1a1a',
	lang: 'uk',
	icons: [
		{
			src: 'icon-192.png',
			sizes: '192x192',
			type: 'image/png',
			/*
			 * 'any', а не 'maskable' — ЗАМІРЯНО, а не за смаком.
			 *
			 * `maskable` — це обіцянка, що вміст малюнка вміщується у внутрішнє
			 * коло діаметром 80% сторони: решту система має право обрізати під
			 * свою маску. У цієї іконки тло прозоре, вміст займає 78.6% площі й
			 * доходить до самого краю — радіус вмісту 96 px при полі безпеки
			 * 76.8. Тобто система обрізала б малюнок по колу.
			 *
			 * Невиконана обіцянка тут гірша за відсутню: без `maskable` система
			 * сама покладе логотип на підкладку й додасть поле.
			 *
			 * Щоб повернути `maskable`, потрібен ІНШИЙ файл: суцільне тло на весь
			 * квадрат плюс логотип у центральних 80%.
			 *
			 * ТУТ СТОЯВ ПРИКЛАД, І ВІН БУВ НЕПРАВДОЮ. Було написано, що так
			 * зроблено в сусідньому `AudioRemote` — «тло rgb(8,12,20), вміст 8%
			 * площі, радіус 56 при полі 77, і там обіцянка виконується».
			 * Переміряно декодуванням самого PNG: у того значка по всьому
			 * периметру (768 пікселів) НЕМАЄ ЖОДНОГО непрозорого, тобто
			 * суцільного тла немає зовсім, а радіус вмісту 110.4 при полі
			 * безпеки 76.8. Це сквіркл із прозорими кутами, тобто рівно те, чого
			 * `maskable` оголошувати не можна; там це вже виправлено на `any`.
			 *
			 * Прикладу зі справжніми числами натомість немає навмисно: перевірити
			 * геометрію значка можна лише декодуванням PNG, гейта на це немає
			 * ніде, а твердження про чужий файл застаріває від чужого коміту.
			 */
			purpose: 'any'
		},
		{
			src: 'icon-512.png',
			sizes: '512x512',
			type: 'image/png',
			purpose: 'any' // Найкращий вибір для Splash Screen
		}
	]
};

export default defineConfig(({ mode }) => {
	const isDev = mode === 'development';

	return {
		base,
		define: {
			__APP_VERSION__: JSON.stringify(pkg.version),
		},
		plugins: [
			sveltekit(),
			visualizer({
				filename: 'bundle-stats.html',
				template: 'treemap',
				open: false,
				sourcemap: false
			}),
			VitePWA({
				filename: 'service-worker.js',
				/*
				 * `prompt`, а не `autoUpdate` (VERSIONING-v9 § 4.4, § 4.5
				 * `VER-OPEN-TAB-SURVIVES`, HIGH).
				 *
				 * Тут стояло `autoUpdate` разом із `skipWaiting: true` і
				 * `clientsClaim: true`. Обидва прапорці означають одне: новий
				 * воркер не чекає, а забирає ВЖЕ ВІДКРИТУ вкладку під себе.
				 * Далі `cleanupOutdatedCaches` прибирає з передкешу старі
				 * чанки, і сторінка, яка тримає їхні адреси, отримує 404 на
				 * перший же перехід. SvelteKit це витягує повним
				 * перезавантаженням (`native_navigation` після
				 * `updated.check()`), тобто екран не білий — але партія,
				 * налаштування й позиція в грі зникають без жодного запитання.
				 *
				 * Друге, гірше: `ReloadPrompt.svelte` змонтований у
				 * `+layout.svelte` і показує пропозицію «оновитися» по
				 * `needRefresh`. При `skipWaiting` воркер НЕ чекає ніколи, тож
				 * `needRefresh` не ставало `true` жодного разу — тобто готовий
				 * UI із двома кнопками був мертвим кодом, а рішення про
				 * оновлення ухвалював воркер.
				 *
				 * Тепер новий воркер стоїть у `waiting`, людина бачить
				 * пропозицію, і `updateServiceWorker(true)` застосовує її
				 * повним перезавантаженням — коли вона сама цього захоче.
				 *
				 * Інваріант, що тримає це: `src/stale-build.test.ts` (джерела)
				 * і `scripts/check-build.mjs` (зібраний `service-worker.js` —
				 * доказ, що генератор справді не вставив `skipWaiting()`).
				 */
				registerType: 'prompt',
				manifest,
				injectRegister: false,
				workbox: {
					cleanupOutdatedCaches: true,
					globPatterns: isDev
						? [] 
						: ['**/*.{js,css,html,ico,png,svg,webp,woff2,json}'],
					// navigateFallback має бути відносним до base або повним шляхом.
					//
					// Файл — ТОЙ САМИЙ, що й `fallback` у `svelte.config.js`: офлайн
					// воркер мусить віддавати рівно ту оболонку, яку віддав би сервер.
					// Доки тут стояв `index.html`, це збігалося випадково — бо той же
					// `index.html` був і фолбеком адаптера.
					navigateFallback: isDev ? null : `${base}/404.html`.replace(/\/+/g, '/'),
					navigateFallbackDenylist: [/^\/version\.json$/],
					dontCacheBustURLsMatching: /-[a-f0-9]{8}\./,
				},
				devOptions: {
					enabled: false,
					suppressWarnings: true,
					type: 'module',
				}
			})
		],
		build: {
			sourcemap: true,
			rollupOptions: {
				output: {
					manualChunks(id) {
						if (id.includes('node_modules/@firebase/firestore') || id.includes('node_modules/firebase/firestore')) {
							return 'firebase-firestore';
						}
						if (id.includes('node_modules/@firebase/database') || id.includes('node_modules/firebase/database')) {
							return 'firebase-rtdb';
						}
						if (id.includes('node_modules/@firebase/auth') || id.includes('node_modules/firebase/auth')) {
							return 'firebase-auth';
						}
						return undefined;
					}
				}
			}
		},
		test: {
			// І `.spec.ts`, і `.test.ts`: конвенція проєкту — `.spec.ts`, але
			// файл із «неправильним» суфіксом раніше просто не запускався, і
			// це нічим не було видно — vitest звітував успіх, не подивившись
			// на нього (AI-AGENT-PITFALLS-v8 § 1).
			include: ['src/**/*.{spec,test}.ts'],

			/*
			 * 20 с замість типових 5, і це НЕ приховування повільного тесту.
			 *
			 * Більшість гейтів цього проєкту — інваріанти по джерелах: вони
			 * обходять усе дерево `src/` і читають кожен файл. Поодинці такий
			 * гейт відпрацьовує за 1–2 с, але 53 файли йдуть паралельними
			 * форками, і на зайнятій машині кілька з них не вкладаються в 5 с.
			 *
			 * Падає щоразу ІНШИЙ набір — `cloud-database`, `hotkeys`,
			 * `structure`, `doc-facts`, — і завжди з `Test timed out in
			 * 5000ms`, жодного разу з провалом твердження. Тобто червоне тут
			 * означало «машина зайнята», а не «код зламаний»; таку перевірку
			 * починають прогортати, і вона перестає працювати як гейт
			 * (CODE-QUALITY-v8 § 6.4.1: гейт, який доводиться ігнорувати,
			 * гірший за відсутній).
			 *
			 * Зависання це не ховає: тест, який справді не завершується,
			 * упаде так само, просто на 15 с пізніше.
			 */
			testTimeout: 20000
		}
	};
});
