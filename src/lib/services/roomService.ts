import { logService } from "./logService.svelte";
import type { Room, RoomSummary, OnlinePlayer } from '#lib/types/online.ts';
import type { GameSettingsState } from '#lib/stores/gameSettingsTypes.ts';
import { defaultGameSettings } from '#lib/stores/gameSettingsDefaults.ts';
import { chatService, type ChatMessage } from './chatService';
import { roomSessionService } from './room/roomSessionService';
import { roomPlayerService } from './room/roomPlayerService';
import { generateRandomRoomName } from '#lib/utils/nameGenerator.ts';
import { getRandomUnusedColor } from '#lib/utils/playerUtils.ts';
import { roomFirestoreService } from './room/roomFirestoreService';
import { authService } from './authService';
import type { Unsubscribe } from 'firebase/firestore';
import { errorHandlerService } from './errorHandlerService';
import { RoomError, AuthError } from '#lib/models/errors.ts';
import { activityStamp } from '#lib/services/room/roomLifetime.ts';
import { generateRoomId } from '#lib/utils/roomId.ts';
import { classifyNetProblem, withRetry, type NetProblem } from '#lib/utils/netProblem.ts';
import { roomListState, fetchPublicRoomsList, watchPublicRoomsList } from './room/roomListService';

import { returnPlayerToLobby, startRoomGame, updateRoomSettingsDoc } from './room/roomMutationsService';

const MAX_PLAYERS = 8;

export type { ChatMessage };

class RoomService {
    get lastPublicRoomsProblem(): NetProblem | null {
        return roomListState.lastPublicRoomsProblem;
    }

    set lastPublicRoomsProblem(problem: NetProblem | null) {
        roomListState.lastPublicRoomsProblem = problem;
    }

    // --- Room CRUD ---

    async createRoom(hostName: string, isPrivate: boolean = false, customRoomName?: string): Promise<string> {
        logService.init(`[RoomService] createRoom START. Host: ${hostName}`);

        let currentUser = authService.getCurrentUser();
        if (!currentUser) {
            logService.init("[RoomService] Not authenticated. Performing quick sign-in...");
            currentUser = await authService.signInAnonymously();
        }

        const hostId = currentUser.uid;
        const hostColor = getRandomUnusedColor([]);

        const initialPlayer: OnlinePlayer = {
            id: hostId,
            name: hostName,
            color: hostColor,
            isReady: true,
            joinedAt: Date.now(),
            isOnline: true,
            isWatchingReplay: false
        };

        const finalRoomName = customRoomName && customRoomName.trim() !== ""
            ? customRoomName.trim()
            : generateRandomRoomName();

        const onlineDefaultSettings: GameSettingsState = {
            ...defaultGameSettings,
            boardSize: 2,
            turnDuration: 30,
            autoHideBoard: false,
            blockModeEnabled: true,
            blockOnVisitCount: 0,
            settingsLocked: false,
        };

        const roomData: Omit<Room, 'id'> = {
            name: finalRoomName,
            hostId: hostId,
            status: 'waiting',
            createdAt: Date.now(),
            ...activityStamp(),
            isPrivate: isPrivate,
            settingsLocked: false,
            allowGuestSettings: true,
            players: { [hostId]: initialPlayer },
            settings: onlineDefaultSettings,
            maxPlayers: MAX_PLAYERS
        };

        try {
            const roomId = generateRoomId();

            await roomFirestoreService.createRoomDoc(roomId, roomData);

            if (!isPrivate) {
                roomFirestoreService.updateStatsDoc({ lastRoomCreatedAt: Date.now() })
                    // Спільний лічильник кімнат — річ довідкова: якщо запис не
                    // пройшов, кімната вже створена й гра працює. Рівень `warn`,
                    // а не `error` (ERROR-HANDLING-v8 § 1.4).
                    .catch((e: unknown) =>
                        logService.warn('[RoomService] спільна статистика не оновилася', e)
                    );
            }

            roomSessionService.saveSession(roomId, hostId);
            return roomId;
        } catch (error) {
            errorHandlerService.handle(error, { context: 'RoomService:CreateRoom' });
            throw new RoomError('Failed to create room', 'CREATE_FAILED', { originalError: error });
        }
    }


    /** Перелік публічних кімнат (див. `roomListService.ts`). */
    async getPublicRooms(): Promise<{ rooms: RoomSummary[], latestCreatedAt?: number, unavailable?: boolean }> {
        return fetchPublicRoomsList();
    }

    /** Живий перелік публічних кімнат (див. `roomListService.ts`). */
    subscribeToPublicRooms(callback: (data: { rooms: RoomSummary[], latestCreatedAt?: number, unavailable?: boolean }) => void): Unsubscribe {
        return watchPublicRoomsList(callback);
    }

    async joinRoom(roomId: string, playerName: string): Promise<string> {
        logService.init(`[RoomService] joinRoom START. Room: ${roomId}`);
        let currentUser = authService.getCurrentUser();
        if (!currentUser) {
            logService.init("[RoomService] joinRoom: Not authenticated. Performing quick sign-in...");
            currentUser = await authService.signInAnonymously();
        }
        const playerId = currentUser.uid;
        try {
            // Незавершений вихід прибрав би людину з кімнати вже ПІСЛЯ нового входу.
            await roomPlayerService.flushPendingLeave();
            const roomData = await withRetry(() => roomFirestoreService.getRoomDoc(roomId), { attempts: 2, baseDelayMs: 300 });

            if (!roomData) throw new RoomError('Room not found', 'NOT_FOUND', { roomId });

            const existingSession = roomSessionService.getSession();

            if (existingSession.roomId === roomId && existingSession.playerId === playerId && roomData.players[existingSession.playerId]) {
                const otherPlayers = Object.values(roomData.players).filter(p => p.id !== existingSession.playerId);
                
                if (roomData.status !== 'waiting' && otherPlayers.length === 0) {
                     logService.init(`[RoomService] Reconnect aborted: Room is empty (only me left) and game started/finished.`);
                     roomSessionService.clearSession();
                     await roomPlayerService.leaveRoom(roomId, existingSession.playerId);
                     throw new AuthError('Game ended because all opponents left.', 'RECONNECT_ABORTED');
                }

                logService.init(`[RoomService] Reconnecting as existing player`);
                if (roomData.players[existingSession.playerId].name !== playerName) {
                    await roomFirestoreService.updateRoomDoc(roomId, {
                        [`players.${existingSession.playerId}.name`]: playerName,
                        ...activityStamp()
                    });
                }
                return existingSession.playerId;
            }

            if (Object.keys(roomData.players).length >= MAX_PLAYERS) throw new RoomError('Room is full', 'FULL');
            if (roomData.status === 'playing') throw new RoomError('Game already started', 'ALREADY_STARTED');
            // Правила пускають лише в кімнату, що чекає: решта — не «немає доступу».
            if (roomData.status !== 'waiting') throw new RoomError('Room is showing results', 'ROOM_FINISHED');

            const usedColors = Object.values(roomData.players).map(p => p.color);
            const playerColor = getRandomUnusedColor(usedColors);

            const newPlayer: OnlinePlayer = {
                id: playerId,
                name: playerName,
                color: playerColor,
                isReady: false,
                joinedAt: Date.now(),
                isOnline: true,
                isWatchingReplay: false
            };

            await roomFirestoreService.updateRoomDoc(roomId, {
                [`players.${playerId}`]: newPlayer,
                ...activityStamp()
            }, true);

            roomSessionService.saveSession(roomId, playerId);
            return playerId;
        } catch (error) {
            if (error instanceof RoomError || error instanceof AuthError) throw error;
            errorHandlerService.handle(error, { context: 'RoomService:JoinRoom' });
            throw error;
        }
    }

    async getRoom(roomId: string): Promise<Room | null> {
        /*
         * СПЕРШУ ВХІД — та сама причина, що в переліку кімнат: `allow get`
         * вимагає авторизованого, а анонімний вхід тут асинхронний. Без цього
         * рядка сторінка кімнати, відкрита з першої секунди (або з посилання),
         * читала кімнату без користувача й отримувала відмову — а далі
         * `roomData` лишалася порожньою, роль не визначалася, і ХОДИ МОВЧКИ НЕ
         * ПРАЦЮВАЛИ: `handlePlayerMove` виходить на `myPlayerIndex === -1` без
         * жодного повідомлення.
         */
        await authService.ensureUser();
        try {
            return await roomFirestoreService.getRoomDocSimple(roomId);
        } catch (error) {
            errorHandlerService.handle(error, { context: 'RoomService:GetRoom', showToast: false });
            return null;
        }
    }

    subscribeToRoom(roomId: string, callback: (room: Room | null) => void, onError?: (problem: NetProblem) => void): Unsubscribe {
        return roomFirestoreService.subscribeToRoom(
            roomId,
            (room) => {
                if (!room) logService.init(`[RoomService] Room ${roomId} deleted or not found`);
                callback(room);
            },
            (error) => {
                errorHandlerService.handle(error, { context: 'RoomService:SubscribeRoom', showToast: false });
                onError?.(classifyNetProblem(error, { fallbackKey: 'onlineMenu.errors.fetchFailed' }));
            }
        );
    }

    // --- Game Flow ---

    async startGame(roomId: string): Promise<void> {
        return startRoomGame(roomId);
    }

    async returnToLobby(roomId: string, playerId: string): Promise<void> {
        return returnPlayerToLobby(roomId, playerId);
    }

    async updateRoomSettings(roomId: string, settings: Partial<GameSettingsState> & { allowGuestSettings?: boolean }): Promise<void> {
        return updateRoomSettingsDoc(roomId, settings);
    }

    async renameRoom(roomId: string, newName: string): Promise<void> {
        await roomFirestoreService.updateRoomDoc(roomId, {
            name: newName,
            ...activityStamp()
        });
    }

    // --- Delegations ---

    getSession(): { roomId: string | null, playerId: string | null } {
        return roomSessionService.getSession();
    }

    clearSession(): void {
        roomSessionService.clearSession();
    }

    async updatePlayer(roomId: string, playerId: string, data: Partial<OnlinePlayer>): Promise<void> {
        return roomPlayerService.updatePlayer(roomId, playerId, data);
    }

    async toggleReady(roomId: string, playerId: string, isReady: boolean): Promise<void> {
        return roomPlayerService.toggleReady(roomId, playerId, isReady);
    }

    async setWatchingReplay(roomId: string, playerId: string, isWatching: boolean): Promise<void> {
        return roomPlayerService.setWatchingReplay(roomId, playerId, isWatching);
    }

    async leaveRoom(roomId: string, playerId: string): Promise<boolean> {
        return roomPlayerService.leaveRoom(roomId, playerId);
    }

    async sendMessage(roomId: string, senderId: string, senderName: string, text: string): Promise<void> {
        return chatService.sendMessage(roomId, senderId, senderName, text);
    }

    subscribeToChat(roomId: string, callback: (messages: ChatMessage[]) => void): Unsubscribe {
        return chatService.subscribeToChat(roomId, callback);
    }
}

export const roomService = new RoomService();
