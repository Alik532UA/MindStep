import type { GameSettingsState } from '#lib/stores/gameSettingsTypes.ts';
import { activityStamp } from './roomLifetime';
import { roomFirestoreService } from './roomFirestoreService';

/**
 * Почати гру. Кличе ГОСПОДАР.
 *
 * Готовність скидається всім: у «finished» вона означає «повернувся з результатів»,
 * і зі старими позначками перший, хто повернувся, відкрив би лобі за всіх. Пишемо
 * поля точково: цілий `players` зі старого знімка викидав би того, хто щойно зайшов.
 *
 * Попередню партію закриваємо тим самим записом (див. `MatchSetup.closed`).
 */
export async function startRoomGame(roomId: string): Promise<void> {
    await roomFirestoreService.transactRoom(roomId, (room, raw) => {
        const updates: Record<string, unknown> = { status: 'playing', ...activityStamp() };
        for (const id of Object.keys(room.players)) {
            updates[`players.${id}.isReady`] = false;
            updates[`players.${id}.isWatchingReplay`] = false;
        }
        // У лобі пульсу немає: без цього господар мав би вигляд давно зниклого.
        updates[`players.${room.hostId}.lastSeen`] = Date.now();
        if (raw.match) updates['match.closed'] = true;
        return updates;
    });
}

/**
 * Повернутися з результатів у лобі.
 *
 * Транзакцією: двоє, що повертаються водночас, інакше кожен бачив би другого ще
 * не готовим, і стан `waiting` не поставив би ніхто.
 */
export async function returnPlayerToLobby(roomId: string, playerId: string): Promise<void> {
    await roomFirestoreService.transactRoom(roomId, (room) => {
        if (!room.players[playerId]) return null;
        const updates: Record<string, unknown> = {
            [`players.${playerId}.isReady`]: true,
            [`players.${playerId}.isWatchingReplay`]: false,
            ...activityStamp()
        };
        const allReady = Object.values(room.players).every((p) => p.id === playerId || p.isReady);
        if (allReady) updates.status = 'waiting';
        else if (room.status === 'playing') updates.status = 'finished';
        return updates;
    });
}

export async function updateRoomSettingsDoc(
    roomId: string,
    settings: Partial<GameSettingsState> & { allowGuestSettings?: boolean }
): Promise<void> {
    const updates: Record<string, unknown> = { ...activityStamp() };

    for (const [key, value] of Object.entries(settings)) {
        if (key === 'allowGuestSettings') {
            updates['allowGuestSettings'] = value;
        } else {
            updates[`settings.${key}`] = value;
        }
    }

    if (settings.settingsLocked !== undefined) {
        updates['settingsLocked'] = settings.settingsLocked;
    }

    await roomFirestoreService.updateRoomDoc(roomId, updates);
}
