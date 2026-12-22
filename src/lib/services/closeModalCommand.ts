import { gameEventBus } from './gameEventBus';
import { logService } from './logService.svelte';
import { modalStateRune } from '#lib/stores/modalState.svelte.ts';

/**
 * Обробник `CloseModal` — ОКРЕМО від решти ігрових команд.
 *
 * `CloseModal` шле кожне вікно на будь-якому екрані, тож підписка потрібна від
 * кореневого layout. Решта команд (`commandService`) існує лише всередині гри й
 * тягне за собою всі ігрові режими з онлайном включно: доки вони жили разом,
 * головне меню вантажило цілу гру, щоб уміти закрити вікно.
 */
gameEventBus.subscribe('CloseModal', () => {
	logService.logicMove('[closeModalCommand] Handling CloseModal event');
	modalStateRune.closeModal();
});
