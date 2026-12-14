import type { BetaCheck } from '../betaChecklist.types';
import { MENU_EXTRA_CHECKS } from './menuExtras';

/**
 * Пункти вкладки «menu».
 *
 * Вкладка — це і є одиниця відповідальності чеклиста: людина проходить її
 * цілком за один захід, і правиться вона разом із тим екраном, про який вона.
 * Доти всі вісім лежали одним файлом, і кожен новий пункт підводив його до
 * стелі § 7, яку в цьому проєкті піднімати не можна: перелік лише скорочується.
 */
const MENU_MAIN_CHECKS: readonly BetaCheck[] = [
	// ─────────────────────────── Головне меню ───────────────────────────
	{
		id: 'menu_1',
		category: { uk: 'Запуск', en: 'Startup' },
		coverage: 'manual',
		text: {
			uk: 'Відкрийте головну сторінку. Видно назву гри, велику кнопку гри в центрі та рядок іконок угорі. Консоль браузера (F12 → Console) не містить червоних рядків.',
			en: 'Open the home page. You see the game title, the large play button in the middle, and a row of icons at the top. The browser console (F12 → Console) shows no red lines.'
		}
	},
	{
		id: 'menu_2',
		category: { uk: 'Мова', en: 'Language' },
		coverage: 'covered',
		test: 'tests/e2e/html-lang.spec.ts',
		testid: 'top-language-btn',
		text: {
			uk: 'Натисніть іконку мови в шапці й виберіть English. Підписи кнопок міняються на англійські одразу, без перезавантаження сторінки.',
			en: 'Press the language icon in the header and pick Ukrainian. Button labels change immediately, without reloading the page.'
		},
		steps: {
			uk: [
				'На головному меню натисніть четверту іконку у верхньому рядку («Мова»).',
				'Оберіть English у списку мов та перевірте, що інтерфейс змінився без перезавантаження.'
			],
			en: [
				'In the main menu press the Language icon in the top row.',
				'Pick Ukrainian (or English) in the modal and verify button labels switch immediately without reload.'
			]
		}
	},
	{
		id: 'menu_3',
		category: { uk: 'Тема', en: 'Theme' },
		coverage: 'manual',
		testid: 'top-theme-btn',
		text: {
			uk: 'Натисніть іконку теми. Відкривається список тем, у якому позначено поточну; вибір іншої міняє кольори сторінки одразу.',
			en: 'Press the theme icon. A list of themes opens with the current one marked; picking another changes the page colours immediately.'
		},
		steps: {
			uk: [
				'У верхньому рядку головного меню натисніть іконку палітри («Тема»).',
				'Переконайтеся, що активна тема позначена у списку, і виберіть іншу — кольори мають змінитися одразу.'
			],
			en: [
				'Press the palette icon («Theme») in the main menu top bar.',
				'Confirm the active theme is marked and select another one to see page colours update at once.'
			]
		}
	},
	{
		id: 'menu_17',
		category: { uk: 'Тема', en: 'Theme' },
		coverage: 'manual',
		testid: 'top-theme-btn',
		text: {
			uk: 'На комп’ютері відкрийте список тем і наведіть курсор на пару, якою ЗАРАЗ не користуєтесь, не натискаючи. Сторінка мусить показати цю пару стиль+тема цілком, а щойно курсор піде — повернутися до попередньої.',
			en: 'On a desktop, open the theme list and hover a pair you are NOT using, without clicking. The page must show that style+theme pair in full and return to the previous one as soon as the pointer leaves.'
		},
		steps: {
			uk: [
				'Натисніть іконку палітри («Тема») у верхній панелі на комп’ютері.',
				'Наведіть курсор на іншу пару стиль+тема без натискання і заберіть курсор, перевіряючи повернення попередньої.'
			],
			en: [
				'Open the «Theme» modal from the top bar on a desktop.',
				'Hover an inactive style+theme option without clicking, then move the pointer away to confirm restoration.'
			]
		}
	},
	{
		id: 'menu_4',
		category: { uk: 'Тема', en: 'Theme' },
		coverage: 'testable',
		text: {
			uk: 'Виберіть темну тему й перезавантажте сторінку. Сторінка з першого кадру темна — світлого блимання перед появою кольорів немає.',
			en: 'Pick the dark theme and reload the page. The page is dark from the first frame — there is no light flash before the colours appear.'
		}
	},
	{
		id: 'menu_5',
		category: { uk: 'Вибір режиму', en: 'Mode picker' },
		coverage: 'covered',
		test: 'tests/e2e/invariants.spec.ts',
		testid: 'center-play-btn',
		text: {
			uk: 'Натисніть велику кнопку гри в центрі. Відкривається вікно вибору режиму із заголовком; клавіша Esc його закриває.',
			en: 'Press the large play button in the middle. The mode picker opens with a heading; the Esc key closes it.'
		}
	},
	{
		id: 'menu_6',
		category: { uk: 'Вузький екран', en: 'Narrow screen' },
		coverage: 'manual',
		negative: true,
		text: {
			uk: 'Відкрийте головну на телефоні. Сторінка НЕ мусить прокручуватися вбік: горизонтальної смуги прокрутки немає, іконки в шапці видно повністю.',
			en: 'Open the home page on a phone. The page must NOT scroll sideways: there is no horizontal scrollbar, and every header icon is fully visible.'
		}
	},
	{
		id: 'menu_7',
		category: { uk: 'Вузький екран', en: 'Narrow screen' },
		coverage: 'manual',
		text: {
			uk: 'На телефоні прокрутіть головну вниз і вгору. Нижній край вмісту не лишається під панеллю браузера, коли вона згортається.',
			en: 'On a phone, scroll the home page down and back up. The bottom edge of the content does not stay hidden under the browser bar when the bar collapses.'
		}
	},
	{
		id: 'menu_8',
		category: { uk: 'Акаунт і друзі', en: 'Account and friends' },
		coverage: 'manual',
		testid: 'auth-friends-btn',
		text: {
			uk: 'Увійдіть в акаунт, відкрийте «Друзі», задайте імʼя, аватар і країну, збережіть. Перезавантажте сторінку — усе на місці.',
			en: 'Sign in, open “Friends”, set a name, avatar and country, then save. Reload the page — everything is still there.'
		}
	}
];

export const MENU_CHECKS: readonly BetaCheck[] = [...MENU_MAIN_CHECKS, ...MENU_EXTRA_CHECKS];
