import { test, expect } from './fixtures';

/**
 * Рантайм-дублікати `data-testid` (TESTID-AND-NAMING-v8 § 1.9.2).
 *
 * Статична перевірка (`src/testid-conventions.spec.ts`) бачить кожен testid у
 * джерелах, але не знає, скільки разів компонент опиниться на сторінці. Коли
 * той самий id відповідає двом елементам, Playwright бере перший-ліпший — тест
 * зелений, а перевіряє не те.
 *
 * Перелік розширений із трьох сторінок до семи: раніше поза перевіркою
 * лишалися ті, де найбільше повторюваних компонентів — правила, керування,
 * нагороди, приєднання до кімнати. Адмінських сторінок тут немає, а онлайн-гра
 * потребує кімнати, тому `/online` і `/game/*` не входять: покрити їх можна
 * лише з піднятим емулятором Firebase, і це окрема задача.
 *
 * `/about` був восьмим і прибраний разом із самим маршрутом: то був демо-файл
 * `npx sv create`, і в продакшн-збірці він віддавав порожній документ.
 */
const PAGES = [
	'/',
	'/settings',
	'/local-setup',
	'/rules',
	'/controls',
	'/rewards',
	'/join',
	// Сторінка чеклиста генерує по чотири локатори на пункт — саме той випадок,
	// де дублікат з'явився б непомітно.
	'/beta-test-checklists'
];

for (const path of PAGES) {
	test(`unique data-testid on ${path}`, async ({ page }) => {
		await page.goto(path);
		// Застосунок рендериться на клієнті (adapter-static із fallback), тому
		// одразу після goto DOM майже порожній. Без цього очікування перевірка
		// міряла порожню сторінку й проходила — саме так вона й «працювала» до
		// цього коміту.
		await page.waitForFunction(() => document.querySelectorAll('[data-testid]').length > 5);

		const ids = await page.$$eval('[data-testid]', (els) =>
			els.map((el) => el.getAttribute('data-testid') ?? '').filter(Boolean)
		);

		// Канарка: без неї порожня сторінка (зламаний білд, змінений base path)
		// давала б «дублікатів немає» — зелений тест на непрацюючому застосунку
		// (AI-AGENT-PITFALLS-v8 § 1).
		expect(ids.length, `${path}: жодного data-testid — перевірка мертва`).toBeGreaterThan(5);

		const dupes = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
		expect(dupes, `${path}: duplicate data-testid: ${dupes.join(', ')}`).toEqual([]);
	});
}

/**
 * Модальне вікно — діалог із назвою (ACCESSIBILITY-v8 § 4.4).
 *
 * Перевірка саме рантаймова, і саме через роль: `getByRole('dialog')` бачить
 * те, що бачить читалка, а не те, що написано в розмітці. До цього коміту
 * підкладка була `role="button"`, а сама картка вікна — безрольовим `div`:
 * тобто на екрані існувала кнопка на все вікно й НІ ОДНОГО діалогу. Ні
 * `svelte-check`, ні ESLint цього не бачать — обидва вважають розмітку
 * правильною, бо роль присутня, просто не та.
 *
 * Зворотний експеримент (AI-AGENT-PITFALLS-v8 § 1.1): прибрати `role="dialog"`
 * у `BaseModal.svelte` — перший `expect` червоніє на таймауті; прибрати
 * `aria-labelledby` разом із `id` заголовка — червоніє другий.
 *
 * `game-mode-modal` як зразок: це єдине вікно, яке відкривається з головної
 * одним кліком, без гри, кімнати й емулятора.
 */
test('модалка оголошується діалогом і має назву', async ({ page }) => {
	await page.goto('/');
	await page.addInitScript(() => {
		(window as unknown as Record<string, boolean>).updateNoticeDisabled = true;
	});
	await page.waitForFunction(() => document.querySelectorAll('[data-testid]').length > 5);

	await page.getByTestId('center-play-btn').click();

	const dialog = page.getByRole('dialog');
	await expect(dialog, 'вікно не оголошується діалогом').toBeVisible();

	// `/./` — будь-який непорожній підпис. Точний текст залежить від мови
	// інтерфейсу, і закріплювати його тут означало б зламати перевірку першим
	// же перекладом (I18N-v8 § 2).
	await expect(dialog, 'діалог без назви — читалка озвучує лише «діалог»').toHaveAccessibleName(
		/./
	);

	// Кнопки закриття в шапці тут немає навмисно: усі вікна головного меню —
	// варіанта `menu`, який шапки не малює зовсім, а `standard` вимагає початої
	// партії. Підпис хрестика перевіряє статичний інваріант у
	// `src/a11y-conventions.spec.ts` — і там же названо, чому саме статичний.
});

/**
 * Прихована сторінка чеклиста (BETA-CHECKLIST-v8 § 4, § 5.5).
 *
 * Перевіряється РАНТАЙМОВО, і це не вибір зі зручності. У цьому профілі
 * `+layout.ts` вимикає SSR для всього застосунку, тож `build/` містить один
 * `index.html` на всі маршрути: тег `<meta name="robots">` зі `<svelte:head>`
 * виставляє клієнт після гідрації, і в поданому HTML його немає. Скрипт над
 * `build/` перевіряє те, що видно там — `Disallow` у `robots.txt`; цей тег
 * видно лише в браузері.
 *
 * ОБИДВА боки обіцянки перевіряються окремо, і другий важливіший за перший:
 * зайвий `noindex` на грі вивів би її з індексу тихо, і дізнатися про це можна
 * було б лише з падіння трафіку.
 */
test('noindex стоїть на чеклисті й НЕ стоїть на грі', async ({ page }) => {
	await page.goto('/beta-test-checklists');
	await expect(page.getByTestId('beta-page-container')).toBeVisible({ timeout: 20_000 });
	await expect(
		page.locator('meta[name="robots"]'),
		'службова сторінка без noindex піде в індекс і конкуруватиме з грою'
	).toHaveAttribute('content', /noindex/);

	await page.goto('/');
	await page.waitForFunction(() => document.querySelectorAll('[data-testid]').length > 5);
	expect(
		await page.locator('meta[name="robots"][content*="noindex"]').count(),
		'noindex на головній — гра тихо зникає з індексу'
	).toBe(0);
});

/**
 * Сторінку чеклиста видно, і на ній є те, з чого вона складається.
 *
 * Канарка на саму сторінку: без неї перевірка `noindex` вище проходила б і на
 * порожньому екрані (AI-AGENT-PITFALLS-v8 § 1) — тег у `<svelte:head>`
 * з'явиться навіть якщо решта сторінки не намалювалася.
 */
test('чеклист малює вкладки, рівні та позначки', async ({ page }) => {
	await page.goto('/beta-test-checklists');
	await expect(page.getByTestId('beta-page-container')).toBeVisible({ timeout: 20_000 });

	await expect(page.getByTestId('beta-tab-online-btn')).toBeVisible();
	await expect(page.getByTestId('beta-level-manual-section')).toBeVisible();

	const progress = page.getByTestId('beta-progress-value');
	await expect(progress).toHaveText(/^0 \//);

	// Позначка змінює поступ — тобто стан справді десь лежить, а не малюється.
	await page.getByTestId('beta-vote-menu-1-ok-btn').click();
	await expect(progress).toHaveText(/^1 \//);
	await expect(page.getByTestId('beta-vote-menu-1-ok-btn')).toHaveAttribute(
		'aria-pressed',
		'true'
	);

	// Той самий стан удруге знімає позначку: помилковий клік мусить бути зворотним.
	await page.getByTestId('beta-vote-menu-1-ok-btn').click();
	await expect(progress).toHaveText(/^0 \//);
});

/**
 * Кожен елемент, до якого доходить Tab, показує, що він у фокусі
 * (ACCESSIBILITY-v8, HIGH — WCAG 2.4.7 Focus Visible, рівень AA).
 *
 * **Чому саме рантаймово.** Статично видно лише текст правил: у `src/` є
 * п'ятнадцять місць із `outline: none`, і більшість із них законні — поруч
 * стоїть власний індикатор (рамка поля, тінь, підсвітка). Відрізнити законне
 * від дірки можна лише склавши каскад, а склавши його — лише в браузері.
 * Перевірка з хибними спрацюваннями закінчується вимкненою перевіркою
 * (CODE-QUALITY-v8 § 6.4.1), тому статичного гейта тут немає навмисно.
 *
 * **Чому саме Tab, а не `element.focus()`.** `:focus-visible` за побудовою
 * залежить від того, ЯК прийшов фокус: після кліку мишею він не спрацьовує, і
 * саме заради цього `outline: none` і ставлять. Програмний `focus()` дав би
 * зелений результат на кнопці без жодної рамки.
 *
 * Перевіряється `outline-style`, а не ширина: нативна рамка Chromium — це
 * `outline-style: auto`, а її обчислена ширина одразу після Tab буває нульовою,
 * якщо на елементі висить `transition: all` (так у `.menu-button`). Ширина тут
 * дала б плаваючий гейт, стиль — ні.
 *
 * Зворотний експеримент (AI-AGENT-PITFALLS-v8 § 1.1): повернути
 * `.toggle-trigger:focus { outline: none }` у `MenuToggleTrigger.svelte` —
 * перевірка червоніє з `left-menu-toggle-btn` у переліку.
 */
test('кожен елемент у Tab-обході головної має видимий фокус', async ({ page }) => {
	await page.goto('/');
	await page.waitForFunction(() => document.querySelectorAll('[data-testid]').length > 5);

	const STOPS = 14;
	const naked: string[] = [];
	const visited = new Set<string>();

	for (let i = 0; i < STOPS; i++) {
		await page.keyboard.press('Tab');
		const stop = await page.evaluate(() => {
			const el = document.activeElement as HTMLElement | null;
			if (!el || el === document.body) return null;
			const style = getComputedStyle(el);
			return {
				name:
					el.getAttribute('data-testid') ??
					`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`,
				focusVisible: el.matches(':focus-visible'),
				outlineStyle: style.outlineStyle,
				boxShadow: style.boxShadow
			};
		});
		if (!stop) continue;
		visited.add(stop.name);
		// Індикатором вважається рамка або тінь: обидва видно оком, і обидва
		// зустрічаються в цьому проєкті (рамка — кнопки, тінь — поля вводу).
		const hasIndicator = stop.outlineStyle !== 'none' || stop.boxShadow !== 'none';
		if (stop.focusVisible && !hasIndicator) naked.push(stop.name);
	}

	// Канарка: без неї зламана навігація дає нуль зупинок і зелений результат.
	expect(
		visited.size,
		'Tab не дійшов до жодного елемента — перевірка міряє порожнечу'
	).toBeGreaterThan(7);

	expect(
		naked,
		`елементи у фокусі з клавіатури без жодного видимого індикатора: ${naked.join(', ')}`
	).toEqual([]);
});

/**
 * Підказка не вилазить за край вікна.
 *
 * `PROJECT-CONTEXT.md` тримав цю перевірку записаною умовою переведення
 * `Tooltip.svelte` з `export let` на руни: позиція там виводиться не зі стану, а
 * з ВИМІРУ DOM, тож зламати її можна так, що ні типи, ні `svelte-check` цього не
 * побачать. Арифметика меж перевіряється окремо й повністю
 * (`src/lib/utils/tooltipPosition.spec.ts`); тут — те, чого юніт-тест не бачить:
 * що вимір справді доїжджає до компонента (`bind:offsetWidth`), а результат —
 * до стилю елемента.
 *
 * **Вікно 900×100 — не примха.** Підказка стає під курсором зі зсувом 10 px, і
 * при звичайній висоті вона просто вміщається — перевірка була б зеленою навіть
 * із цілком вимкненим підтягуванням, тобто нічого не доводила б. При висоті 100
 * нижній край без підтягування опинився б за межею, і це стверджується
 * канаркою нижче, а не приймається на віру.
 *
 * Зворотний експеримент (AI-AGENT-PITFALLS-v8 § 1.1): змусити
 * `clampTooltipToViewport` віддавати `{ x, y }` без змін — перевірка червоніє
 * на нижньому краї.
 */
test('підказка тримається в межах вікна', async ({ page }) => {
	const VIEWPORT = { width: 900, height: 100 };
	const CURSOR_OFFSET = 10; // customTooltip: pageX + 10, pageY + 10

	await page.setViewportSize(VIEWPORT);
	// Кнопка «Назад», а не іконка головної: там підказку замінив видимий підпис.
	await page.goto('/rules');

	const target = page.getByTestId('floating-back-btn');
	await expect(target).toBeVisible();
	// `hover()` вішає підказку, `mouse.move` ставить курсор туди, де потрібно:
	// саме `mousemove` рухає підказку за курсором.
	await target.hover();
	// Після `hover()`: він чекає, поки кнопка довʼїде на місце.
	const box = (await target.boundingBox())!;
	const cursorY = box.y + box.height - 3;
	await page.mouse.move(box.x + box.width / 2, cursorY);

	const tooltip = page.locator('.tooltip');
	await expect(tooltip).toBeVisible({ timeout: 5000 });
	const shown = (await tooltip.boundingBox())!;

	expect(shown.width, 'підказка нульового розміру — вимір не доїхав').toBeGreaterThan(0);
	expect(shown.height, 'підказка нульового розміру — вимір не доїхав').toBeGreaterThan(0);

	// Канарка: без підтягування підказка вийшла б за нижній край. Якщо це
	// перестане бути правдою, перевірка нижче нічого не доводить.
	expect(
		cursorY + CURSOR_OFFSET + shown.height,
		'вікно замале для перевірки: підказка вміщається й без підтягування'
	).toBeGreaterThan(VIEWPORT.height);

	expect(shown.x, 'підказка вилізла за лівий край').toBeGreaterThanOrEqual(0);
	expect(shown.y, 'підказка вилізла за верхній край').toBeGreaterThanOrEqual(0);
	expect(shown.x + shown.width, 'підказка вилізла за правий край').toBeLessThanOrEqual(
		VIEWPORT.width
	);
	expect(shown.y + shown.height, 'підказка вилізла за нижній край').toBeLessThanOrEqual(
		VIEWPORT.height
	);
});
