// @vitest-environment node
// Перевірка читає джерела — DOM їй не потрібен.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BETA_CHECKS, BETA_TABS, BETA_UNCOVERED_ROUTES } from '#lib/beta/betaChecklist.data.ts';
import { COVERAGE_ORDER, type BetaCheck } from '#lib/beta/betaChecklist.types.ts';
import { sortChecks } from '#lib/beta/betaChecklist.ts';
import { languages } from '#lib/config/constants.ts';

/**
 * Джерела САМОЇ сторінки й рядка пункта — окремо від решти проєкту.
 *
 * Правила § 8 говорять про те, що є на ЦІЙ сторінці: `beta-lang-btn`,
 * знайдений у чужому компоненті, нічого не довів би.
 */
const PAGE_SOURCE = readFileSync('src/routes/beta-test-checklists/+page.svelte', 'utf8');
const ROW_SOURCE = readFileSync('src/lib/components/beta/BetaCheckItem.svelte', 'utf8');

/**
 * Інваріанти чеклиста бета-тестування (BETA-CHECKLIST-v8 § 5).
 *
 * **Навіщо вони, якщо чеклист щойно написаний.** Найдорожча пастка чеклистів —
 * не помилка в пункті, а ВІДСТАВАННЯ: код змінився, пункт лишився, і людина
 * ставить «перевірено» на тому, чого вже немає. Попередній чеклист цього
 * проєкту лежав Markdown-файлом сім місяців і встиг набути обох симптомів —
 * посилання на маршрут `/game/vs-computer`, якого не існує, і 44 галочки без
 * жодної позначки версії. Правило в документі помічає таке тоді, коли документ
 * хтось перечитає; інваріант — на кожному прогоні.
 *
 * Половину роботи тут робить ТИП (`betaChecklist.types.ts`): пункт без
 * англійського тексту або `covered` без назви тесту не збереться взагалі. Нижче
 * — те, чого тип не бачить.
 */

const ROUTES_DIR = 'src/routes';

/** Маршрути з дерева файлів — джерело, яке не можна забути поповнити. */
function realRoutes(dir = ROUTES_DIR, prefix = ''): string[] {
	const out: string[] = [];
	for (const entry of readdirSync(dir)) {
		const full = join(dir, entry);
		if (statSync(full).isDirectory()) {
			out.push(...realRoutes(full, `${prefix}/${entry}`));
		} else if (entry === '+page.svelte') {
			out.push(prefix === '' ? '/' : prefix);
		}
	}
	return out;
}

/**
 * Локатори так, як їх збирає браузер, а не як вони лежать у рядках.
 *
 * У SvelteKit локатор буває складений із двох файлів: `dataTestId="faq-modal"`
 * в одному, `data-testid="{dataTestId}-title"` — в іншому; рядка
 * `faq-modal-title` немає ніде. Без розкриття шаблонів перевірка бракувала б
 * правильні назви, і єдиним способом її «полагодити» було б послаблення, тобто
 * знищення (§ 5.3).
 */
function collectLocators(): { literals: Set<string>; patterns: RegExp[] } {
	const literals = new Set<string>();
	const patterns: RegExp[] = [];
	/** Значення, які приходять у проп `dataTestId` / `testId`. */
	const propValues = new Set<string>();

	const files: string[] = [];
	const walk = (dir: string) => {
		for (const entry of readdirSync(dir)) {
			const full = join(dir, entry);
			if (statSync(full).isDirectory()) {
				if (['node_modules', '.svelte-kit', 'build'].includes(entry)) continue;
				walk(full);
			} else if (/\.(svelte|ts)$/.test(entry)) files.push(full);
		}
	};
	walk('src');

	for (const file of files) {
		const text = readFileSync(file, 'utf8')
			.replace(/<style[\s\S]*?<\/style>/g, '')
			.replace(/<!--[\s\S]*?-->/g, '');

		// значення пропа: dataTestId="x" | dataTestId={'x'} | dataTestId: 'x'
		for (const m of text.matchAll(
			/\b(?:dataTestId|testId)\s*[:=]\s*(?:\{?\s*["'`]([^"'`]+)["'`]\s*\}?)/g
		)) {
			propValues.add(m[1]);
		}

		for (const m of text.matchAll(
			/data-testid=(?:"([^"]*)"|\{`([^`]*)`\}|\{"([^"]*)"\}|\{'([^']*)'\})/g
		)) {
			const raw = m[1] ?? m[2] ?? m[3] ?? m[4];
			if (!/[{}]/.test(raw)) {
				literals.add(raw);
				continue;
			}
			/*
			 * Шаблон, що ПОЧИНАЄТЬСЯ з пропа, розкривається значеннями цього пропа —
			 * і тільки ними. Спокуса дописати сюди ще й `^.+-btn$` «про запас»
			 * коштувала одного червоного прогону: такий шаблон підходить до будь-чого,
			 * що кінчається на `-btn`, тобто перевірка починає приймати вигадані
			 * назви. Канарка нижче спіймала це одразу — § 5.3 попереджає про рівно
			 * цей крок, і попередження виявилося буквальним.
			 */
			const leading = raw.match(/^\$?\{\s*(?:dataTestId|testId)\s*\}(.*)$/);
			if (leading) {
				for (const value of propValues) literals.add(value + leading[1]);
				continue;
			}
			patterns.push(
				new RegExp('^' + raw.split(/\$?\{[^}]*\}/).map(escapeRe).join('.+') + '$')
			);
		}
	}
	/*
	 * Другий прохід: значення пропа могло зустрітися у файлі, який обходили
	 * ПІСЛЯ компонента з шаблоном. Тут же покривається `data-testid={dataTestId}`
	 * без суфікса — так підписаний `ToggleButton`, і саме на ньому стоїть
	 * `speech-toggle`, який чеклист називає.
	 */
	for (const file of files) {
		const text = readFileSync(file, 'utf8');
		for (const m of text.matchAll(
			/data-testid=(?:\{`\$?\{\s*(?:dataTestId|testId)\s*\}([^`]*)`\}|\{\s*(?:dataTestId|testId)\s*\})/g
		)) {
			const suffix = m[1] ?? '';
			for (const value of propValues) literals.add(value + suffix);
		}
	}
	return { literals, patterns };
}

/**
 * Один обхід дерева на весь файл.
 *
 * Перша редакція кликала `collectLocators()` у трьох перевірках окремо, тобто
 * читала все `src` тричі. Під паралельним прогоном 21 файлу це перевалило за
 * типові 5 c, і перевірка почала падати з таймауту — плаваючий гейт, на який
 * швидко перестають дивитися (CODE-QUALITY-v8 § 6.4.2). Дані за прогін не
 * змінюються, тож обхід має бути один.
 */
const LOCATORS = collectLocators();
const resolvesLocator = (id: string) =>
	LOCATORS.literals.has(id) || LOCATORS.patterns.some((p) => p.test(id));

function escapeRe(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const CYRILLIC = /[Ѐ-ӿ]/;
/** Службові назви, яких у тексті для гравця бути не мусить (§ 2.1). */
const INTERNAL_NAMES =
	/VirtualPlayer|center-info|Test Mode|localStorage|RTDB|Firestore|\$state|\$derived|\.svelte|\.ts\b|data-testid/;
/** Оціночні слова: двоє людей поставлять різні позначки на тому самому екрані. */
const VAGUE = /\b(коректно|адекватно|нормально|правильно|належно|correctly|properly|adequately)\b/i;

const checks = BETA_CHECKS as readonly BetaCheck[];

describe('перевірка жива', () => {
	it('пункти й вкладки знайдено', () => {
		expect(checks.length, 'чеклист порожній — перевіряти нема що').toBeGreaterThan(20);
		expect(BETA_TABS.length).toBeGreaterThan(3);
	});

	it('маршрути читаються з дерева файлів', () => {
		const routes = realRoutes();
		expect(routes, 'не знайдено жодного маршруту — обхід зламався').toContain('/');
		expect(routes.length).toBeGreaterThan(10);
	});

	it('локатори збираються, і вигаданий не проходить', () => {
		expect(
			LOCATORS.literals.size,
			'жодного локатора — регулярка перестала збігатися'
		).toBeGreaterThan(100);
		// Канарка: без неї послаблена перевірка приймала б будь-що й виглядала
		// як доказ (AI-AGENT-PITFALLS-v8 § 1.1).
		expect(resolvesLocator('this-locator-does-not-exist-anywhere-btn')).toBe(false);
	});
});

describe('BETA-CHECKLIST-v8 § 5.1 — маршрути', () => {
	it('кожен маршрут заявлений рівно однією вкладкою', () => {
		const claimed = new Map<string, string[]>();
		for (const tab of BETA_TABS) {
			for (const route of tab.routes) {
				claimed.set(route, [...(claimed.get(route) ?? []), tab.id]);
			}
		}

		const twice = [...claimed.entries()]
			.filter(([, tabs]) => tabs.length > 1)
			.map(([route, tabs]) => `${route} ← ${tabs.join(', ')}`);
		expect(twice, 'маршрут заявлено двома вкладками — незрозуміло, де його перевіряють').toEqual(
			[]
		);

		const uncovered = realRoutes().filter(
			(route) => !claimed.has(route) && !BETA_UNCOVERED_ROUTES.includes(route)
		);
		expect(uncovered, 'сторінка є, а перевіряти її нічим').toEqual([]);
	});

	it('перелік винятків не містить неіснуючих маршрутів', () => {
		// Інакше виняток переживає сторінку, і наступна сторінка з таким шляхом
		// тихо лишиться без перевірок.
		const routes = new Set(realRoutes());
		const stale = BETA_UNCOVERED_ROUTES.filter((r) => !routes.has(r));
		expect(stale, 'виняток для маршруту, якого немає').toEqual([]);
	});

	it('заявлені маршрути справді існують', () => {
		const routes = new Set(realRoutes());
		const ghosts = BETA_TABS.flatMap((tab) =>
			tab.routes.filter((r) => !routes.has(r)).map((r) => `${tab.id} → ${r}`)
		);
		// Саме цей інваріант спіймав би `/game/vs-computer` у старому чеклисті.
		expect(ghosts, 'вкладка заявляє маршрут, якого не існує').toEqual([]);
	});
});

describe('BETA-CHECKLIST-v8 § 5.2 — покриття', () => {
	it('covered називає файл тесту, і файл існує', () => {
		const missing = checks
			.filter((c) => c.coverage === 'covered')
			.filter((c) => !existsSync((c as { test: string }).test))
			.map((c) => `${c.id} → ${(c as { test: string }).test}`);
		expect(missing, 'названий тест не існує — твердження про покриття гниє швидше за чеклист').toEqual(
			[]
		);
	});

	it('manual і testable не називають тесту', () => {
		// Тип це вже забороняє (`test?: never`), але дані можуть прийти з JSON,
		// і тоді типу немає. Перевірка лишається як межа рантайму.
		const wrong = checks
			.filter((c) => c.coverage !== 'covered')
			.filter((c) => 'test' in c && (c as { test?: string }).test)
			.map((c) => `${c.id} (${c.coverage})`);
		expect(wrong, 'непокритий пункт називає тест — одне з двох неправда').toEqual([]);
	});

	it('є пункти всіх трьох рівнів', () => {
		for (const level of COVERAGE_ORDER) {
			expect(
				checks.some((c) => c.coverage === level),
				`рівня ${level} немає жодного — чеклист виродився в один із трьох станів`
			).toBe(true);
		}
	});
});

describe('BETA-CHECKLIST-v8 § 5.3 — «натисніть» вимагає локатора', () => {
	it('пункт, що просить натиснути, називає локатор', () => {
		const naked = checks
			.filter((c) => /натисн/i.test(c.text.uk) || /\bpress\b|\bclick\b/i.test(c.text.en))
			.filter((c) => !c.testid)
			.map((c) => c.id);
		expect(naked, 'неперевірний за побудовою: просить натиснути те, чого не назвати').toEqual([]);
	});

	it('кожен названий локатор існує в розмітці', () => {
		const ghosts = checks
			.filter((c) => c.testid)
			.filter((c) => !resolvesLocator(c.testid as string))
			.map((c) => `${c.id} → ${c.testid}`);
		expect(ghosts, 'локатор із чеклиста не знайдено в жодному компоненті').toEqual([]);
	});
});

describe('BETA-CHECKLIST-v8 § 5.4 — форма пункта', () => {
	const tabIds = new Set(BETA_TABS.map((t) => t.id));

	it('id унікальні', () => {
		const seen = new Set<string>();
		const dupes = checks.filter((c) => (seen.has(c.id) ? true : (seen.add(c.id), false)));
		expect(dupes.map((c) => c.id), 'два пункти з одним id — прогрес людини перезапишеться').toEqual(
			[]
		);
	});

	it('id має форму {вкладка}_{номер}, і вкладка існує', () => {
		const bad = checks
			.filter((c) => {
				const m = c.id.match(/^([a-z]+)_(\d+)$/);
				return !m || !tabIds.has(m[1]);
			})
			.map((c) => c.id);
		expect(bad, 'id не розбирається на вкладку й номер').toEqual([]);
	});

	it('тексти й категорії непорожні двома мовами', () => {
		const bad: string[] = [];
		for (const c of checks) {
			for (const [field, value] of [
				['text.uk', c.text.uk],
				['text.en', c.text.en],
				['category.uk', c.category.uk],
				['category.en', c.category.en]
			] as const) {
				if (value.trim().length < 3) bad.push(`${c.id} → ${field}`);
			}
		}
		expect(bad, 'порожнє поле').toEqual([]);
	});

	it('в англійському тексті немає кирилиці, в українському вона є', () => {
		// Забутий переклад тип не бачить: скопійований український рядок — теж
		// рядок, і `Localized` його приймає.
		const notTranslated = checks
			.filter((c) => CYRILLIC.test(c.text.en) || CYRILLIC.test(c.category.en))
			.map((c) => c.id);
		expect(notTranslated, 'англійський текст містить кирилицю — переклад забули').toEqual([]);

		const notUkrainian = checks
			.filter((c) => !CYRILLIC.test(c.text.uk))
			.map((c) => c.id);
		expect(notUkrainian, 'український текст без кирилиці — переклали не туди').toEqual([]);
	});

	it('у кожної вкладки є пункт manual', () => {
		const barren = BETA_TABS.filter(
			(tab) => !checks.some((c) => c.id.startsWith(`${tab.id}_`) && c.coverage === 'manual')
		).map((t) => t.id);
		// Вкладка, де все покрито машиною, марнує час людини.
		expect(barren, 'вкладка без жодного пункта для людини').toEqual([]);
	});

	/**
	 * § 3.4 `BETA-LEVEL-BALANCE` — сильніша умова, ніж «хоч один manual».
	 *
	 * Контрольна група корисна доти, доки лишається групою, а не списком: кожен
	 * `covered` витрачає час живої людини там, де автотест уже дивиться. У
	 * сусідньому проєкті набору перекіс дійшов до 26 `covered` проти 15 `manual`,
	 * тобто половина чеклиста була контрольною групою.
	 */
	it('у вкладці covered не переважає manual (§ 3.4)', () => {
		const skewed = BETA_TABS.map((tab) => {
			const own = checks.filter((c) => c.id.startsWith(`${tab.id}_`));
			const n = (level: string) => own.filter((c) => c.coverage === level).length;
			return { id: tab.id, manual: n('manual'), covered: n('covered') };
		}).filter((row) => row.covered > row.manual);

		expect(
			skewed.map((r) => `${r.id}: covered ${r.covered} > manual ${r.manual}`),
			'контрольна група більша за роботу — час людини йде туди, де тест уже дивиться'
		).toEqual([]);
	});

	it('у кожної вкладки є пункт-межа', () => {
		const barren = BETA_TABS.filter(
			(tab) => !checks.some((c) => c.id.startsWith(`${tab.id}_`) && c.negative)
		).map((t) => t.id);
		// Ліміт, що перестав діяти, виглядає точно так само, як ліміт, що діє.
		expect(barren, 'вкладка без перевірки «не мусить»').toEqual([]);
	});

	it('пункт-межа справді формулює заборону', () => {
		const soft = checks
			.filter((c) => c.negative)
			.filter((c) => !/НЕ мусить|НЕ мусить|must NOT/.test(`${c.text.uk} ${c.text.en}`))
			.map((c) => c.id);
		expect(soft, 'позначено як межу, але заборони в тексті немає').toEqual([]);
	});

	it('текст не починається з номера', () => {
		// Вписаний номер розійдеться з позицією на першій же вставці.
		const numbered = checks
			.filter((c) => /^\s*\d+[.)]/.test(c.text.uk) || /^\s*\d+[.)]/.test(c.text.en))
			.map((c) => c.id);
		expect(numbered, 'номер вписано в текст — його малює сторінка з позиції').toEqual([]);
	});

	it('у тексті немає службових назв', () => {
		const leaked = checks
			.filter((c) => INTERNAL_NAMES.test(`${c.text.uk} ${c.text.en}`))
			.map((c) => `${c.id}: ${(`${c.text.uk} ${c.text.en}`.match(INTERNAL_NAMES) ?? [''])[0]}`);
		expect(leaked, 'людина, яка згодилася потикати сайт, цих назв не знає').toEqual([]);
	});

	it('у тексті немає оціночних слів', () => {
		const vague = checks
			.filter((c) => VAGUE.test(`${c.text.uk} ${c.text.en}`))
			.map((c) => `${c.id}: ${(`${c.text.uk} ${c.text.en}`.match(VAGUE) ?? [''])[0]}`);
		expect(vague, 'двоє людей поставлять різні позначки на тому самому екрані').toEqual([]);
	});

	it('кроки перевірки парні двома мовами, без кирилиці в англійській і з одним апострофом', () => {
		const stepBad: string[] = [];
		for (const c of checks) {
			if (!c.steps) continue;
			if (c.steps.uk.length === 0 || c.steps.uk.length !== c.steps.en.length) {
				stepBad.push(`${c.id}: порожні або непарні кроки`);
			}
			for (const s of c.steps.uk) {
				if (!s.trim() || /^\s*\d+[.)]/.test(s)) stepBad.push(`${c.id}.steps.uk`);
				if (s.includes("'")) stepBad.push(`${c.id}.steps.uk: прямий апостроф U+0027`);
			}
			for (const s of c.steps.en) {
				if (!s.trim() || /^\s*\d+[.)]/.test(s) || CYRILLIC.test(s)) {
					stepBad.push(`${c.id}.steps.en`);
				}
			}
		}
		expect(stepBad, stepBad.join('\n')).toEqual([]);
	});

	it('в українському тексті один вид апострофа', () => {
		// Два різні апострофи ламають пошук по чеклисту — а шукати доводиться
		// щоразу, коли зі звіту треба знайти пункт за словом.
		const straight = checks.filter((c) => c.text.uk.includes("'")).map((c) => c.id);
		expect(straight, "апостроф U+0027 замість ’ (U+2019)").toEqual([]);
	});
});

describe('BETA-CHECKLIST-v8 § 3 — порядок показу', () => {
	it('сортування дає manual → testable → covered', () => {
		const levels = sortChecks(checks).map((c) => c.coverage);
		const firstIndex = COVERAGE_ORDER.map((l) => levels.indexOf(l)).filter((i) => i >= 0);
		expect(
			[...firstIndex].sort((a, b) => a - b),
			'рівні перемішані — людина витрачається не там, де машини немає'
		).toEqual(firstIndex);
	});

	it('усередині рівня зберігається порядок оголошення', () => {
		// Порядок тематичний: перемішавши його, розділи розсипаються.
		for (const level of COVERAGE_ORDER) {
			const declared = checks.filter((c) => c.coverage === level).map((c) => c.id);
			const sorted = sortChecks(checks)
				.filter((c) => c.coverage === level)
				.map((c) => c.id);
			expect(sorted, `рівень ${level} переставлено`).toEqual(declared);
		}
	});

	it('сортування не втрачає й не додає пунктів', () => {
		expect(sortChecks(checks)).toHaveLength(checks.length);
	});

	/**
	 * § 5.6 `BETA-LOCATOR-PER-CHECK` + TESTID-AND-NAMING § 1.2.
	 *
	 * Обидва правила стояли в каноні, і не падало жодне: за форму `id`
	 * (`{вкладка}_{номер}`) і за форму локатора (без підкреслень) відповідали
	 * різні перевірки, а місце, де одне переходить у друге, не дивився ніхто.
	 */
	it('локатор пункта виходить із id чистим, без підкреслень (§ 5.6)', () => {
		const inRow = [...ROW_SOURCE.matchAll(/data-testid="(beta-[^"]*)"/g)].map((m) => m[1]);
		expect(inRow.length, 'перевірка мертва: локаторів у рядку не знайдено').toBeGreaterThan(0);

		expect(
			inRow.filter((id) => /\{\s*check\.id\s*\}/.test(id)),
			'локатор бере check.id без переведення в kebab-case'
		).toEqual([]);
		expect(
			inRow.filter((id) => id.includes('_')),
			'підкреслення в локаторі'
		).toEqual([]);

		// Порядок сегментів — канонічний: `beta-vote-{id}-{стан}-btn`. Доти стан
		// стояв ПЕРЕД пунктом (`beta-vote-ok-menu_1-btn`), тобто той самий
		// елемент звався інакше, ніж у решті дев'яти реалізацій.
		expect(
			inRow.filter((id) => id.startsWith('beta-vote-{tid}-')),
			'стан відповіді названий не за каноном'
		).toHaveLength(1);
	});

	/**
	 * § 8.3 `BETA-OWN-LANG-BTN`.
	 *
	 * Правило стоїть у каноні з 9.0 і не виконувалося тут саме тому, що не мало
	 * входу: пункти живуть двома мовами, інтерфейс застосунку має чотири, і
	 * людина, чий застосунок відкрився нідерландською, бачила чеклист
	 * англійською без жодного способу перемкнути його на українську.
	 */
	it('мов інтерфейсу більше двох — на сторінці є власна кнопка мови (§ 8.3)', () => {
		if (languages.length <= 2) return;
		expect(PAGE_SOURCE, 'чеклист знає дві мови, застосунок — чотири').toContain(
			'data-testid="beta-lang-btn"'
		);
	});

	/**
	 * § 8.5.1 `BETA-VERSION-VISIBLE`, § 8.4 `BETA-SCREEN-LINKS`, § 6.2.1
	 * `BETA-REPORT-HINT-SPLIT`.
	 *
	 * Версія й вихід на сторінці були — без локаторів, тобто довести, що вони
	 * нікуди не поділися, було нічим. Перелік маршрутів вкладки лежав у даних
	 * невикористаним. А спільна підказка робила сценарій «підказка видима»
	 * зеленим саме тоді, коли копіювання НЕ спрацювало.
	 */
	it('на сторінці є версія, екрани, вихід і дві різні підказки звіту', () => {
		expect(PAGE_SOURCE).toContain('data-testid="beta-version-text"');
		expect(PAGE_SOURCE).toContain('data-testid="beta-home-link"');
		expect(PAGE_SOURCE, 'перелік екранів лишився лише для перевірок').toContain(
			'data-testid="beta-screen-'
		);
		expect(PAGE_SOURCE).toContain('data-testid="beta-report-hint"');
		expect(PAGE_SOURCE).toContain('data-testid="beta-report-failed-hint"');
	});

	/**
	 * § 4.0 `BETA-NOINDEX-OVER-DISALLOW` — перевірка ПРОТИЛЕЖНОГО.
	 *
	 * `Disallow` забороняє ЗАВАНТАЖЕННЯ, тож краулер не читає `noindex` ніколи,
	 * і адреса, на яку хтось послався ззовні, лягає в індекс голим URL. У цьому
	 * профілі це найгостріше: SSR немає, і `noindex` виставляє КЛІЄНТ після
	 * гідрації — його бачить лише той краулер, який сторінку завантажив і
	 * відмалював, а саме це `Disallow` у нього й відбирав.
	 */
	it('сторінка чеклиста НЕ закрита Disallow у robots.txt і підключена з hidden-routes.json (§ 4.0)', () => {
		const dataSrc = readFileSync('src/lib/beta/betaChecklist.data.ts', 'utf8');
		const hiddenJson = JSON.parse(readFileSync('src/lib/i18n/hidden-routes.json', 'utf8')) as Record<
			string,
			string
		>;
		expect(dataSrc).toContain('hidden-routes.json');
		for (const slug of Object.values(hiddenJson)) {
			expect(BETA_UNCOVERED_ROUTES).toContain(`/${slug}`);
		}
		const robots = readFileSync('static/robots.txt', 'utf8');
		const disallowed = [...robots.matchAll(/^Disallow:\s*(\S+)/gm)].map((m) => m[1]);

		expect(
			disallowed.filter((rule) => rule.includes('beta-test-checklists')),
			'Disallow забирає в краулера саме той запит, у відповіді на який лежить noindex'
		).toEqual([]);
	});
});
