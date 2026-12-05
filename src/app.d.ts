// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces

/**
 * @file Глобальні типи для SvelteKit додатку.
 * @description SSoT для типів App namespace.
 */
declare global {
	/** Вбудована версія додатка з package.json */
	const __APP_VERSION__: string;

	namespace App {
		/**
		 * Розширений інтерфейс помилки.
		 * У dev-режимі включає стек викликів для відладки.
		 */
		interface Error {
			message: string;
			/** Стек викликів (доступний тільки в dev-режимі) */
			stack?: string;
		}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}

	interface Window {
		__playwright_test__?: boolean;
		updateNoticeDisabled?: boolean;
		testMode?: boolean;
		toggleTestMode?: () => void;
		resetAllStores?: () => void;
		appSettingsState?: {
			updateSettings: (settings: Record<string, unknown>) => void;
		};
		userActionService?: {
			changeBoardSize: (size: number) => void;
		};
		gameModeService?: unknown;
		gameSettingsState?: unknown;
		SpeechRecognition?: new () => SpeechRecognition;
		webkitSpeechRecognition?: new () => SpeechRecognition;
	}
}

export { };

