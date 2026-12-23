import { navigationService } from '#lib/services/navigationService.ts';
import { modalStateRune } from '#lib/stores/modalState.svelte.ts';

/**
 * Партію не вдалося прочитати. Вона ціла в базі, тож пропонуємо повторити.
 *
 * Доти помилка лишалася тільки в журналі, а людина дивилася на порожню дошку.
 */
export function showMatchNotLoadedModal(onRetry: () => void): void {
	modalStateRune.showModal({
		titleKey: 'onlineMenu.errors.matchNotLoaded',
		dataTestId: 'match-not-loaded-modal',
		closable: false,
		closeOnOverlayClick: false,
		buttons: [
			{
				textKey: 'onlineMenu.errors.retry',
				primary: true,
				dataTestId: 'match-not-loaded-retry-btn',
				onClick: () => {
					modalStateRune.closeModal();
					onRetry();
				}
			},
			{
				textKey: 'onlineMenu.leaveRoom',
				dataTestId: 'match-not-loaded-leave-btn',
				onClick: () => {
					modalStateRune.closeModal();
					navigationService.goTo('/online');
				}
			}
		]
	});
}
