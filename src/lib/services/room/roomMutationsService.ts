import type { GameSettingsState } from '#lib/stores/gameSettingsTypes.ts';
import { activityStamp } from './roomLifetime';
import { roomFirestoreService } from './roomFirestoreService';

export async function startRoomGame(roomId: string): Promise<void> {
    const roomData = await roomFirestoreService.getRoomDocSimple(roomId);
    if (!roomData) return;

    const players = { ...roomData.players };
    Object.keys(players).forEach((id) => {
        players[id].isReady = false;
        players[id].isWatchingReplay = false;
    });

    await roomFirestoreService.updateRoomDoc(roomId, {
        status: 'playing',
        players,
        ...activityStamp()
    });
}

export async function returnPlayerToLobby(roomId: string, playerId: string): Promise<void> {
    const roomData = await roomFirestoreService.getRoomDocSimple(roomId);
    if (!roomData) return;

    const updates: Record<string, unknown> = {
        [`players.${playerId}.isReady`]: true,
        [`players.${playerId}.isWatchingReplay`]: false,
        ...activityStamp()
    };

    const updatedPlayers = { ...roomData.players };
    if (updatedPlayers[playerId]) {
        updatedPlayers[playerId] = { ...updatedPlayers[playerId], isReady: true };
    }
    const allReady = Object.values(updatedPlayers).every((p) => p.isReady);

    if (allReady) {
        updates['status'] = 'waiting';
    } else if (roomData.status === 'playing') {
        updates['status'] = 'finished';
    }

    await roomFirestoreService.updateRoomDoc(roomId, updates);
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
