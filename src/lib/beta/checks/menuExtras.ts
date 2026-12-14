import type { BetaCheck } from '../betaChecklist.types';

export const MENU_EXTRA_CHECKS: readonly BetaCheck[] = [
	{
		id: 'menu_9',
		category: { uk: 'Акаунт і друзі', en: 'Account and friends' },
		coverage: 'manual',
		testid: 'friends-search-input',
		text: {
			uk: 'Знайдіть другого гравця за ТОЧНОЮ поштою й підпишіться. Коли він підпишеться назустріч, в обох з’явиться позначка «взаємно» — саме вона й означає друзів.',
			en: 'Find the second player by their EXACT email and follow them. When they follow back, both see the “mutual” mark — that is exactly what friends means.'
		},
		steps: {
			uk: [
				'Увійдіть в акаунт на головному меню (кнопка профілю угорі) та відкрийте розділ «Друзі».',
				'Введіть точну електронну пошту другого гравця в поле пошуку й підпишіться на нього.',
				'Підпишіться у відповідь із другого акаунта і перевірте появу позначки «взаємно» в обох.'
			],
			en: [
				'Sign in from the top bar in the main menu and open «Friends».',
				'Enter the second player’s exact email in the search field and follow them.',
				'Follow back from the second account and confirm the «mutual» mark appears for both.'
			]
		}
	},
	{
		id: 'menu_10',
		category: { uk: 'Приватність', en: 'Privacy' },
		coverage: 'manual',
		negative: true,
		testid: 'friends-privacy-search-btn',
		text: {
			uk: 'Вимкніть «Показувати мене в пошуку» й пошукайте себе з другого пристрою за своєю поштою. Вас НЕ мусить бути видно: межу тримає правило бази, а не екран.',
			en: 'Turn off “Show me in search” and look for yourself from the second device by your email. You must NOT be found: the boundary is held by the database rule, not the screen.'
		},
		steps: {
			uk: [
				'У вікні «Друзі» перемкніть параметр «Показувати мене в пошуку» в положення вимкнено.',
				'На другому пристрої в пошуку друзів введіть свою пошту і переконайтеся, що акаунт не знаходиться.'
			],
			en: [
				'In the «Friends» modal turn off «Show me in search».',
				'Search for your email from a second device and confirm your profile is not returned.'
			]
		}
	},
	{
		id: 'menu_11',
		category: { uk: 'Приватність', en: 'Privacy' },
		coverage: 'manual',
		negative: true,
		testid: 'friends-privacy-follow-btn',
		text: {
			uk: 'Вимкніть «Дозволяти підписуватися на мене» й спробуйте підписатися з другого пристрою. Підписка НЕ мусить створитися: мусить бути відмова з підказкою, а не мовчазна кнопка.',
			en: 'Turn off “Let others follow me” and try to follow from the second device. The follow must NOT be created: it must refuse with a hint, not sit there silently.'
		},
		steps: {
			uk: [
				'У вікні «Друзі» вимкніть перемикач «Дозволяти підписуватися на мене».',
				'З іншого пристрою спробуйте підписатися на цей акаунт і перевірте появу зрозумілої відмови.'
			],
			en: [
				'In «Friends» turn off «Let others follow me».',
				'Attempt to follow this profile from a second device and verify a refusal hint appears instead of creating a follow.'
			]
		}
	},
	{
		id: 'menu_12',
		category: { uk: 'Приватність', en: 'Privacy' },
		coverage: 'manual',
		negative: true,
		testid: 'friends-privacy-board-btn',
		text: {
			uk: 'Вимкніть «Показувати мене в таблиці лідерів». Ваш рядок мусить зникнути з таблиці й НЕ повернутися після наступної партії.',
			en: 'Turn off “Show me on the leaderboard”. Your row must disappear from the board and must NOT come back after the next game.'
		}
	},
	{
		id: 'menu_15',
		category: { uk: 'Акаунт і друзі', en: 'Account and friends' },
		coverage: 'manual',
		testid: 'auth-google',
		text: {
			uk: 'Увійдіть через Google, маючи анонімний рекорд. Рекорд мусить лишитися: вхід привʼязується до наявного гравця, а не створює нового. Якщо провайдер у консолі вимкнений — мусить бути зрозуміла підказка, а не «не вдалося».',
			en: 'Sign in with Google while holding an anonymous record. The record must stay: the sign-in links to the existing player instead of creating a new one. If the provider is disabled in the console, a clear hint must appear instead of a generic failure.'
		},
		steps: {
			uk: [
				'Зіграйте партію до входу та переконайтеся, що на сторінці нагород є ваш локальний рекорд.',
				'Натисніть іконку акаунта в шапці та виберіть вхід через Google.',
				'Перевірте, що рекорд зберігся (або при вимкненому провайдері показана зрозуміла підказка).'
			],
			en: [
				'Play a game anonymously so a local record exists on the rewards page.',
				'Open Account in the top bar and sign in with Google.',
				'Verify your record stays linked to the account (or a clear hint shows if disabled).'
			]
		}
	},
	{
		id: 'menu_16',
		category: { uk: 'Акаунт і друзі', en: 'Account and friends' },
		coverage: 'manual',
		text: {
			uk: 'Увійдіть тим самим акаунтом на двох пристроях і поставте рекорд на першому. На другому — з відкритою сторінкою — рекорд мусить оновитися САМ, без перезавантаження.',
			en: 'Sign in with the same account on two devices and set a record on the first. On the second, with the page open, the record must update BY ITSELF, without a reload.'
		}
	},
	{
		id: 'menu_13',
		category: { uk: 'Вихід і видалення', en: 'Signing out and deleting' },
		coverage: 'manual',
		negative: true,
		testid: 'profile-delete-password',
		text: {
			uk: 'Наберіть рекорд, вийдіть з акаунта й увійдіть ІНШИМ. Рекорд НЕ мусить перейти в новий акаунт: вихід стирає місцеве.',
			en: 'Set a record, sign out and sign in with a DIFFERENT account. The record must NOT move to the new account: signing out clears the local data.'
		}
	},
	{
		id: 'menu_14',
		category: { uk: 'Вихід і видалення', en: 'Signing out and deleting' },
		coverage: 'manual',
		testid: 'profile-current-password',
		text: {
			uk: 'Змініть пароль, увівши поточний. Після цього старий пароль НЕ мусить пускати, а видалення акаунта мусить прибрати ваш рядок із таблиці лідерів і з підписок другого гравця.',
			en: 'Change the password by entering the current one. Afterwards the old password must NOT work, and deleting the account must remove your row from the leaderboard and from the second player’s follows.'
		},
		steps: {
			uk: [
				'Відкрийте профіль у верхній панелі головного меню та змініть пароль, увівши поточний і новий.',
				'Вийдіть і спробуйте увійти зі старим паролем — вхід має бути відхилений.',
				'Увійдіть із новим паролем, видаліть акаунт та перевірте таблицю лідерів і список підписок другого гравця.'
			],
			en: [
				'Open Account settings in the header and change your password using the current one.',
				'Sign out and confirm the old password is rejected.',
				'Sign in with the new password, delete the account, and confirm removal from leaderboard and followers.'
			]
		}
	}
];
