import { deleteField, doc, loadFirebase, updateDoc } from '../firebaseSdk';
import { getFirestoreDb } from '#lib/services/firebaseService.ts';
import { logService } from "#lib/services/logService.svelte.ts";
import type { OnlinePlayer } from '#lib/types/online.ts';
import { authService } from '#lib/services/authService.ts';
import { isHostGone } from './hostTakeover';
import { roomFirestoreService } from './roomFirestoreService';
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

    /**
     * Прибрати гравця з кімнати: себе або, якщо я господар, зниклого.
     *
     * `false` — база цього не прийняла. Свій вихід тоді записується як
     * незавершений і повторюється, щойно з'явиться зв'язок: інакше людина пішла б,
     * а решта чекала б на привида.
     */
    async leaveRoom(roomId: string, playerId: string): Promise<boolean> {
        logService.init(`[RoomPlayerService] leaveRoom CALLED for ${roomId} by ${playerId}`);
        const session = roomSessionService.getSession();
        // Лише коли виходимо самі: виключення суперника не мусить стирати сесію господаря.
        const isSelf = session.playerId === playerId && session.roomId === roomId;
        if (isSelf) {
            roomSessionService.savePendingLeave(roomId, playerId);
            roomSessionService.clearSession();
        }

        const left = await this.removeFromRoom(roomId, playerId);
        if (isSelf && left) roomSessionService.clearPendingLeave();
        return left;
    }

    /** Довести до кінця вихід, який минулого разу не дійшов до бази. */
    async flushPendingLeave(): Promise<void> {
        const pending = roomSessionService.getPendingLeave();
        if (!pending) return;
        await loadFirebase();
        const user = await authService.ensureUser();
        // Інша людина за цим пристроєм: чужий рядок правила прибрати не дадуть.
        if (user?.uid !== pending.playerId || (await this.removeFromRoom(pending.roomId, pending.playerId))) {
            roomSessionService.clearPendingLeave();
        }
    }

    private async removeFromRoom(roomId: string, playerId: string): Promise<boolean> {
        try {
            // Вийти можна й одразу після перезавантаження, коли SDK ще їде.
            await loadFirebase();

            // Одразу позначаємо себе offline, щоб інші побачили це швидше. Не чекаємо:
            // без мережі цей запис не завершується ніколи.
            presenceService.setOffline(roomId, playerId).catch((e) => {
                logService.presence(`[RoomPlayerService] Failed to set offline: ${e}`);
            });

            await roomFirestoreService.transactRoom(roomId, (room) => {
                if (!room.players[playerId]) return null;

                const remaining = Object.values(room.players).filter((p) => p.id !== playerId);
                if (remaining.length === 0) return 'delete';

                const updates: Record<string, unknown> = {
                    [`players.${playerId}`]: deleteField(),
                    ...activityStamp()
                };
                if (room.hostId === playerId) {
                    // Новий господар — серед активних, а як таких немає — будь-хто, хто лишився.
                    const nextHost = remaining.find((p) => !p.isDisconnected) ?? remaining[0];
                    updates.hostId = nextHost.id;
                    logService.init(`[RoomPlayerService] Host migrated to ${nextHost.id}`);
                }
                if (room.status === 'finished' && remaining.every((p) => p.isReady)) {
                    updates.status = 'waiting';
                }
                return updates;
            });
            return true;
        } catch (error) {
            logService.error('[RoomPlayerService] Failed to leave room:', error);
            return false;
        }
    }

    /**
     * Стати господарем замість зниклого — під час партії.
     *
     * Наглядає за присутністю лише господар, тож без цього його власне зникнення
     * не помічав ніхто, і партія стояла вічно. Право на це тримає правило
     * `hostTakeover()`: воно звіряє останній пульс господаря з часом сервера.
     */
    async takeOverRoom(roomId: string, myId: string): Promise<boolean> {
        try {
            await roomFirestoreService.transactRoom(roomId, (room) => {
                const host = room.players[room.hostId];
                if (room.hostId === myId || !room.players[myId] || !isHostGone(room)) return null;
                return {
                    hostId: myId,
                    ...(host ? { [`players.${host.id}`]: deleteField() } : {}),
                    ...activityStamp()
                };
            });
            return true;
        } catch (error) {
            logService.warn('[RoomPlayerService] Host takeover refused:', error);
            return false;
        }
    }
}

export const roomPlayerService = new RoomPlayerService();
