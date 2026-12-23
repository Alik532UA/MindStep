import { logService } from '#lib/services/logService.svelte.ts';
import { bindOnlineRecovery } from '#lib/utils/onlineRecovery.ts';
import { roomSessionService } from './roomSessionService';

/**
 * Вихід із кімнати, якого не прийняла база, доводиться до кінця тут: сама кімната
 * вже закрита, і більше про нього не згадає ніхто. Пробує одразу і щоразу, коли
 * повертається мережа. Повертає функцію, що знімає слухачів.
 */
export function watchPendingLeave(): () => void {
	const finishLeaving = () => {
		if (!roomSessionService.getPendingLeave()) return;
		void import('./roomPlayerService')
			.then(({ roomPlayerService }) => roomPlayerService.flushPendingLeave())
			.catch((error: unknown) => logService.warn('[pendingLeave] Pending leave not finished', error));
	};
	finishLeaving();
	return bindOnlineRecovery(finishLeaving);
}
