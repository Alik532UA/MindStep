import type { Player } from '#lib/models/player.ts';
import type { Room } from '#lib/types/online.ts';
import type { SyncableGameState } from '#lib/sync/gameStateSync.interface.ts';
import type { ScoreChangesData } from '#lib/types/gameMove.ts';
import type { GameEngine } from '#lib/logic/GameEngine.ts';
import type { MoveDirectionType } from '#lib/models/Piece.ts';
import { logService } from '#lib/services/logService.svelte.ts';
import { boardState } from '#lib/stores/boardState.svelte.ts';
import { playerState } from '#lib/stores/playerState.svelte.ts';
import { scoreState } from '#lib/stores/scoreState.svelte.ts';
import { uiState } from '#lib/stores/uiState.svelte.ts';
import { gameSettingsState } from '#lib/stores/gameSettingsState.svelte.ts';
import { notificationService } from '#lib/services/notificationService.ts';
import { roomPlayerService } from '#lib/services/room/roomPlayerService.ts';
import { serverNow } from '#lib/services/serverClock.ts';
import { orderOnlineSeats } from '#lib/utils/playerFactory.ts';
import { classifyNetProblem } from '#lib/utils/netProblem.ts';
import { BoardStateSchema, PlayerStateSchema, ScoreStateSchema } from '#lib/schemas/gameStateSchema.ts';
import { createMatchLogGameStateSync, type MatchLogGameStateSync } from '#lib/sync/MatchLogGameStateSync.ts';
import { modalStateRune } from '#lib/stores/modalState.svelte.ts';
import { GameStateReconciler } from './GameStateReconciler';
import { OnlineMatchController } from './OnlineMatchController';
import { OnlineGameEventManager } from './OnlineGameEventManager';
import { OnlinePresenceManager } from './OnlinePresenceManager';

export function buildOnlineControllers(params: {
  roomId: string;
  myPlayerId: string;
  isHost: () => boolean;
  getPlayers: () => Room['players'][string][];
  isApplyingRemoteState: () => boolean;
  turnDuration: number;
  onGameEnd: (reason: string, initiatorId?: string) => void;
  onAllOpponentsLeft: () => void;
}) {
  const stateSync = createMatchLogGameStateSync(params.myPlayerId);
  const reconciler = new GameStateReconciler(params.myPlayerId);
  const matchController = new OnlineMatchController(
    params.roomId,
    params.myPlayerId,
    params.isHost(),
    stateSync,
    params.onGameEnd
  );
  const eventManager = new OnlineGameEventManager(
    params.roomId,
    params.myPlayerId,
    matchController,
    {
      onSyncState: (overrides: Partial<SyncableGameState>) => void stateSync.patchState(overrides ?? {}),
      onSyncSettings: () => void stateSync.patchState({ settings: gameSettingsState.state }),
      onPatchState: (updates: Partial<SyncableGameState>) => void stateSync.patchState(updates),
      isApplyingRemoteState: params.isApplyingRemoteState
    },
    params.turnDuration
  );
  const presenceManager = new OnlinePresenceManager({
    roomId: params.roomId,
    myPlayerId: params.myPlayerId,
    isHost: params.isHost,
    getPlayers: params.getPlayers,
    onAllOpponentsLeft: params.onAllOpponentsLeft
  });
  return { stateSync, reconciler, matchController, eventManager, presenceManager };
}

export function validateAndNormalizeRemoteState(remoteState: SyncableGameState): boolean {
  if (!remoteState.boardState || !remoteState.playerState || !remoteState.scoreState) {
    logService.GAME_MODE('[OnlineGameMode] Received incomplete remote state. Skipping application.');
    return false;
  }

  const boardVal = BoardStateSchema.safeParse(remoteState.boardState);
  const playerVal = PlayerStateSchema.safeParse(remoteState.playerState);
  const scoreVal = ScoreStateSchema.safeParse(remoteState.scoreState);

  if (!boardVal.success || !playerVal.success || !scoreVal.success) {
    logService.error('[OnlineGameMode] Remote state validation failed!', {
      board: !boardVal.success ? boardVal.error.issues : null,
      player: !playerVal.success ? playerVal.error.issues : null,
      score: !scoreVal.success ? scoreVal.error.issues : null
    });
    notificationService.show({ type: 'error', messageKey: 'onlineMenu.errors.matchNotLoaded' });
    return false;
  }

  if (remoteState.playerState.players) {
    remoteState.playerState.players = remoteState.playerState.players.map((p: Player) => ({
      ...p,
      type: 'human',
      isComputer: false
    }));
  }
  return true;
}

/** `turnStartedAt` поставив сервер, тож і «зараз» тут серверне. */
export function computeRemainingTurnSeconds(
  turnDuration: number,
  turnStartedAt?: number,
  nowMs: number = serverNow()
): number {
  if (turnDuration <= 0) return 0;
  if (!turnStartedAt || turnStartedAt <= 0) return turnDuration;
  const elapsedSec = Math.max(0, Math.floor((nowMs - turnStartedAt) / 1000));
  return Math.max(1, turnDuration - elapsedSec);
}

export function applyValidatedRemoteState(params: {
  remoteState: SyncableGameState;
  reconciler: GameStateReconciler | null;
  stateSync: MatchLogGameStateSync | null;
  matchController: OnlineMatchController | null;
  myPlayerId: string | null;
  myPlayerIndex: number;
  setPlayerIndex: (idx: number) => void;
  setTurnDuration: (dur: number) => void;
  setApplying: (applying: boolean) => void;
  onStartTurn: (turnStartedAt?: number) => void;
}): void {
  const { remoteState } = params;
  if (!validateAndNormalizeRemoteState(remoteState)) return;

  params.setApplying(true);
  const previousPlayerIndex = playerState.state?.currentPlayerIndex;

  params.reconciler?.apply(remoteState);

  const authoritativeSeat = params.myPlayerId ? params.stateSync?.getPlayerSeatIndex(params.myPlayerId) : null;
  if (authoritativeSeat !== null && authoritativeSeat !== undefined && authoritativeSeat !== params.myPlayerIndex) {
    params.setPlayerIndex(authoritativeSeat);
    uiState.update((s) => ({ ...s, onlinePlayerIndex: authoritativeSeat }));
  }

  params.matchController?.checkVotes(remoteState);
  if (remoteState.settings?.turnDuration) params.setTurnDuration(remoteState.settings.turnDuration);

  const newPlayerIndex = remoteState.playerState.currentPlayerIndex;
  if (previousPlayerIndex !== newPlayerIndex && !uiState.state.isGameOver && !modalStateRune.state.isOpen) {
    logService.GAME_MODE(`[OnlineGameMode] Turn changed (${previousPlayerIndex} -> ${newPlayerIndex}). Restarting timer.`);
    params.onStartTurn(remoteState.updatedAt);
  }
  params.setApplying(false);
}

/**
 * Місце гравця за його `uid`. Головний тут опис партії: склад кімнати змінюється,
 * щойно хтось вийшов або став господарем, а місця в партії — ні.
 */
export function resolveInitiatorPlayerIndex(
  roomData: Room | null,
  initiatorId?: string,
  match?: Pick<MatchLogGameStateSync, 'getPlayerSeatIndex'> | null
): number | undefined {
  if (!initiatorId) return undefined;
  const roomSeats = roomData ? orderOnlineSeats(Object.values(roomData.players), roomData.hostId) : [];
  const seat = match?.getPlayerSeatIndex(initiatorId) ?? roomSeats.findIndex((p) => p.id === initiatorId);
  return seat >= 0 ? seat : undefined;
}

export function flushOnlineRoundScores(): void {
  playerState.update(s => {
    if (!s) return null;
    const newPlayers = s.players.map(p => ({
      ...p,
      score: p.score + (p.roundScore || 0),
      roundScore: 0
    }));
    logService.score('[OnlineGameMode] Flushed round scores.', newPlayers.map(p => ({ name: p.name, score: p.score })));
    return { ...s, players: newPlayers };
  });
}

export function applyOnlineScoreDelta(scoreChanges: ScoreChangesData): void {
  const { bonusPoints, penaltyPoints } = scoreChanges;
  const pState = playerState.state;
  if (!pState) return;

  playerState.update(s => {
    if (!s) return null;
    const newPlayers = [...s.players];
    const playerToUpdate = { ...newPlayers[s.currentPlayerIndex] };
    const moveScore = bonusPoints - penaltyPoints;
    playerToUpdate.roundScore = (playerToUpdate.roundScore || 0) + moveScore;
    newPlayers[s.currentPlayerIndex] = playerToUpdate;
    return { ...s, players: newPlayers };
  });
}

export async function submitOnlinePlayerMove(params: {
  engine: GameEngine;
  stateSync: MatchLogGameStateSync | null;
  roomId: string | null;
  myPlayerId: string | null;
  direction: MoveDirectionType;
  distance: number;
  onMoveFailure: (reason: string | undefined, dir: MoveDirectionType, dist: number) => Promise<void>;
  onEndCallback?: () => void;
}): Promise<void> {
  const pState = playerState.state;
  const bState = boardState.state;
  const sState = scoreState.state;
  const uState = uiState.state;
  if (!pState) return;

  try {
    if (bState && sState && uState && bState.playerRow !== null) {
      params.engine.updateSettings(gameSettingsState.state);
      const probe = params.engine.performMove({ ...bState, ...pState, ...sState, ...uState }, params.direction, params.distance, pState.currentPlayerIndex, 'online');
      if (!probe.success) {
        logService.GAME_MODE(`[OnlineGameMode] Хід неможливий (${probe.reason}) — партія завершується`);
        await params.onMoveFailure(probe.reason, params.direction, params.distance);
        params.onEndCallback?.();
        return;
      }
    }

    const accepted = await params.stateSync?.appendMove(params.direction, params.distance);
    if (accepted === false) {
      logService.GAME_MODE('[OnlineGameMode] Хід не зараховано: номер уже зайнято');
      notificationService.show({ type: 'warning', messageKey: 'onlineMenu.moveTaken' });
    }
    params.onEndCallback?.();

    if (params.roomId && params.myPlayerId) {
      roomPlayerService.sendHeartbeat(params.roomId, params.myPlayerId).catch(() => {});
    }
  } catch (error) {
    logService.error('[OnlineGameMode] Move submission failed:', error);
    notificationService.show({ type: 'error', messageKey: classifyNetProblem(error, { fallbackKey: 'onlineMenu.connectionLost' }).messageKey });
    params.onEndCallback?.();
  }
}
