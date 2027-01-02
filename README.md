# MindStep

"MindStep" - це ігрова платформа, що пропонує стратегічну настільну гру "Втримайся". Основна концепція полягає в тому, щоб якомога довше утримувати спільну ігрову фішку на дошці, уникаючи заблокованих клітинок.

## ✨ Основні можливості

*   **Гра проти ШІ:** Кілька рівнів складності віртуального гравця.
*   **Локальний режим:** Можливість грати вдвох на одному пристрої.
*   **Онлайн-режим:** Гра через мережу з іншими гравців.
*   **Кастомізація UI:** Гнучке налаштування розташування віджетів (Drag-and-Drop).
*   **Система реплеїв:** Перегляд та аналіз завершених ігор.
*   **Гнучкі налаштування:** Розмір дошки, гарячі клавіші, озвучування ходів (TTS) та підтримка кількох мов.

## 🚀 Швидкий старт

### Вимоги

*   [Node.js](https://nodejs.org/) (версія 24+)
*   `npm` або `pnpm`

### Установка та запуск

1.  Клонуйте репозиторій.
2.  Встановіть залежності: `npm install`
3.  Запустіть у режимі розробки: `npm run dev` (для Vite dev-сервера — типово `http://localhost:5173`, або порти **5399** / **5373** у конфігураціях агента та E2E)

## 🏗️ Архітектура

Проєкт побудований на **SvelteKit 3** та **Svelte 5** із виключно рунною реактивністю:
- **Svelte 5 Runes (`$state`, `$derived`):** Єдина система стану (SSoT) у модулях `*.svelte.ts` (імпорт `svelte/store` для нового коду заборонений ESLint).
- **Сервіси та контролери:** Логіка режимів (`LocalGameController.svelte.ts`, `OnlineMatchController.ts`) відділена від UI.

### Ключові принципи
- **Розділення логіки та візуалізації:** Ігровий рушій (`GameEngine.ts`) та `center-info` працюють миттєво, не чекаючи завершення анімацій на дошці.
- **Event-Driven UI:** Взаємодія між модулями через `gameEventBus`.
- **SSoT (Single Source of Truth):** Всі дані зберігаються в централізованих сторах.

## 🛠️ Сервіси (Services)

### modalService
Керує відображенням модальних вікон. Підтримує кастомні компоненти та пресети (GameOver, BoardResize).

```typescript
import { modalService } from '#lib/services/modalService.ts';

// Відкрити стандартне модальне вікно через SimpleModalContent
modalService.showModal({
  variant: 'menu',
  props: {
    titleKey: 'modal.confirmTitle',
    contentKey: 'modal.confirmContent',
    actions: [
      { labelKey: 'modal.confirm', onClick: () => { /* ... */ } }
    ]
  }
});

// Закрити модальне вікно
modalService.closeModal();
```

### `logService.svelte.ts`
Категоризоване логування з підтримкою сесійних звітів.

```typescript
import { logService } from '#lib/services/logService.svelte.ts';

logService.logicMove('Player moved to', { row: 1, col: 2 });
logService.score('New score updated');
logService.error('Something went wrong');

// Отримати повний звіт для діагностики (останні 100 логів)
const report = logService.getLogReport();
```

### speechService
Централізований сервіс для озвучення тексту (TTS).

## 🌐 Деплой і адреса

**https://alik532ua.github.io/MindStep/** — спільний домен, власного тут немає. Тому `paths.base` дорівнює `/MindStep` (у dev — порожня), а всі ключі сховища мають префікс `mindstep_`: origin ділиться з шістьма сусідніми проєктами, і `localStorage.clear()` зачепив би їх усі.

Деплой — GitHub Pages з гілки `main` через `.github/workflows/deploy.yml`.

Про переїзд на власний домен — [CUSTOM-DOMAIN-v10.md](../../sveltekit-canon/selection_criteria/archive/v10/ops/CUSTOM-DOMAIN-v10.md). Окремо: тут деплой іде через `peaceiris/actions-gh-pages`, який **перезаписує гілку публікації**, тож за власного домену знадобився б `static/CNAME` — інакше прив'язка злетить після першого ж деплою.

```typescript
import { speakText, speakMove } from '#lib/services/speechService.ts';

// Озвучити довільний текст
speakText('Ваш хід', 'uk', null);

// Озвучити ігровий хід
speakMove({ direction: 'up', distance: 1 }, 'uk', null);
```

## 📊 Стан (Runes `.svelte.ts`)

| Модуль | Тип | Опис |
| :--- | :--- | :--- |
| `boardState.svelte.ts` | Rune | Стан дошки, позиція фішки, історія ходів. |
| `playerState.svelte.ts` | Rune | Список гравців та поточний хід. |
| `gameSettingsState.svelte.ts` | Rune | Налаштування гри та пресети складності. |
| `uiState.svelte.ts` | Rune | Стан інтерфейсу та завантаження. |
| `modalState.svelte.ts` | Rune | Стан та вміст поточного модального вікна. |

## 🧪 Тестування

*   **E2E (Playwright):** `npx playwright test`
*   **Unit (Vitest):** `npm run test:unit`
*   **Type Check:** `npm run check`

---
*MindStep - крок за кроком до перемоги.*
