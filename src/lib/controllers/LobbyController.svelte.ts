import { roomLobbyService } from '../services/room/roomLobbyService';
import { logService } from "../services/logService.svelte";
import { type OnlineRoom, OnlineRoomSchema, type OnlinePlayer } from '../schemas/onlineSchema';
import { authService } from '../services/authService';
import { storageService } from '../services/storage';
import { roomService } from '../services/roomService';
import { classifyNetProblem } from '../utils/netProblem';
import type { TranslationKey } from '../types/i18n';
import { goto } from '$app/navigation';
import { base } from '$app/paths';

/**
 * Стан і поведінка лобі.
 *
 * **SDK бази тут немає навмисно.** Це `.svelte.ts` — модуль із рунами, і Firebase
 * у ньому означав би мережевий шар, зрощений із реактивністю: не підмінити в
 * тесті, не винести, а кожен тест, що транзитивно тягне контролер, вимагав би
 * бойових ключів. Записи йдуть через `roomLobbyService`, читання — через
 * `roomService.subscribeToRoom` (SVELTE-CORE-v8 § 8.1, CLOUD-DATABASE-v8 § 10.4).
 */
export class LobbyController {
    private roomUnsubscribe: (() => void) | null = null;
    private currentRoomId: string | null = null;
    private isStarting = false;

    room = $state<OnlineRoom | null>(null);
    error = $state<string | null>(null);
    errorKey = $state<TranslationKey | null>(null);
    errorRetryable = $state(false);
    isLoading = $state(true);
    myPlayerId = $state<string | null>(null);

    get amIHost() { return this.room?.hostId === this.myPlayerId; }
    get myName() { return this.room?.players[this.myPlayerId || '']?.name || ''; }
    get myPlayer() { return this.room?.players[this.myPlayerId || '']; }
    get playersList(): OnlinePlayer[] { return Object.values(this.room?.players || {}); }
    get canEditSettings() {
        return (
            (this.amIHost || Boolean(this.room?.allowGuestSettings)) &&
            this.room?.status === 'waiting'
        );
    }

    private setProblemError(err: unknown, fallbackKey: TranslationKey) {
        const problem = classifyNetProblem(err, { fallbackKey });
        this.errorKey = problem.messageKey;
        this.error = problem.messageKey;
        this.errorRetryable = problem.retryable;
    }

    async initialize(roomId: string) {
        this.cleanup(); // Гарантоване очищення перед новим стартом
        logService.init(`[LobbyController] Initializing lobby for room: ${roomId}`);
        this.currentRoomId = roomId;
        this.isLoading = true;
        this.error = null;
        this.errorKey = null;
        this.errorRetryable = false;
        
        let currentUser = authService.getCurrentUser();
        
        // FIX: Якщо користувача ще немає, виконуємо вхід і відразу використовуємо результат
        if (!currentUser) {
            logService.init("[LobbyController] No user found, performing anonymous sign-in...");
            try {
                currentUser = await authService.signInAnonymously();
            } catch (e: unknown) {
                logService.error("[LobbyController] Auth failed:", e);
                this.setProblemError(e, 'common.errorOccurred');
                this.isLoading = false;
                return;
            }
        }

        this.myPlayerId = currentUser.uid;
        await this.joinRoom(roomId);
    }

    async retry() {
        if (!this.currentRoomId) return;
        await this.initialize(this.currentRoomId);
    }

    async joinRoom(roomId: string) {
        try {
            // Використовуємо RoomService для логіки приєднання (це забезпечить SSoT)
            const playerName = storageService.get("online_playerName") || 'Player';
            await roomService.joinRoom(roomId, playerName);

            // Підписуємося на оновлення кімнати через RoomService
            this.roomUnsubscribe = roomService.subscribeToRoom(
                roomId,
                (room) => {
                    if (room) {
                        const oldStatus = this.room?.status;
                        this.room = { ...room, id: roomId };
                        this.error = null;
                        this.errorKey = null;
                        this.errorRetryable = false;
                        
                        // АВТОМАТИЧНИЙ ПЕРЕХІД: Якщо статус змінився на 'playing', йдемо в гру
                        if (room.status === 'playing' && oldStatus !== 'playing') {
                            logService.init(`[LobbyController] Game started! Redirecting...`);
                            goto(`${base}/game/online?roomId=${roomId}&from=lobby`);
                        }
                    } else {
                        this.errorKey = 'onlineMenu.errors.roomNotFound';
                        this.error = this.errorKey;
                        this.errorRetryable = false;
                    }
                },
                (problem) => {
                    this.errorKey = problem.messageKey;
                    this.error = problem.messageKey;
                    this.errorRetryable = problem.retryable;
                    this.isLoading = false;
                }
            );

            this.isLoading = false;
        } catch (e: unknown) {
            logService.error("[LobbyController] Failed to join room:", e);
            this.setProblemError(e, 'onlineMenu.errors.joinFailed');
            this.isLoading = false;
        }
    }

    async toggleReady() {
        if (!this.room || !this.myPlayerId) return;
        const currentReady = this.room.players[this.myPlayerId]?.isReady || false;
        await roomLobbyService.setReady(this.room.id, this.myPlayerId, !currentReady);
    }

    async startGame() {
        if (!this.room || !this.amIHost || this.isStarting) return;
        this.isStarting = true;
        try {
            await roomLobbyService.setStatus(this.room.id, 'playing');
            // Навігація до гри відбудеться через onSnapshot або вручну
            goto(`${base}/game/online?roomId=${this.room.id}&from=lobby`);
        } finally {
            this.isStarting = false;
        }
    }

    async updateSetting(key: string, value: any) {
        if (!this.room || !this.canEditSettings) return;
        await roomLobbyService.setSetting(this.room.id, key, value);
    }

    async updateRoomSetting(key: string, value: any) {
        if (!this.room || !this.amIHost) return;
        await roomLobbyService.setRoomField(this.room.id, key, value);
    }

    async updatePlayer(data: Partial<OnlinePlayer>) {
        if (!this.room || !this.myPlayerId) return;
        await roomLobbyService.updatePlayer(this.room.id, this.myPlayerId, {
            ...this.myPlayer,
            ...data
        });
    }

    handleNavigation(to: any) {
        // Логіка обробки навігації
    }

    leave() {
        this.cleanup();
        goto(`${base}/online`);
    }

    cleanup() {
        if (this.roomUnsubscribe) {
            this.roomUnsubscribe();
            this.roomUnsubscribe = null;
        }
    }
}

export const lobbyController = new LobbyController();
