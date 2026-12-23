import { BaseGameMode } from './BaseGameMode';
import type { Player } from '#lib/models/player.ts';
import { logService } from "#lib/services/logService.svelte.ts";
import { playerState } from '#lib/stores/playerState.svelte.ts';
import { uiState } from '#lib/stores/uiState.svelte.ts';
import { gameEventBus } from '#lib/services/gameEventBus.ts';
import type { GameStateSyncEvent, SyncableGameState } from '#lib/sync/gameStateSync.interface.ts';
import type { MatchLogGameStateSync } from '#lib/sync/MatchLogGameStateSync.ts';
import type { ScoreChangesData } from '#lib/types/gameMove.ts';
import type { MoveDirectionType } from '#lib/models/Piece.ts';
import { notificationService } from '#lib/services/notificationService.ts';
import { showMatchNotLoadedModal } from './online/matchNotLoadedModal';
import type { Room } from '#lib/types/online.ts';
import { endGameService } from '#lib/services/endGameService.ts';
import { networkStatsState } from '#lib/stores/networkStatsState.svelte.ts';
import type { GameStateReconciler } from './online/GameStateReconciler';
import type { OnlineMatchController } from './online/OnlineMatchController';
import type { OnlineGameEventManager } from './online/OnlineGameEventManager';
import type { OnlinePresenceManager } from './online/OnlinePresenceManager';
import {
  buildOnlineControllers,
  computeRemainingTurnSeconds,
  applyValidatedRemoteState,
  resolveInitiatorPlayerIndex,
  flushOnlineRoundScores,
  applyOnlineScoreDelta,
  submitOnlinePlayerMove
} from './online/onlineGameHelpers';
import { timeService } from '#lib/services/timeService.ts';
import { serverNow } from '#lib/services/serverClock.ts';
import {
  dispatchOnlineSyncEvent,
  initializeOnlineMatchSync,
  loadOnlineSessionAndRoom,
  resolveOnlinePlayersConfig,
  resolveOnlineSeatIds,
  resolveRoleAndApplyRoomSettings,
  watchOnlineRoomUpdates
} from './online/onlineGameSyncHelper';

export class OnlineGameMode extends BaseGameMode {
  /**
   * Синхронізація партії. Тип конкретний, а не `IGameStateSync`, бо журнал додає
   * дві операції, яких у «пхнути стан» не існує: почати партію (описом) і
   * дописати ХІД. Інтерфейс лишається там, де він і був швом — у контролерах.
   */
  private stateSync: MatchLogGameStateSync | null = null;
  private reconciler: GameStateReconciler | null = null;
  private matchController: OnlineMatchController | null = null;
  private eventManager: OnlineGameEventManager | null = null;
  private presenceManager: OnlinePresenceManager | null = null;

  private unsubscribeSync: (() => void) | null = null;
  private unsubscribeRoom: (() => void) | null = null;

  private roomId: string | null = null;
  private myPlayerId: string | null = null;
  private amIHost: boolean = false;
  private myPlayerIndex: number = -1;
  private isApplyingRemoteState: boolean = false;
  private isEndingGame: boolean = false;
  private isCleanedUp: boolean = false;
  private isSubmittingMove: boolean = false;
  private roomData: Room | null = null;
  private lastTurnStartedAt: number = 0;

  constructor() {
    super();
    this.turnDuration = 30;
  }

  async initialize(options: { newSize?: number; roomId?: string } = {}): Promise<void> {
    this.isEndingGame = false;
    this.isCleanedUp = false;
    if (import.meta.env.DEV) networkStatsState.startSession();

    const loaded = await loadOnlineSessionAndRoom(options.roomId);
    if (!loaded || this.isCleanedUp) return;

    this.roomId = loaded.roomId;
    this.myPlayerId = loaded.myPlayerId;
    this.roomData = loaded.roomData;

    this.determineRole();
    this.initializeControllers();
    this.startPresence();

    await this.syncInitialState(options.newSize);
  }

  private determineRole() {
    if (!this.roomData || !this.myPlayerId) return;
    const res = resolveRoleAndApplyRoomSettings(this.roomData, this.myPlayerId, (v) => { this.isApplyingRemoteState = v; });
    this.amIHost = res.amIHost;
    this.myPlayerIndex = res.myPlayerIndex;
    if (res.turnDuration) this.turnDuration = res.turnDuration;
  }

  private initializeControllers() {
    const controllers = buildOnlineControllers({
      roomId: this.roomId!,
      myPlayerId: this.myPlayerId!,
      isHost: () => this.amIHost,
      getPlayers: () => (this.roomData ? Object.values(this.roomData.players) : []),
      isApplyingRemoteState: () => this.isApplyingRemoteState,
      turnDuration: this.turnDuration,
      onGameEnd: (reason, initiatorId) => this.handleGameEnd(reason, initiatorId),
      onAllOpponentsLeft: () => {
        logService.GAME_MODE('[OnlineGameMode] Received onAllOpponentsLeft event. Ending game.');
        endGameService.endGame('modal.gameOverReasonOpponentsLeft');
      }
    });
    this.stateSync = controllers.stateSync;
    this.reconciler = controllers.reconciler;
    this.matchController = controllers.matchController;
    this.eventManager = controllers.eventManager;
    this.presenceManager = controllers.presenceManager;
  }

  private handleGameEnd(reason: string, initiatorId?: string) {
    if (this.isEndingGame) {
      logService.GAME_MODE(`[OnlineGameMode] handleGameEnd skipped: already ending. Reason: ${reason}`);
      return;
    }

    const specificPlayerIndex = resolveInitiatorPlayerIndex(this.roomData, initiatorId, this.stateSync);
    logService.GAME_MODE(`[OnlineGameMode] Ending game. Reason: ${reason}, Initiator: ${initiatorId}, Mapped Index: ${specificPlayerIndex}`);
    this.isEndingGame = true;
    gameEventBus.dispatch('GAME_RESET');
    endGameService.endGame(reason, null, specificPlayerIndex);
  }

  private setupSubscriptions() {
    this.unsubscribeRoom = watchOnlineRoomUpdates({
      roomId: this.roomId!,
      myPlayerId: this.myPlayerId!,
      getAmIHost: () => this.amIHost,
      setRoomAndHost: (room, host) => { this.roomData = room; this.amIHost = host; },
      matchController: this.matchController,
      presenceManager: this.presenceManager
    });
  }

  private startPresence() {
    this.presenceManager?.start();
  }

  private async syncInitialState(newSize?: number): Promise<void> {
    try {
      this.unsubscribeSync = await initializeOnlineMatchSync({
        stateSync: this.stateSync!,
        eventManager: this.eventManager!,
        roomId: this.roomId!,
        amIHost: this.amIHost,
        newSize,
        getPlayersConfiguration: () => this.getPlayersConfiguration(),
        getSeatIds: () => this.getSeatIds(),
        applyRemoteState: (s) => this.applyRemoteState(s),
        onSyncEvent: (e) => this.handleSyncEvent(e),
        setupSubscriptions: () => this.setupSubscriptions(),
        onStartTurn: () => this.startTurn()
      });
    } catch (error) {
      // Людина вже пішла зі сторінки: показувати нема кому й нема чого.
      if (this.isCleanedUp) return;
      logService.error('[OnlineGameMode] Initialization failed:', error);
      showMatchNotLoadedModal(() => void this.syncInitialState(newSize));
    }
  }

  cleanup(): void {
    this.isCleanedUp = true;
    if (this.presenceManager) this.presenceManager.stop();
    if (this.unsubscribeSync) this.unsubscribeSync();
    if (this.unsubscribeRoom) this.unsubscribeRoom();
    if (this.eventManager) this.eventManager.cleanup();
    if (this.stateSync) this.stateSync.cleanup();

    if (import.meta.env.DEV) {
      networkStatsState.stopSession();
    }

    super.cleanup();
    logService.GAME_MODE('[OnlineGameMode] Cleaned up');
  }

  async handlePlayerMove(direction: MoveDirectionType, distance: number, onEndCallback?: () => void): Promise<void> {
    const pState = playerState.state;
    if (!pState || this.myPlayerIndex === -1 || this.isEndingGame || uiState.state.isGameOver || this.isSubmittingMove) return;

    const currentPlayer = pState.players[pState.currentPlayerIndex];
    logService.GAME_MODE(`[OnlineGameMode.handlePlayerMove] Called: playerIndex=${pState.currentPlayerIndex}, playerName=${currentPlayer?.name}, playerType=${currentPlayer?.type}, myIndex=${this.myPlayerIndex}, direction=${direction}, distance=${distance}`);

    if (pState.currentPlayerIndex !== this.myPlayerIndex) {
      logService.GAME_MODE(`[OnlineGameMode] Move rejected: Not my turn. Local index: ${this.myPlayerIndex}, Current turn index: ${pState.currentPlayerIndex}, Player Type: ${currentPlayer?.type}`);
      notificationService.show({ type: 'warning', messageKey: 'gameControls.waitYourTurn' });
      return;
    }

    this.isSubmittingMove = true;
    try {
      if (!this.engine) this.initEngine();
      if (this.engine) {
        await submitOnlinePlayerMove({
          engine: this.engine,
          stateSync: this.stateSync,
          roomId: this.roomId,
          myPlayerId: this.myPlayerId,
          direction,
          distance,
          onMoveFailure: (reason, dir, dist) => this.onPlayerMoveFailure(reason, dir, dist),
          onEndCallback
        });
      }
    } finally {
      this.isSubmittingMove = false;
    }
  }

  async claimNoMoves(): Promise<void> {
    const pState = playerState.state;
    if (pState?.currentPlayerIndex !== this.myPlayerIndex) {
      notificationService.show({ type: 'warning', messageKey: 'gameControls.waitYourTurn' });
      return;
    }
    await super.claimNoMoves();
  }

  async handleNoMoves(playerType: 'human' | 'computer'): Promise<void> { await super.handleNoMoves(playerType); }

  /**
   * Підписи місць — `auth.uid` у тому самому порядку, що й склад.
   *
   * Хід підписано `auth.uid` (інакше правило `moves` його не пропустить), а в
   * складі лежать номери місць. Без цього списку перепрогін не має чим зіставити
   * одне з одним — і мовчки відкидає кожен хід.
   */
  private getSeatIds(): string[] | undefined { return resolveOnlineSeatIds(this.roomData); }

  getPlayersConfiguration(): Player[] { return resolveOnlinePlayersConfig(this.roomData); }

  protected async triggerComputerMove(): Promise<void> { logService.GAME_MODE('[OnlineGameMode] triggerComputerMove blocked.'); }

  getModeName(): 'training' | 'local' | 'timed' | 'online' | 'virtual-player' { return 'online'; }

  async voteToContinue(): Promise<void> { await this.matchController?.handleVote('continue'); }

  async voteToFinish(): Promise<void> {
    if (this.stateSync && this.myPlayerId) await this.stateSync.updateFinishRequest(this.myPlayerId, true);
  }

  async continueAfterNoMoves(): Promise<void> { await this.voteToContinue(); }

  protected startTurn(turnStartedAt: number = this.lastTurnStartedAt): void {
    const remaining = computeRemainingTurnSeconds(this.turnDuration, turnStartedAt);
    if (remaining > 0) {
      timeService.startTurnTimer(remaining, () => {
        endGameService.endGame('modal.gameOverReasonTimeUp');
      });
    }
  }

  protected async advanceToNextPlayer(): Promise<void> {
    const currentPlayerState = playerState.state;
    if (!currentPlayerState) return;
    const nextPlayerIndex = (currentPlayerState.currentPlayerIndex + 1) % currentPlayerState.players.length;

    logService.GAME_MODE(`[OnlineGameMode] Advancing turn: ${currentPlayerState.currentPlayerIndex} -> ${nextPlayerIndex}`);

    if (nextPlayerIndex === 0) {
      logService.GAME_MODE(`[OnlineGameMode] Round completed. Flushing round scores to fixed scores.`);
      flushOnlineRoundScores();
    }

    playerState.update(s => s ? { ...s, currentPlayerIndex: nextPlayerIndex } : null);
    this.lastTurnStartedAt = serverNow();
    this.startTurn(this.lastTurnStartedAt);
  }

  protected async applyScoreChanges(scoreChanges: ScoreChangesData): Promise<void> {
    applyOnlineScoreDelta(scoreChanges);
  }

  private applyRemoteState(remoteState: SyncableGameState): void {
    if (remoteState.updatedAt > 0) this.lastTurnStartedAt = remoteState.updatedAt;
    applyValidatedRemoteState({
      remoteState,
      reconciler: this.reconciler,
      stateSync: this.stateSync,
      matchController: this.matchController,
      myPlayerId: this.myPlayerId,
      myPlayerIndex: this.myPlayerIndex,
      setPlayerIndex: (idx) => { this.myPlayerIndex = idx; },
      setTurnDuration: (dur) => { this.turnDuration = dur; },
      setApplying: (v) => { this.isApplyingRemoteState = v; },
      onStartTurn: (ts) => this.startTurn(ts)
    });
  }

  private handleSyncEvent(event: GameStateSyncEvent): void {
    dispatchOnlineSyncEvent(event, this.roomData, (s) => this.applyRemoteState(s));
  }
}
