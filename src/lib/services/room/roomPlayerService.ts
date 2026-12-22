import { deleteDoc, deleteField, doc, getDoc, loadFirebase, updateDoc } from '../firebaseSdk';
import { getFirestoreDb } from '#lib/services/firebaseService.ts';
import { logService } from "#lib/services/logService.svelte.ts";
import type { OnlinePlayer, Room } from '#lib/types/online.ts';
import { roomSessionService } from './roomSessionService';
import { networkStatsState } from '#lib/stores/networkStatsState.svelte.ts';
import { presenceService } from '#lib/services/presenceService.ts';
import { activityStamp } from './roomLifetime';

export class RoomPlayerService {
    private get db() {
        return getFirestoreDb();
    }

    async updatePlayer(roomId: string, playerId: string, data: Partial<OnlinePlayer>): Promise<void> {
        const roomRef = doc(this.db, 'rooms', roomId);
        const updates: Record<string, unknown> = {};

        for (const [key, value] of Object.entries(data)) {
            updates[`players.${playerId}.${key}`] = value === undefined ? deleteField() : value;
        }

        await updateDoc(roomRef, updates);
        networkStatsState.recordWrite('RoomPlayer:updatePlayer', updates);
    }

    async toggleReady(roomId: string, playerId: string, isReady: boolean): Promise<void> {
        const roomRef = doc(this.db, 'rooms', roomId);
        const updates = {
            [`players.${playerId}.isReady`]: isReady,
            ...activityStamp()
        };
        await updateDoc(roomRef, updates);
        networkStatsState.recordWrite('RoomPlayer:toggleReady', updates);
    }

    async setWatchingReplay(roomId: string, playerId: string, isWatching: boolean): Promise<void> {
        const roomRef = doc(this.db, 'rooms', roomId);
        const updates = {
            [`players.${playerId}.isWatchingReplay`]: isWatching,
            ...activityStamp()
        };
        await updateDoc(roomRef, updates);
        networkStatsState.recordWrite('RoomPlayer:setWatchingReplay', updates);
    }

    /**
     * Позначка «я тут» — ОДНА, а не дві.
     *
     * Доти їх було дві на різні сховища: швидка писала в дзеркало присутності у
     * Firestore (`rooms/{id}/presence/{uid}`), повільна — у сам документ кімнати
     * для лобі. Дзеркало прибрано (див. `presenceService`), тож лишилася та
     * позначка, від якої справді щось залежить: `players.{uid}.lastSeen` читає й
     * лобі, і монітор господаря. Один факт — один шлях запису
     * (CLOUD-DATABASE-v8 § 5.2).
     */
    async sendHeartbeat(roomId: string, playerId: string): Promise<void> {
        await this.updateLobbyPresence(roomId, playerId);
    }

    async updateLobbyPresence(roomId: string, playerId: string): Promise<void> {
        const roomRef = doc(this.db, 'rooms', roomId);
        const updates = {
            [`players.${playerId}.lastSeen`]: Date.now()
        };
        await updateDoc(roomRef, updates);
        networkStatsState.recordWrite('RoomPlayer:Heartbeat', updates);
    }

    async leaveRoom(roomId: string, playerId: string): Promise<void> {
        logService.init(`[RoomPlayerService] leaveRoom CALLED for ${roomId} by ${playerId}`);
        // Вийти можна й одразу після перезавантаження, коли SDK ще їде.
        await loadFirebase();
        const roomRef = doc(this.db, 'rooms', roomId);

        // ВАЖЛИВО: Одразу позначаємо себе як offline для швидкого сповіщення інших гравців
        await presenceService.setOffline(roomId, playerId).catch(e => {
            logService.presence(`[RoomPlayerService] Failed to set offline: ${e}`);
        });

        // Очищуємо локальну сесію лише коли виходимо самі (інакше кік неактивного суперника стирає сесію хоста).
        if (roomSessionService.getSession().playerId === playerId) {
            roomSessionService.clearSession();
        }

        try {
            const roomSnap = await getDoc(roomRef);
            if (!roomSnap.exists()) {
                logService.init(`[RoomPlayerService] Room ${roomId} does not exist.`);
                return;
            }

            const roomData = roomSnap.data() as Room;
            const players = { ...roomData.players };

            if (players[playerId]) {
                delete players[playerId];
                logService.init(`[RoomPlayerService] Removed player from map. Checking remaining...`);

                const remainingPlayers = Object.values(players);
                const activePlayers = remainingPlayers.filter(p => !p.isDisconnected);

                logService.init(`[RoomPlayerService] Remaining: ${remainingPlayers.length}, Active: ${activePlayers.length}`);

                if (remainingPlayers.length === 0) {
                    logService.init(`[RoomPlayerService] Room empty, deleting room.`);
                    await deleteDoc(roomRef);
                } else {
                    const updates: Record<string, unknown> = {
                        [`players.${playerId}`]: deleteField(),
                        ...activityStamp()
                    };

                    if (roomData.hostId === playerId) {
                        // Шукаємо нового хоста серед активних гравців, або беремо будь-кого, хто залишився
                        const nextHost = activePlayers[0] || remainingPlayers[0];
                        if (nextHost) {
                            updates.hostId = nextHost.id;
                            logService.init(`[RoomPlayerService] Host migrated to ${nextHost.id}`);
                        }
                    }

                    const allRemainingReady = remainingPlayers.length > 0 && remainingPlayers.every(p => p.isReady);

                    if (allRemainingReady && roomData.status === 'finished') {
                        updates.status = 'waiting';
                    }

                    await updateDoc(roomRef, updates);
                }
            }
        } catch (error) {
            logService.error('[RoomPlayerService] Failed to leave room:', error);
        }
    }
}

export const roomPlayerService = new RoomPlayerService();
