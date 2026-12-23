/**
 * Інваріанти над `build/` — SEO-v8 § 6.1 і SECURITY-v8 § 16.
 *
 * Це єдиний гейт проєкту, який бачить дефекти, невидимі в `src/`:
 * prerender виконується з іншим origin і відносним `base`, а CSP у
 * static-профілі приходить не заголовком, а `<meta>` — тобто зовсім не так,
 * як у `vite dev` (SECURITY-v8 § 6.4). «Код виглядає правильним» тут не є
 * результатом перевірки (AI-AGENT-PITFALLS-v8 § 2).
 *
 * Запускати після `npm run build`: `npm run check:build`.
 *
 * Зворотний експеримент, яким перевірено кожне правило (§ 1.1 тих самих
 * пасток), описаний біля самого правила.
 */
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { checkGeo } from "./check-geo.mjs";

// Каталог аргументом — щоб перевірку можна було прогнати зворотним
// експериментом над навмисно зіпсованою копією `build/`, не ламаючи справжню.
const BUILD = process.argv[2] ?? "build";
const SITE_ORIGIN = "https://alik532ua.github.io";

/*
 * Тут був виняток `NOT_APP_PAGES = new Set(["404.html"])`, і саме він зробив
 * дефект невидимим.
 *
 * Обґрунтування виняткові було правдиве для того стану: `404.html` лежав у
 * `static/`, копіювався як є й справді не був сторінкою застосунку. Але виняток
 * пережив своє обґрунтування — доки він стояв, ЖОДНА перевірка не питала, чи
 * запускає цей файл застосунок узагалі, а це рівно та властивість, якої йому
 * бракувало: шим губив адресу, і всі глибокі посилання відкривали головну.
 *
 * Тепер `404.html` пише адаптер (`fallback` у `svelte.config.js`), тобто це
 * повноцінна оболонка SPA — і вона проходить ті самі перевірки, що й головна.
 */

const norm = (p) => p.split("\\").join("/");

function htmlFiles(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) htmlFiles(full, out);
    else if (entry.endsWith(".html")) out.push(norm(full));
  }
  return out;
}

const problems = [];
const fail = (file, message) => problems.push(`${file}: ${message}`);

if (!existsSync(BUILD)) {
  console.error(`Каталогу ${BUILD}/ немає — спершу \`npm run build\`.`);
  process.exit(1);
}

const pages = htmlFiles(BUILD);

// Канарка: без неї змінений вихідний каталог дав би нуль знахідок і зелений
// гейт — тобто перевірку, якої немає (AI-AGENT-PITFALLS-v8 § 1).
if (pages.length === 0) {
  console.error(`У ${BUILD}/ не знайдено жодного .html — перевіряти нема що.`);
  process.exit(1);
}

let checked = 0;

for (const file of pages) {
  const html = readFileSync(file, "utf8");
  const name = file.slice(BUILD.length + 1);
  checked += 1;

  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/)?.[1] ?? "";

  /*
   * SEO-v8 § 1.1 у формі, придатній для ЦЬОГО проєкту.
   *
   * `+layout.ts` вимикає SSR навмисно (застосунок односторінковий), тож
   * вимога «200 символів тексту в <body>» тут завжди хибна. Значуща
   * властивість інша: сторінка мусить принаймні ЗАПУСКАТИ застосунок.
   *
   * Саме це й зловила перевірка при написанні: `about.html` не мав ні
   * тексту, ні бутстрапа — `csr = dev` вимикав клієнт у продакшні, а
   * `ssr = false` вимикав сервер. Сторінка була в шапці посиланням і
   * віддавала порожній документ.
   */
  const hasBootstrap = /__sveltekit_/.test(body);
  const textLength = body
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<[^>]+>/g, "")
    .trim().length;
  if (!hasBootstrap && textLength < 200) {
    fail(
      name,
      `сторінка нічого не показує: ні вмісту (${textLength} символів), ні бутстрапа`,
    );
  }

  // SEO-v8 § 1.2 — під час prerender `page.url.origin` дорівнює цьому рядку.
  if (html.includes("sveltekit-prerender"))
    fail(name, "у HTML лишився sveltekit-prerender");

  // SEO-v8 § 1.3 — відносний `base` в абсолютній адресі дає `https://site./…`.
  if (/https?:\/\/[^"'\s]*\.\//.test(html))
    fail(name, 'абсолютний URL з "./" усередині');

  // SEO-v8 § 2.1
  const canonicals = html.match(/<link[^>]+rel="canonical"/g) ?? [];
  if (canonicals.length !== 1)
    fail(name, `canonical знайдено ${canonicals.length} разів`);
  else if (!html.includes(`rel="canonical" href="${SITE_ORIGIN}`))
    fail(name, "canonical не абсолютна або веде на чужий origin");

  // SEO-v8 § 4.1
  if (!/<title>[^<]{5,}<\/title>/.test(html))
    fail(name, "title відсутній або надто короткий");

  /*
   * SEO-v9 § 4.4 (`SEO-HEAD-SINGLE-OWNER`, HIGH) — у кожного мета-тега один
   * власник.
   *
   * `<svelte:head>` ДОПИСУЄ до `<head>`, а не заміщує в ньому. В
   * `adoptananimal` це коштувало двохсот сторінок із логотипом замість
   * фотографії: макет ставив `og:image`, сторінка ставила свій, у документі
   * опинялися два теги — і який візьме краулер, не вирішує ніхто.
   *
   * Перевіряються всі теги, які мусять бути одинарними, а не лише `canonical`
   * вище. Другий шар — над джерелами (`src/ui-conventions.spec.ts`): SSR тут
   * вимкнений, тож у `build/` немає нічого зі `<svelte:head>`, і дубль,
   * зроблений сторінкою поверх `app.html`, видно ЛИШЕ там.
   *
   * Зворотний експеримент: подвоїти `<meta name="robots">` у копії `build/` —
   * падає саме цей рядок із назвою тега й кількістю.
   */
  const SINGLE_OWNER = [
    "robots",
    "description",
    "og:title",
    "og:description",
    "og:image",
    "og:url",
    "twitter:card",
    "twitter:title",
    "twitter:description",
    "twitter:image",
  ];
  for (const tag of SINGLE_OWNER) {
    const count = (
      html.match(
        new RegExp(`<meta[^>]+(?:name|property)="${tag.replace(":", "\\:")}"`, "g"),
      ) ?? []
    ).length;
    if (count > 1) {
      fail(name, `<meta … "${tag}"> знайдено ${count} разів — два власники одного тега`);
    }
  }

  /*
   * SECURITY-v8 § 6.1, § 6.3, § 16.
   *
   * Політика в static-профілі приходить тегом `<meta>`, і перевіряти її
   * можна лише тут: у `dev` вона приходить заголовком із nonce, тобто
   * геть іншим механізмом, і «в dev працює» не доводить нічого.
   */
  const csp = html.match(
    /http-equiv="content-security-policy"\s+content="([^"]*)"/i,
  )?.[1];
  if (!csp) {
    fail(name, "немає CSP у зібраному HTML");
    continue;
  }

  const scriptSrc = csp.match(/script-src([^;]*)/)?.[1] ?? "";
  if (scriptSrc.includes("'unsafe-inline'"))
    fail(name, "script-src має 'unsafe-inline'");
  if (/http:\/\/(?:localhost|127\.0\.0\.1)|ws:\/\/(?:localhost|127\.0\.0\.1)/.test(csp))
    fail(name, "прод-CSP містить dev-дозволи localhost/127.0.0.1");

  /*
   * Кожен інлайн-скрипт документа покритий хешем ІЗ ЦЬОГО Ж документа.
   *
   * Зворотний експеримент: прибрати `appHtmlHashes` зі `svelte.config.js` —
   * скрипт теми лишається в HTML, його хеша в політиці немає, перевірка
   * червоніє. Доти на це не вказувало ніщо: заблокований інлайн-скрипт не
   * ламає розкладку й не валить збірку, він лише не виконується
   * (AI-AGENT-PITFALLS-v8 § 2.1).
   */
  const inlineScripts = [
    ...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g),
  ];
  for (const [, source] of inlineScripts) {
    // CRLF → LF, як робить парсер HTML перед тим, як браузер порахує хеш.
    // Без цього рядка перевірка повторює ту саму помилку, що й конфіг, і
    // вони сходяться на неправильному хеші — тобто гейт підтверджує
    // зламану політику (див. коментар у `svelte.config.js`).
    const hash = `sha256-${createHash("sha256").update(source.replace(/\r\n/g, "\n")).digest("base64")}`;
    if (!scriptSrc.includes(hash)) {
      fail(name, `інлайн-скрипт не покритий політикою (потрібен '${hash}')`);
    }
  }
}

/*
 * Sitemap не має обіцяти індексувати те, чого немає або що закрито в robots.
 * Перевірка з'явилася після того, як `/about` жив у sitemap і віддавав
 * порожній документ (коміт 9d9dfa7e прибрав адресу, але не перевірку).
 */
const sitemapPath = join(BUILD, "sitemap.xml");
if (existsSync(sitemapPath)) {
  const sitemap = readFileSync(sitemapPath, "utf8");
  const robots = existsSync(join(BUILD, "robots.txt"))
    ? readFileSync(join(BUILD, "robots.txt"), "utf8")
    : "";
  const disallowed = [...robots.matchAll(/^Disallow:\s*(\S+)/gm)].map(
    (m) => m[1],
  );
  for (const [, loc] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const path = loc.replace(SITE_ORIGIN, "");
    if (disallowed.some((d) => path.startsWith(d))) {
      fail(
        "sitemap.xml",
        `${loc} закрита в robots.txt і водночас у карті сайту`,
      );
    }
  }
}

/*
 * Глибоке посилання на GitHub Pages: два файли, і кожен зі своїм статусом
 * (DEPLOY-ENVIRONMENTS-v9 § 3).
 *
 * Pages не має роутера: за невідомою адресою він віддає `404.html` і не
 * переходить нікуди, тож адреса доїжджає до клієнтського роутера цілою. Звідси
 * дві властивості, які нічим іншим не перевіряються:
 *
 *   * `404.html` мусить БУТИ й мусить бути оболонкою застосунку. Якщо його
 *     немає — Pages показує власну сторінку помилки, і жоден маршрут, крім
 *     кореня, не відкривається. Що це саме оболонка, а не будь-який HTML,
 *     доводить перевірка бутстрапа в циклі вище: файл тепер у нього входить.
 *   * `index.html` мусить бути ПЕРЕДРЕНДЕРЕНИЙ, а не позичений у фолбека.
 *     Інакше головна сторінка сайту віддається зі статусом 404 — сторінка при
 *     цьому працює, і побачити це можна лише в заголовках відповіді.
 *
 * Окремо — редирект: сáме він тут і був. `static/404.html` клав адресу в
 * `sessionStorage`, перекидав meta-refresh'ем на корінь, а повертав адресу
 * `history.replaceState` У ТОМУ Ж ФАЙЛІ — тобто на сторінці, яку refresh уже
 * зносив. Наслідок: будь-яке глибоке посилання відкривало головне меню, і
 * НІ ОДНА перевірка цього не бачила, бо `404.html` був винятком (див. початок
 * файлу). Заміряно на бойовому сайті 2026-09-14.
 *
 * Зворотний експеримент: повернути `fallback: "index.html"` — падає рядок про
 * відсутній `404.html`; додати meta-refresh у копію `build/404.html` — падає
 * рядок про редирект.
 */
{
  const shell = join(BUILD, "404.html");
  if (!existsSync(shell)) {
    fail(
      "404.html",
      "файлу немає: GitHub Pages віддасть власну сторінку помилки, і працюватиме лише корінь",
    );
  } else if (/http-equiv=["']?refresh/i.test(readFileSync(shell, "utf8"))) {
    fail(
      "404.html",
      "meta refresh: адреса, за якою прийшли, губиться — глибоке посилання відкриє головну",
    );
  }
  if (!existsSync(join(BUILD, "index.html"))) {
    fail(
      "index.html",
      "головної немає файлом — вона піде через фолбек і віддаватиметься зі статусом 404",
    );
  }
}

/*
 * Прихована сторінка чеклиста — і ЧОМУ ТУТ ПЕРЕВІРЯЄТЬСЯ ВІДСУТНІСТЬ РЯДКА
 * (BETA-CHECKLIST § 4.0 `BETA-NOINDEX-OVER-DISALLOW`, § 5.5).
 *
 * Доти цей блок вимагав, щоб `/MindStep/beta-test-checklists` була закрита
 * `Disallow`. Це було неправильно рівно навпаки, і в цьому профілі —
 * найгостріше.
 *
 * `Disallow` забороняє ЗАВАНТАЖЕННЯ. Краулер, який його виконав, сторінку не
 * читає — отже й `noindex` у ній не читає ніколи, а адреса, на яку хтось
 * послався ззовні, лягає в індекс голим URL: прибрати його нічим, бо прибирає
 * рівно той тег, до якого краулер не дійшов. Тут це ще гірше, ніж у звичайному
 * профілі: SSR вимкнений для всього застосунку (`+layout.ts`), `build/` містить
 * лише `index.html` і `404.html`, і `noindex` виставляє КЛІЄНТ після гідрації.
 * Тобто його бачить тільки той краулер, який сторінку завантажив і відмалював,
 * — а саме це `Disallow` у нього й відбирав.
 *
 * Обіцянка «сторінку не індексують» тепер тримається на рантаймовому `noindex`,
 * і його перевіряє e2e над живою сторінкою — там же перевіряється ПРОТИЛЕЖНЕ
 * (що на грі цього тега немає), бо випадковий `noindex` на грі вивів би її з
 * індексу тихо.
 *
 * Тут лишається сторож на ВІДСУТНІСТЬ рядка: повернути його «для надійності»
 * легко й непомітно, і тоді сторінка знову перестане бути прочитаною.
 */
const hiddenRoutesJson = JSON.parse(
  readFileSync("src/lib/i18n/hidden-routes.json", "utf8"),
);
const NOINDEX_ROUTES = Object.values(hiddenRoutesJson).map(
  (slug) => `/MindStep/${slug}`,
);
const robotsPath = join(BUILD, "robots.txt");
if (!existsSync(robotsPath)) {
  fail("robots.txt", "файлу немає");
} else {
  const robots = readFileSync(robotsPath, "utf8");
  const disallowed = [...robots.matchAll(/^Disallow:\s*(\S+)/gm)].map(
    (m) => m[1],
  );
  for (const route of NOINDEX_ROUTES) {
    if (disallowed.some((d) => d !== "/" && route.startsWith(d))) {
      fail(
        "robots.txt",
        `${route} закрита Disallow — краулер не завантажить сторінку, не прочитає її noindex, і зовнішнє посилання покладе голий URL в індекс`,
      );
    }
  }
}

/*
 * SDK бази — не в критичному шляху (CLOUD-DATABASE-v8 § 10.2).
 *
 * SDK вантажить лише `services/firebaseSdk.ts` динамічним імпортом. Перевірка
 * іде по `build/`, а не по коду, бо саме там видно результат: один статичний
 * `import` із `firebase/*` у будь-якому сервісі повертає ~200 КБ gzip у перший
 * кадр кожного, хто грає офлайн.
 *
 * ЧОМУ ЦЯ ПЕРЕВІРКА ДОВГО БУЛА ЗЕЛЕНОЮ ДАРМА. SDK статично тягнули дванадцять
 * сервісів, і до кореневого layout він доїжджав. Але SvelteKit до 3.5 пропускав
 * частину статичних залежностей у `modulepreload`: браузер їх вантажив, а
 * сторінка про них мовчала. Кіт виправили — і гейт показав те, що було завжди.
 */
{
  const entryPath = join(BUILD, "index.html");
  const entryHtml = existsSync(entryPath)
    ? readFileSync(entryPath, "utf8")
    : "";
  const preloaded = new Set(
    [
      ...entryHtml.matchAll(/immutable\/(?:chunks|entry|nodes)\/[\w.-]+\.js/g),
    ].map((m) => m[0]),
  );
  let sdkChunks = 0;
  for (const rel of preloaded) {
    const file = join(BUILD, "_app", rel);
    if (!existsSync(file)) continue;
    if (readFileSync(file, "utf8").includes("FirebaseError")) {
      fail("bundle", `SDK бази в критичному шляху: ${rel}`);
      sdkChunks++;
    }
  }
  // Канарка: якщо передзавантажених файлів не знайшлося взагалі, перевірка
  // нічого не доводить — вона просто не мала на що дивитися.
  if (preloaded.size === 0) {
    fail(
      "bundle",
      "у початковій сторінці немає жодного modulepreload — перевірку SDK нічим виконати",
    );
  } else if (sdkChunks === 0) {
    console.log(
      `check-build: SDK бази поза критичним шляхом (${preloaded.size} передзавантажених файлів)`,
    );
  }
}

/*
 * Блюр доїхав до збірки. Ручний `-webkit-backdrop-filter` поруч зі звичайним
 * змушує Lightning CSS (Vite 8) лишити ТІЛЬКИ префіксований, а Chrome і Firefox
 * його не читають: вікна стають прозорими, хоча на dev усе гаразд. Префікс для
 * старих Safari збирач додає сам, тож обох оголошень має бути порівну.
 */
{
  let plain = 0;
  let prefixed = 0;
  const stack = [join(BUILD, "_app")];
  while (stack.length > 0) {
    const dir = stack.pop();
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) stack.push(full);
      else if (entry.endsWith(".css")) {
        const css = readFileSync(full, "utf8");
        prefixed += (css.match(/-webkit-backdrop-filter:/g) ?? []).length;
        plain += (css.match(/(?<!-webkit-)backdrop-filter:/g) ?? []).length;
      }
    }
  }
  if (plain === 0) {
    fail("blur", "у збірці немає жодного backdrop-filter — перевіряти нічого");
  } else if (prefixed > plain) {
    fail(
      "blur",
      `${prefixed - plain} правил блюру лишилися тільки з -webkit-: прибрати ручний префікс у src`,
    );
  }
}

/*
 * Бюджет критичного шляху: КОД і ДАНІ окремими числами
 * (PERFORMANCE-v8 § 1.1 `PERF-BUDGET-CODE-VS-DATA`, § 10.1, `GATE-BUNDLE-BUDGET`).
 *
 * ЧОГО БРАКУВАЛО. Бюджету не було зовсім — ні тут, ні в `lighthouserc.cjs`.
 * § 1 пакета ставить стелю «initial JS ≤ 150 КБ gzip», але поки її ніхто не
 * міряє, вона нічим не відрізняється від відсутньої: важка бібліотека потрапляє
 * в головний бандл не рішенням, а поступово, і кожен окремий крок виглядає
 * дешевим.
 *
 * ЧОМУ ДВА ЧИСЛА, А НЕ ОДНЕ. § 1.1 — правило ревізії 8.12: одне сумарне число
 * рахує разом із кодом і ДАНІ, що їдуть у бандл модулем, і тоді поріг червоніє
 * від доданого контенту, а не від доданого коду. У цьому проєкті дані — це
 * словники i18n: чотири мови, і кожна важить як половина критичного шляху.
 * Сьогодні їх там немає (`svelte-i18n` реєструє їх лінивими імпортами), і
 * перевірка нижче це ДОВОДИТЬ, а не припускає: статичний `import` словника в
 * кореневий layout заштовхав би ~15 КБ gzip чистого тексту в перший кадр, і
 * жодна наявна перевірка цього не побачила б.
 *
 * ЧОМУ ПОРІГ ІЗ ЗАПАСОМ ~10 %, А НЕ 60 %. Бюджет із запасом у півтора раза не
 * ловить нічого, крім катастрофи, — а тоді він і не потрібен. Числа заміряні на
 * цій збірці; піднімати їх можна лише разом із причиною в тілі коміту.
 *
 * ЧОМУ JS І CSS ОКРЕМО. Одне число сховало б, ЩО саме виросло, а лікуються вони
 * протилежно: JS — розділенням чанків, CSS — прибиранням дубльованих правил.
 *
 * Зворотний експеримент (AI-AGENT-PITFALLS-v8 § 1.1) описаний біля кожної з
 * трьох канарок нижче.
 */
{
  const entryPath = join(BUILD, "index.html");
  const entryHtml = existsSync(entryPath)
    ? readFileSync(entryPath, "utf8")
    : "";

  /*
   * Критичний шлях — рівно те, на що посилається початковий HTML: `<script>`,
   * `modulepreload` і `<link rel="stylesheet">`. Адреси беруться від `/_app/`,
   * а не від `base`: у `dev` він порожній, у збірці `/MindStep`, і зашитий
   * префікс дав би нуль знахідок саме тоді, коли префікс змінять.
   */
  const critical = [
    ...new Set(
      [...entryHtml.matchAll(/(?:href|src)="([^"]+)"/g)]
        .map((m) => m[1])
        .filter((p) => p.includes("/_app/"))
        .map((p) => p.slice(p.indexOf("/_app/") + 1)),
    ),
  ]
    .map((rel) => join(BUILD, rel))
    .filter((file) => existsSync(file));

  const js = critical.filter((f) => f.endsWith(".js"));
  const css = critical.filter((f) => f.endsWith(".css"));

  const gzipKb = (files) =>
    files.reduce((sum, f) => sum + gzipSync(readFileSync(f)).length, 0) / 1024;

  /*
   * Маркер реєстру — рядок, що зустрічається ЛИШЕ в ньому. § 10.1 називає й
   * причину: без перевірки на існування зникнення маркера з бандла читалося б
   * як «даних не стало», тобто винесення словників у окремий чанк тихо
   * звільнило б увесь бюджет. Тут зникнення маркера — це помилка гейта.
   */
  const DATA_MARKERS = [
    {
      marker: "Чому фігура одна? Де фігура комп'ютера?",
      what: "словник uk (src/lib/i18n/uk/faq.ts)",
    },
    {
      marker: "Why is there only one piece? Where is the computer's piece?",
      what: "словник en (src/lib/i18n/en/faq.ts)",
    },
  ];

  const bundleJs = [];
  {
    const stack = [join(BUILD, "_app")];
    while (stack.length > 0) {
      const dir = stack.pop();
      if (!existsSync(dir)) continue;
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) stack.push(full);
        else if (entry.endsWith(".js")) bundleJs.push(full);
      }
    }
  }

  const dataChunks = new Set();
  for (const { marker, what } of DATA_MARKERS) {
    const carriers = bundleJs.filter((f) =>
      readFileSync(f, "utf8").includes(marker),
    );
    // Перша канарка: маркер зник із бандла — перевірка мертва, а не «даних
    // немає». Зворотний експеримент: змінити рядок у словнику, не змінивши
    // маркер, — гейт падає з цим повідомленням, а не мовчить.
    if (carriers.length === 0) {
      fail(
        "bundle",
        `маркер реєстру не знайдений у бандлі («${what}») — перевірка бюджету даних мертва`,
      );
      continue;
    }
    for (const carrier of carriers) {
      if (critical.includes(carrier)) dataChunks.add(carrier);
    }
  }

  const dataKb = gzipKb([...dataChunks]);
  const jsKb = gzipKb(js);
  const cssKb = gzipKb(css);
  const codeKb = jsKb - dataKb;

  /*
   * Стелі. `CODE` — на код критичного шляху без даних; `DATA` просторіша
   * навмисно (§ 1.1: подвоєння контенту має бути ВИДНО, а не заблоковано), але
   * сьогодні дані на критичний шлях не потрапляють зовсім, тож будь-яке
   * ненульове число тут — новина.
   */
  /*
   * CSS підняте з 23 до 30 — і це не послаблення, а наслідок того, що гейт
   * нарешті міряє СПРАВЖНЮ головну сторінку.
   *
   * Доти адаптер писав фолбек у той самий `index.html`, у який передрендер
   * клав корінь, — і фолбек ПЕРЕЗАПИСУВАВ його. Тобто `build/index.html` був
   * голою оболонкою: 10 стилів, 20.6 КБ gzip, і жодного стилю самої головної,
   * бо їх підтягував клієнтський завантажувач уже після старту JS. Гейт міряв
   * не сторінку, а каркас, і число 23 було калібруванням по ньому.
   *
   * Відколи фолбек — це `404.html` (див. `svelte.config.js`), передрендерений
   * корінь доживає до `build/`, і в ньому 18 стилів: 27.4 КБ gzip. Байти ті
   * самі, що людина качала й раніше, — змінилося лише те, чи їх видно гейту.
   * Заміряно 2026-09-14 на цій збірці, запас ~10 % як і в решти порогів.
   *
   * `CODE_BUDGET_KB` НЕ піднімається: 112.8 КБ проти 107.1 у каркасі, поріг
   * 118 витримує, і запас від того став ~5 % замість ~10 %. Це тісніше, ніж
   * задумано, і піднімати його треба не зараз, а тоді, коли він справді
   * почервоніє — із причиною, а не наперед.
   */
  /*
   * 2026-09-21: почервонів, і причина знайдена ВИМІРОМ, а не здогадом.
   *
   * Прогін на гілці Dependabot (11 оновлень) дав 120.9 КБ проти 118. Здогад
   * «це firebase» був неправильний: гейт сам друкує, що SDK бази поза
   * критичним шляхом. Тому зроблено розділовий експеримент — у тому самому
   * дереві відкочено РІВНО ОДНУ залежність:
   *
   *   усі 11 оновлень            120.9 КБ
   *   те саме, svelte → 5.20.2   113.1 КБ
   *   main (svelte 5.20.2)       112.7 КБ
   *
   * Тобто 7.8 з 8.2 КБ — це рантайм Svelte, що виріс за 37 мінорних версій
   * (5.20.2 → 5.57.0). Решта десяти оновлень разом важать 0.4 КБ. Ні наш код,
   * ні нова бібліотека на критичному шляху тут ні до чого — піднімати поріг
   * правильно, ховати нічого.
   *
   * ЧОМУ 128, А НЕ 133. Конвенція цього файлу — запас ~10 %, що дало б 133.
   * Але минулий раз показав зворотне: поріг, заданий із широким запасом, довго
   * не ловить нічого, а коли нарешті ловить — уже незрозуміло, що саме виросло.
   * 128 лишає ~6 % — досить для звичайного дрейфу версій і замало, щоб
   * пропустити нову залежність на критичному шляху. Якщо наступне оновлення
   * знову його зрушить, це буде інформація, а не шум.
   *
   * 2026-12-22: 396 КБ проти 128 — і це не погіршення, а перше правдиве число.
   * SvelteKit 3.5 почав показувати в `modulepreload` чанки, які й раніше
   * вантажилися, тільки мовчки. Стеля НЕ піднята, вага прибрана:
   *
   *   SDK Firebase — динамічно (`firebaseSdk.ts`)               396 → 192
   *   ігрові режими з онлайном — лише в `game/+layout.svelte`,
   *   схеми на `zod/mini`, меню розробника — лінивим імпортом   192 → 127.5
   */
  const CODE_BUDGET_KB = 128;
  const CSS_BUDGET_KB = 30;
  const DATA_BUDGET_KB = 8;

  // Друга канарка: нуль файлів критичного шляху означає, що розбір HTML не
  // спрацював, а не що бандл невагомий.
  if (js.length === 0 || css.length === 0) {
    fail(
      "bundle",
      `критичний шлях розібрано неповністю: ${js.length} .js і ${css.length} .css — бюджет нічим міряти`,
    );
  } else {
    console.log(
      `check-build: критичний шлях — код ${codeKb.toFixed(1)} КБ gzip ` +
        `(бюджет ${CODE_BUDGET_KB}) · CSS ${cssKb.toFixed(1)} КБ (бюджет ${CSS_BUDGET_KB}) · ` +
        `дані ${dataKb.toFixed(1)} КБ (стеля ${DATA_BUDGET_KB}), файлів ${js.length} + ${css.length}`,
    );
    if (codeKb > CODE_BUDGET_KB) {
      fail(
        "bundle",
        `код критичного шляху ${codeKb.toFixed(1)} КБ gzip проти бюджету ${CODE_BUDGET_KB}`,
      );
    }
    if (cssKb > CSS_BUDGET_KB) {
      fail(
        "bundle",
        `CSS критичного шляху ${cssKb.toFixed(1)} КБ gzip проти бюджету ${CSS_BUDGET_KB}`,
      );
    }
    if (dataKb > DATA_BUDGET_KB) {
      fail(
        "bundle",
        `словники i18n доїхали в перший кадр: ${dataKb.toFixed(1)} КБ gzip у ` +
          `${dataChunks.size} чанках. Це контент, а не код — його місце в лінивому імпорті`,
      );
    }
  }

  /*
   * Третя канарка, і вона ж — умова застосовності § 1.1. Реєстрів-файлів
   * (`*.data.json`, `*.index.json`) у проєкті немає, тому дані рахуються за
   * маркерами словників. Щойно такий файл з'явиться, поділ доведеться робити за
   * ним — і гейт про це скаже, а не порахує контент як код.
   */
  {
    const registries = [];
    const stack = ["src"];
    while (stack.length > 0) {
      const dir = stack.pop();
      if (!existsSync(dir)) continue;
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) stack.push(full);
        else if (/\.(data|index)\.json$/.test(entry)) registries.push(norm(full));
      }
    }
    if (registries.length > 0) {
      fail(
        "bundle",
        `у проєкті з'явилися реєстри даних (${registries.join(", ")}) — ` +
          "поділ бюджету код/дані має рахувати їх окремим числом (PERFORMANCE-v8 § 10.1)",
      );
    }
  }
}

// Друга канарка, окрема від першої: `.html` у `build/` може бути багато, а
// перевіреними — нуль, якщо всі потраплять у виняток. Тоді гейт зелений і не
// доводить нічого (AI-AGENT-PITFALLS-v8 § 1).
if (checked === 0) {
  console.error(
    `Жодної сторінки застосунку в ${BUILD}/ — усі ${pages.length} потрапили у винятки.`,
  );
  process.exit(1);
}

/*
 * Секрети в бандлі (SECURITY-v8 § 16, [static]).
 *
 * ## Чому це окрема перевірка, а не «ми ж не кладемо секретів»
 *
 * У static-профілі КОЖЕН рядок клієнтського коду публічний, і межі між
 * «конфіг» та «секрет» у Vite немає: усе, що починається на `VITE_`,
 * підставляється в бандл дослівно. Різницю робить лише людина, яка називає
 * змінну, — а помиляється вона рівно раз, і мовчки: збірка проходить, сайт
 * працює, ключ лежить у `_app/immutable/*.js` відкритим текстом.
 *
 * Тут це не гіпотеза, а форма ризику: проєкт уже передає в збірку сім
 * `VITE_FIREBASE_*` із секретів GitHub. Шість із них публічні за призначенням
 * (SECURITY-v8 § 8.2 називає цей випадок прямо: `apiKey` Firebase — ідентифікатор
 * проєкту, а не пароль; захист дають правила доступу до бази). Сьомий такий
 * самий. Але наступна змінна поруч може бути іншою — і сусідство з ними робить
 * її появу непомітною.
 *
 * ## Що саме шукається
 *
 * Імена, які позначають приватний матеріал за самою назвою, і PEM-заголовок
 * приватного ключа. Не «щось схоже на ключ»: евристика за ентропією дала б
 * хибні спрацювання на кожному хеші Vite, а шумну перевірку вимикають
 * (CODE-QUALITY-v8 § 6.4.1).
 *
 * Перевіряються `.js`, `.json` і `.html` у `build/` — тобто саме те, що
 * віддається браузеру.
 *
 * Зворотний експеримент (AI-AGENT-PITFALLS-v8 § 1.1): дописати в будь-який
 * файл `build/` рядок `const SERVICE_ACCOUNT = "x"` — гейт називає файл.
 */
{
  const SECRET_PATTERNS = [
    /API_SECRET/,
    /PRIVATE_KEY/,
    /SERVICE_ACCOUNT/,
    /CLIENT_SECRET/,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  ];
  const SCANNED = /\.(js|json|html)$/;

  function bundleFiles(dir, out = []) {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) bundleFiles(full, out);
      else if (SCANNED.test(entry)) out.push(norm(full));
    }
    return out;
  }

  const files = bundleFiles(BUILD);

  // Канарка: нуль просканованих файлів дав би «секретів немає» на порожньому
  // каталозі. Межа низька навмисно — вона називає порожнечу, а не рахує норму.
  if (files.length < 5) {
    fail(
      "bundle",
      `просканованих файлів ${files.length} — перевірку секретів нічим виконати`,
    );
  }

  for (const file of files) {
    const source = readFileSync(file, "utf8");
    for (const pattern of SECRET_PATTERNS) {
      if (pattern.test(source)) {
        fail(file, `у бандлі знайдено ${pattern.source} — це публічний текст`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// OBSERVABILITY-v9 § 2.2.1 (`OBS-LHCI-REAL-PAGES`, MEDIUM) — сторінка, яку
// міряє Lighthouse, справді завантажує свої CSS і JS.
//
// ## Що ламалося
//
// Докблок `lighthouserc.cjs` описує це докладно: SvelteKit пише в
// SPA-фолбеку АБСОЛЮТНІ шляхи (`/MindStep/_app/…`), а `staticDistDir` віддає
// `build/` із кореня сервера. Тоді кожен стиль і кожен чанк — 404, Chrome не
// малює нічого, і Lighthouse падає з `NO_FCP`. У сусідньому `adoptananimal`,
// де сторінки пререндеряться й тіло в них є, той самий стан дав ще гірше: сім
// сторінок отримали 100 балів, бо без CSS немає що зсувати.
//
// ## Чому перевірка тут, а не асерцією LHCI
//
// Очевидна канарка — `resource-summary:stylesheet:count` із `minNumericValue`.
// Заміряно 2026-09-10: у цьому профілі вона не працює. З `build/index.html`
// прибрано всі одинадцять `<link rel="stylesheet">`, зібрано заново —
// Lighthouse нарахував ШІСТНАДЦЯТЬ стилів і асерція лишилася зеленою: CSS
// тягне клієнтський завантажувач через JS. Канарка, яка не червоніє від свого
// ж дефекту, гірша за відсутню.
//
// Тому перевіряється те саме твердження над артефактом: кожна адреса, яку
// просить документ, існує ВІД ТІЄЇ ТОЧКИ МОНТУВАННЯ, з якої її попросять.
// Префікс читається з самого артефакту (`assets:`), як і в `lighthouserc.cjs`,
// — другого джерела того самого значення тут немає навмисно.
//
// ## Два документи, і форма адрес у них РІЗНА
//
// Відколи фолбек — це `404.html`, у `build/` лежать дві оболонки, і SvelteKit
// пише їм шляхи по-різному:
//
//   * `404.html` — фолбек, і він мусить піднятися з БУДЬ-ЯКОЇ глибини адреси,
//     тож шляхи абсолютні: `/MindStep/_app/…`. Для них і має сенс питання про
//     точку монтування.
//   * `index.html` — передрендерений корінь, шляхи відносні: `./_app/…`. Вони
//     сходяться з будь-якого префікса за побудовою, тож перевіряти лишається
//     тільки існування файлу.
//
// Доти вибірка брала лише абсолютні (`"(\/[^"]*\/_app\/…`), і цього вистачало,
// бо `index.html` БУВ фолбеком. Щойно він став передрендереним, та сама вибірка
// дала нуль — і замість тиші спрацювала канарка. Саме так і має поводитися
// перевірка, чий розбір застарів (AI-AGENT-PITFALLS-v9 § 1).
//
// Зворотний експеримент: підмінити хеш в одному `href` у будь-якій з оболонок —
// падає саме цей рядок із адресою й іменем файлу.
for (const shellName of ["index.html", "404.html"]) {
  const shell = join(BUILD, shellName);
  if (!existsSync(shell)) {
    fail(shellName, "оболонки немає — перевіряти нема чого");
    continue;
  }
  const html = readFileSync(shell, "utf8");
  if (/<meta\s+name=["']theme-first-frame["']/.test(html)) {
    fail(shellName, "SPA shell must not emit theme-first-frame metadata when SSR is disabled");
  }
  if (/<html\b[^>]*\bdata-theme=/.test(html)) {
    fail(shellName, "static shell must not bake a user's theme into prerendered HTML");
  }
  const declared = /assets:\s*"([^"]*)"/.exec(html);
  const linked = /(?:href|src)="(\/[^"/][^"]*)\/_app\//.exec(html);
  const mount = ((declared && declared[1]) || (linked && linked[1]) || "").replace(
    /^\/+|\/+$/g,
    "",
  );

  // Усі адреси `_app/` — і абсолютні, і відносні.
  const asked = [
    ...new Set(
      [...html.matchAll(/(?:href|src)="([^"]*\/_app\/[^"]+)"/g)].map((m) => m[1]),
    ),
  ];

  // Канарка на саму вибірку: документ без жодного `_app/` означає, що розбір
  // дивиться не туди, а не що сторінка нічого не просить.
  if (asked.length === 0) {
    fail(
      shellName,
      "у документі немає жодної адреси `_app/` — розбір застарів, і перевірка нижче порожня",
    );
    continue;
  }

  const prefix = mount ? `/${mount}/` : "/";
  for (const url of asked) {
    let relative;
    if (url.startsWith("/")) {
      if (!url.startsWith(prefix)) {
        fail(
          shellName,
          `${url} не починається з точки монтування «${prefix}» — з неї це буде 404`,
        );
        continue;
      }
      relative = url.slice(prefix.length);
    } else {
      // Відносна адреса рахується від самого документа, а він лежить у корені
      // `build/`; питання про префікс для неї не стоїть.
      relative = url.replace(/^\.\//, "");
    }
    const onDisk = join(BUILD, relative);
    if (!existsSync(onDisk)) {
      fail(shellName, `${url} просять, а ${norm(onDisk)} немає — 404 замість стилю чи чанка`);
    }
  }
}

// ---------------------------------------------------------------------------
// VERSIONING-v9 § 4.5 (`VER-OPEN-TAB-SURVIVES`, HIGH) — service worker не
// забирає відкриту вкладку.
//
// `src/stale-build.test.ts` тримає це у КОНФІГУ (`vite.config.ts`), і цього
// мало: `skipWaiting()` у воркер вставляє генератор, а генератор читає ще й
// власні типові значення й `injectManifest`-режим. Тобто конфіг може бути
// чистим, а артефакт — ні; судити треба по тому, що поїде на хостинг
// (AI-AGENT-PITFALLS § 2).
//
// Зворотний експеримент: повернути `skipWaiting: true` у `vite.config.ts` і
// перезібрати — падає саме цей рядок, із назвою прапорця.
{
  const worker = join(BUILD, "service-worker.js");
  if (!existsSync(worker)) {
    fail(
      "service-worker.js",
      `${norm(worker)} не згенерований — або PWA вимкнено, або перевірка дивиться не туди`,
    );
  } else {
    const source = readFileSync(worker, "utf8");

    /*
     * `skipWaiting()` САМ ПО СОБІ не є порушенням, і це найтонше місце
     * перевірки. У режимі `prompt` плагін вставляє у воркер обробник
     *
     *     self.addEventListener("message", e => {
     *       e.data && "SKIP_WAITING" === e.data.type && self.skipWaiting()
     *     })
     *
     * — тобто воркер чекає, доки сторінка не попросить, а просить її людина
     * кнопкою в `ReloadPrompt`. Це рівно те, чого вимагає § 4.4.
     *
     * Заборонений безумовний виклик: `skipWaiting()` у тілі воркера або в
     * обробнику `install`. Тому обробник повідомлення вирізається, і лише
     * після цього шукається виклик. Канарка нижче стежить, щоб вирізання не
     * з'їло весь файл разом із перевіркою.
     */
    const ON_MESSAGE = /self\.addEventListener\(\s*["']message["'][\s\S]{0,200}?skipWaiting\(\)\s*\}\s*\)/g;
    const unconditional = source.replace(ON_MESSAGE, "");
    if (unconditional.length < source.length * 0.5) {
      fail(
        "service-worker.js",
        "вирізання обробника SKIP_WAITING з'їло пів файлу — регулярка застаріла, перевірка нижче мертва",
      );
    }

    for (const [pattern, subject, why] of [
      [
        /\bskipWaiting\s*\(/,
        unconditional,
        "воркер не чекає й підмінює версію під відкритою сторінкою; " +
          "у режимі prompt виклик допустимий лише в обробнику повідомлення SKIP_WAITING",
      ],
      [/\bclientsClaim\s*\(/, source, "новий воркер забирає вкладки, що вже працюють"],
      [
        /\.addAll\s*\(/,
        source,
        "передкеш одним запитом: одна 404 валить установку воркера цілком",
      ],
    ]) {
      if (pattern.test(subject)) {
        fail("service-worker.js", `${pattern.source} у зібраному воркері — ${why}`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Адреса реєстрації воркера — абсолютна.
//
// `./service-worker.js` браузер рахує від СТОРІНКИ: з головної воркер ставився, а з
// прямого посилання на `/game/…` приходив 404, і помилку видно було лише в консолі.
{
  const dir = join(BUILD, "_app", "immutable");
  const registrations = readdirSync(dir, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith(".js"))
    .flatMap((file) =>
      [...readFileSync(join(dir, file), "utf8").matchAll(/["'`]([^"'`\s]*service-worker\.js)["'`]/g)].map(
        (match) => ({ file: norm(file), url: match[1] }),
      ),
    );
  if (registrations.length === 0)
    fail("service-worker.js", "адреси реєстрації воркера не знайдено — перевірка дивиться не туди");
  for (const { file, url } of registrations) {
    if (!url.startsWith("/"))
      fail(file, `воркер реєструється за відносною адресою ${url} — з вкладеного маршруту це 404`);
  }
}

// ---------------------------------------------------------------------------
// SEO-v8 § 7.5 — артефакти AI-пошуку (llms.txt і групи robots.txt).
//
// Розбір живе в `check-geo`, бо він робить власний парсер `robots.txt`:
// краулер, що збігся з іменованою групою, ігнорує `User-agent: *` цілком, тож
// пропущений там `Disallow` не «наслідується», а ВІДКРИВАЄ шлях саме цьому
// боту. У кількох майже однакових блоках очима така дірка не видно.
for (const msg of checkGeo(BUILD)) problems.push(msg);

if (problems.length) {
  console.error(`Перевірка зібраного виводу не пройдена (${problems.length}):`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log(
  `Перевірка зібраного виводу: перевірено ${checked} з ${pages.length} .html, зауважень немає.`,
);
