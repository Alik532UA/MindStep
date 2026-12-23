import { OnlineSessionSchema } from '#lib/schemas/onlineSessionSchema.ts';
import { storageService } from '../storage';

const STORAGE_KEYS = {
    ROOM_ID: 'online_roomId',
    PLAYER_ID: 'online_playerId',
    PENDING_LEAVE: 'online_pendingLeave'
};

export class RoomSessionService {
    /**
     * Зберігає сесію онлайн-гри з префіксом проекту.
     */
    saveSession(roomId: string, playerId: string) {
        storageService.set(STORAGE_KEYS.ROOM_ID, roomId);
        storageService.set(STORAGE_KEYS.PLAYER_ID, playerId);
    }

    /**
     * Отримує сесію.
     */
    getSession(): { roomId: string | null, playerId: string | null } {
        const data = {
            roomId: storageService.get(STORAGE_KEYS.ROOM_ID),
            playerId: storageService.get(STORAGE_KEYS.PLAYER_ID)
        };
        
        const result = OnlineSessionSchema.safeParse(data);
        if (result.success) {
            return result.data as { roomId: string | null, playerId: string | null };
        }
        
        return { roomId: null, playerId: null };
    }

    /**
     * Очищує сесію.
     */
    clearSession() {
        storageService.remove(STORAGE_KEYS.ROOM_ID);
        storageService.remove(STORAGE_KEYS.PLAYER_ID);
    }

    /**
     * Забути кімнату, у якій сидів ІНШИЙ `uid`: вхід в акаунт його міняє, а місце
     * лишається за попереднім, і правила не дали б зробити з нього жодного ходу.
     */
    dropForeignSession(uid: string) {
        const { playerId } = this.getSession();
        if (playerId && playerId !== uid) this.clearSession();
    }

    /** Вихід, якого база ще не підтвердила. Переживає перезавантаження. */
    savePendingLeave(roomId: string, playerId: string) {
        storageService.set(STORAGE_KEYS.PENDING_LEAVE, `${roomId}/${playerId}`);
    }

    getPendingLeave(): { roomId: string; playerId: string } | null {
        const [roomId, playerId] = (storageService.get(STORAGE_KEYS.PENDING_LEAVE) ?? '').split('/');
        return roomId && playerId ? { roomId, playerId } : null;
    }

    clearPendingLeave() {
        storageService.remove(STORAGE_KEYS.PENDING_LEAVE);
    }
}

export const roomSessionService = new RoomSessionService();
