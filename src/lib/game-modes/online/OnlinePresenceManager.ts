import { roomPlayerService } from "#lib/services/room/roomPlayerService.ts";
import { isHostGone, nextHostId, secondsUntilHostGone } from "#lib/services/room/hostTakeover.ts";
import { presenceService } from "#lib/services/presenceService.ts";
import { logService } from "#lib/services/logService.svelte.ts";
import type { OnlinePlayer, Room } from "#lib/types/online.ts";
import { modalStateRune } from '#lib/stores/modalState.svelte.ts';
import { timeService } from '#lib/services/timeService.ts';
import ReconnectionModal from '#lib/components/modals/ReconnectionModal.svelte';
import { reconnectionState } from '#lib/stores/reconnectionState.svelte.ts';
import { uiState } from '#lib/stores/uiState.svelte.ts';
import { gameOverState } from '#lib/stores/gameOverState.svelte.ts';
import { isMatchFinished } from './matchFinished';
import { ensureNumber } from "#lib/utils/timeUtils.ts";
import { bindOnlineRecovery } from "#lib/utils/onlineRecovery.ts";

type DisconnectHandler = (playerId: string, disconnectStartedAt: number) => void;
type ReconnectHandler = (playerId: string) => void;

interface PresenceConfig {
    roomId: string;
    myPlayerId: string;
    isHost: () => boolean;
    getPlayers: () => OnlinePlayer[];
    onAllOpponentsLeft?: () => void;
}

export class OnlinePresenceManager {
    private heartbeatInterval: ReturnType<typeof setInterval> | null = null;
    private monitorInterval: ReturnType<typeof setInterval> | null = null;
    private unsubscribeFromRtdb: (() => void) | null = null;
    /**
     * Відписка від `.info/connected`.
     *
     * Окрема від `unsubscribeFromRtdb`: це два різні слухачі — один стежить за
     * власним зʼєднанням, другий за статусами всіх у кімнаті. Доти перший не
     * знімався взагалі й накопичувався з кожним входом у гру.
     */
    private unsubscribeFromConnection: (() => void) | null = null;
    private unsubscribeFromStore: (() => void) | null = null;
    private unsubscribeFromBrowserRecovery: (() => void) | null = null;
    private rtStatuses: Record<string, { state: string, last_changed: number }> = {};
    private playerNamesCache: Record<string, string> = {};
    private room: Room | null = null;
    private takeoverInterval: ReturnType<typeof setInterval> | null = null;

    private readonly HEARTBEAT_MS = 5000;
    private readonly MONITOR_MS = 2000;
    private readonly DISCONNECT_THRESHOLD_MS = 60000;
    private readonly KICK_TIMEOUT_MS = 30000;
    private readonly PRESENCE_GRACE_PERIOD_MS = 4000;
    private readonly startedAt: number = Date.now();

    public onPlayerDisconnect: DisconnectHandler | null = null;
    public onPlayerReconnect: ReconnectHandler | null = null;

    constructor(private config: PresenceConfig) {
        this.startedAt = Date.now();
        reconnectionState.init(config.roomId, config.myPlayerId);

        this.unsubscribeFromStore = reconnectionState.subscribe(state => {
            const currentModal = modalStateRune.state;
            const hasPlayers = state.players.length > 0;
            const isReconnectionModalOpen = currentModal.isOpen && currentModal.dataTestId === 'reconnection-modal';
            /*
             * ПАРТІЯ ЗАВЕРШЕНА — ЦЕ ДВА ДЖЕРЕЛА, А НЕ ОДНЕ.
             *
             * Скарга автора: один гравець натиснув «Грати ще раз», а другий побачив,
             * ніби суперник на мить пропав і повернувся, вікно результатів зникло, і
             * далі він стояв на екрані гри, у якій уже не можна грати.
             *
             * Ось звідки це бралося. Той, хто натиснув, іде в лобі — його присутності
             * в грі більше немає. Сторож нижче на це відкриває вікно перепідключення
             * через `showModal`, а воно ВИТІСНЯЄ те, що стояло: захист «не закривати
             * вікно результатів» у `GameStateReconciler` тут не спрацьовує, бо ніхто
             * нічого не закривав.
             *
             * Не спрацьовував і цей сторож, хоч і мусив: він питав лише
             * `uiState.isGameOver`, а це прапорець, який реконсилятор перемикає з
             * СИГНАЛУ З МЕРЕЖІ — щойно спільна ознака «партія завершена» зникає з
             * бази (а перезапуск її й чистить), у другого гравця локально стає
             * «партія триває».
             *
             * Тому питаємо ще й `gameOverState`: це МІЙ результат, він не залежить від
             * того, що зробив сусід зі своєю кімнатою. Плюс сам факт відкритого вікна
             * результатів — на випадок, коли стан уже скинули, а вікно ще стоїть.
             */
            const isGameOver = isMatchFinished({
                uiOver: uiState.state.isGameOver,
                resultsOver: gameOverState.state.isGameOver,
                openModalTestId: currentModal.isOpen ? currentModal.dataTestId : null
            });

            if (isGameOver) {
                if (isReconnectionModalOpen) {
                    logService.presence(`[Presence] Game Over. Closing ReconnectionModal.`);
                    modalStateRune.closeModal();
                    timeService.resumeTurnTimer();
                }
                return;
            }

            if (hasPlayers && !isReconnectionModalOpen) {
                logService.presence(`[Presence] Players disconnected (${state.players.length}). Opening modal.`);
                timeService.pauseTurnTimer();
                modalStateRune.showModal({
                    component: ReconnectionModal,
                    variant: 'menu',
                    dataTestId: 'reconnection-modal',
                    props: {},
                    closable: false,
                    closeOnOverlayClick: false
                });
            } else if (!hasPlayers && isReconnectionModalOpen) {
                logService.presence(`[Presence] All players returned. Closing modal.`);
                modalStateRune.closeModal();
                timeService.resumeTurnTimer();
            }
        });
    }

    public start(): void {
        logService.presence(`[Presence] Starting... Grace period: ${this.PRESENCE_GRACE_PERIOD_MS}ms`);
        this.heartbeatInterval = setInterval(() => this.sendHeartbeatPulse(), this.HEARTBEAT_MS);
        this.sendHeartbeatPulse();
        this.startRealtimePresence();
        this.unsubscribeFromBrowserRecovery = bindOnlineRecovery(() => this.sendHeartbeatPulse());
        this.ensureMonitoringState();
    }

    public stop(): void {
        logService.presence('[Presence] Stopping...');
        if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
        if (this.monitorInterval) clearInterval(this.monitorInterval);
        this.heartbeatInterval = null;
        this.monitorInterval = null;
        if (this.takeoverInterval) clearInterval(this.takeoverInterval);
        this.takeoverInterval = null;
        [this.unsubscribeFromRtdb, this.unsubscribeFromConnection, this.unsubscribeFromStore, this.unsubscribeFromBrowserRecovery].forEach((fn) => fn?.());
        this.unsubscribeFromRtdb = null;
        this.unsubscribeFromConnection = null;
        this.unsubscribeFromStore = null;
        this.unsubscribeFromBrowserRecovery = null;
        reconnectionState.reset();
        presenceService.setOffline(this.config.roomId, this.config.myPlayerId).catch(() => {});
    }

    private startRealtimePresence(): void {
        this.unsubscribeFromConnection = presenceService.trackPresence(
            this.config.roomId,
            this.config.myPlayerId
        );
        this.unsubscribeFromRtdb = presenceService.subscribeToRoomPresence(
            this.config.roomId,
            (statuses) => {
                this.rtStatuses = statuses;
                const timeSinceStart = Date.now() - this.startedAt;
                if (timeSinceStart < this.PRESENCE_GRACE_PERIOD_MS) return;

                Object.entries(statuses).forEach(([playerId, status]) => {
                    if (playerId !== this.config.myPlayerId) {
                        if (status.state === 'offline') {
                            this.triggerDisconnect(playerId);
                        } else if (status.state === 'online') {
                            this.triggerReconnect(playerId);
                        }
                    }
                });
            }
        );
    }

    private triggerDisconnect(playerId: string): void {
        const players = this.config.getPlayers();
        const player = players.find(p => p.id === playerId);

        let playerName: string;
        if (player) {
            playerName = player.name;
            this.playerNamesCache[playerId] = playerName;
        } else if (this.playerNamesCache[playerId]) {
            playerName = this.playerNamesCache[playerId];
        } else {
            return;
        }

        logService.presence(`[Presence] Player ${playerName} disconnected. Adding to reconnectionState.`);
        const isHost = this.room?.hostId === playerId;
        // Господаря правила дають замінити лише після двох хвилин мовчання, тож і
        // відлік на екрані показує саме цей час, а не п'ятнадцять секунд.
        const wait = isHost && this.room ? secondsUntilHostGone(this.room) : 0;
        reconnectionState.addPlayer({ id: playerId, name: playerName, isHost }, Math.max(15, wait));
    }

    private triggerReconnect(playerId: string): void {
        reconnectionState.removePlayer(playerId);
    }

    public handleRoomUpdate(room: Room): void {
        this.room = room;
        // Міграція хоста може статися між або під час матчів: оновлюємо сторож одразу.
        this.ensureMonitoringState();
        if (room.status !== 'playing') return;

        const timeSinceStart = Date.now() - this.startedAt;
        if (timeSinceStart < this.PRESENCE_GRACE_PERIOD_MS) return;

        const players = Object.values(room.players);
        const currentPlayerIds = new Set(players.map(p => p.id));

        players.forEach(p => {
            if (p.id !== this.config.myPlayerId) {
                this.playerNamesCache[p.id] = p.name;
            }
        });

        players.forEach(p => {
            if (p.id === this.config.myPlayerId) return;

            const rtStatus = this.rtStatuses[p.id];
            const isRtOnline = rtStatus && rtStatus.state === 'online';
            const isRtOffline = rtStatus && rtStatus.state === 'offline';

            if (p.isDisconnected) {
                if (!isRtOnline) {
                    this.triggerDisconnect(p.id);
                } else {
                    this.triggerReconnect(p.id);
                }
            } else if (isRtOffline) {
                // Якщо впав сам хост, у Firestore його isDisconnected може лишатися false:
                // не даємо черговому snapshot-у стерти офлайн-сигнал RTDB.
                this.triggerDisconnect(p.id);
            } else {
                this.triggerReconnect(p.id);
            }
        });

        const state = reconnectionState.state;
        state.players.forEach(p => {
            if (!currentPlayerIds.has(p.id)) {
                reconnectionState.removePlayer(p.id);
                delete this.playerNamesCache[p.id];
            }
        });
    }

    private sendHeartbeatPulse(): void {
        if (!this.heartbeatInterval) return;
        void roomPlayerService.sendHeartbeat(this.config.roomId, this.config.myPlayerId).catch((e: unknown) => {
            const err = e as { code?: string; message?: string };
            if (err?.code === 'not-found' || err?.message?.includes('No document to update')) this.stop();
        });
    }

    private ensureMonitoringState(): void {
        if (this.config.isHost()) {
            if (!this.monitorInterval) this.startMonitoring();
        } else if (this.monitorInterval) {
            clearInterval(this.monitorInterval);
            this.monitorInterval = null;
        }
        this.takeoverInterval ??= setInterval(() => void this.replaceGoneHost(), this.HEARTBEAT_MS);
    }

    /** Господар зник посеред партії — його місце займає хтось один із решти. */
    private async replaceGoneHost(): Promise<void> {
        const { room } = this;
        const me = this.config.myPlayerId;
        if (!room || this.config.isHost() || !isHostGone(room)) return;
        if (this.rtStatuses[room.hostId]?.state === 'online') return;
        if (nextHostId(room, me, this.DISCONNECT_THRESHOLD_MS) !== me) return;
        await roomPlayerService.takeOverRoom(this.config.roomId, me);
    }

    private async tryPresenceAction(label: string, action: () => Promise<unknown>): Promise<void> {
        try {
            await action();
        } catch (e) {
            // Мережевий збій тут очікуваний (гравець саме й відпадає), тому warn, а не error.
            logService.warn(`[Presence] ${label}`, e);
        }
    }

    private startMonitoring(): void {
        if (!this.config.isHost()) return;
        this.monitorInterval = setInterval(async () => {
            if (!this.config.isHost() || Date.now() - this.startedAt < this.PRESENCE_GRACE_PERIOD_MS) return;
            const now = Date.now();
            for (const player of this.config.getPlayers()) {
                if (player.id === this.config.myPlayerId) continue;
                const timeSinceSeen = now - ensureNumber(player.lastSeen || player.joinedAt);
                const rtStatus = this.rtStatuses[player.id];
                const isRtOffline = rtStatus?.state === 'offline';
                const isRtOnline = rtStatus?.state === 'online';

                if (!player.isDisconnected) {
                    if (!isRtOnline && (isRtOffline || timeSinceSeen > this.DISCONNECT_THRESHOLD_MS)) {
                        await this.tryPresenceAction('не вдалося позначити гравця відключеним', () =>
                            roomPlayerService.updatePlayer(this.config.roomId, player.id, { isDisconnected: true, disconnectStartedAt: now })
                        );
                    }
                } else if (isRtOnline || timeSinceSeen < this.DISCONNECT_THRESHOLD_MS / 2) {
                    await this.tryPresenceAction('не вдалося позначити гравця онлайн', () =>
                        roomPlayerService.updatePlayer(this.config.roomId, player.id, { isDisconnected: false, disconnectStartedAt: undefined })
                    );
                } else if (player.disconnectStartedAt && now - ensureNumber(player.disconnectStartedAt) > this.KICK_TIMEOUT_MS) {
                    await this.tryPresenceAction('не вдалося виключити гравця з кімнати', () =>
                        roomPlayerService.leaveRoom(this.config.roomId, player.id)
                    );
                }
            }
        }, this.MONITOR_MS);
    }
}
