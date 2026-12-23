import { logService } from '#lib/services/logService.svelte.ts';
import { boardState } from '#lib/stores/boardState.svelte.ts';
import { gameSettingsState } from '#lib/stores/gameSettingsState.svelte.ts';
import { gameEventBus } from '#lib/services/gameEventBus.ts';
import type { Player } from '#lib/models/player.ts';
import type { MatchLogGameStateSync } from '#lib/sync/MatchLogGameStateSync.ts';
import type { GameStateSyncEvent, SyncableGameState } from '#lib/sync/gameStateSync.interface.ts';
import type { OnlineGameEventManager } from './OnlineGameEventManager';
import type { Room } from '#lib/types/online.ts';
import { uiState } from '#lib/stores/uiState.svelte.ts';
import { createOnlinePlayers, orderOnlineSeats } from '#lib/utils/playerFactory.ts';
import { syncServerClock } from '#lib/services/serverClock.ts';
import { roomService } from '#lib/services/roomService.ts';
import { navigationService } from '#lib/services/navigationService.ts';
import { playerState } from '#lib/stores/playerState.svelte.ts';
import { scoreState } from '#lib/stores/scoreState.svelte.ts';
import { endGameService } from '#lib/services/endGameService.ts';
import { notificationService } from '#lib/services/notificationService.ts';
import type { OnlineMatchController } from './OnlineMatchController';
import type { OnlinePresenceManager } from './OnlinePresenceManager';

export function watchOnlineRoomUpdates(params: {
  roomId: string;
  myPlayerId: string;
  getAmIHost: () => boolean;
  setRoomAndHost: (room: Room, amIHost: boolean) => void;
  matchController: OnlineMatchController | null;
  presenceManager: OnlinePresenceManager | null;
}): () => void {
  return roomService.subscribeToRoom(params.roomId, (updatedRoom) => {
    if (!updatedRoom) {
      logService.GAME_MODE('[OnlineGameMode] Room deleted while playing.');
      if (!uiState.state.isGameOver) endGameService.endGame('modal.gameOverReasonOpponentsLeft');
      return;
    }

    const wasHost = params.getAmIHost();
    const amIHost = updatedRoom.hostId === params.myPlayerId;
    params.setRoomAndHost(updatedRoom, amIHost);
    if (wasHost !== amIHost) {
      logService.init(`[OnlineGameMode] Host role changed: ${wasHost} -> ${amIHost}`);
      uiState.update((s) => ({ ...s, amIHost }));
    }
    params.matchController?.checkForVictory(updatedRoom);
    params.presenceManager?.handleRoomUpdate(updatedRoom);
  });
}

export function dispatchOnlineSyncEvent(
  event: GameStateSyncEvent,
  roomData: Room | null,
  applyRemote: (s: SyncableGameState) => void
): void {
  if (event.type === 'state_updated') {
    applyRemote(event.state);
  } else if (event.type === 'player_left') {
    const remaining = roomData ? Object.values(roomData.players) : [];
    if (remaining.length > 1) notificationService.show({ type: 'warning', messageKey: 'onlineMenu.playerLeft' });
  } else if (event.type === 'connection_lost') {
    notificationService.show({ type: 'error', messageKey: 'onlineMenu.connectionLost' });
  }
}

export async function loadOnlineSessionAndRoom(optionRoomId?: string): Promise<{
  roomId: string;
  myPlayerId: string;
  roomData: Room;
} | null> {
  boardState.set(null);
  playerState.set(null);
  scoreState.set(null);
  gameEventBus.dispatch('GAME_RESET');

  const session = roomService.getSession();
  const roomId = optionRoomId || session.roomId;
  const myPlayerId = session.playerId;

  if (!roomId || !myPlayerId) {
    logService.error('[OnlineGameMode] Missing roomId or playerId. Cannot initialize.');
    return null;
  }

  const roomData = await roomService.getRoom(roomId);
  if (!roomData) {
    logService.error('[OnlineGameMode] Room data missing. Redirecting to menu.');
    navigationService.goTo('/online');
    return null;
  }
  // Відлік першого ж ходу вже мусить знати, котра година на сервері.
  await syncServerClock();
  return { roomId, myPlayerId, roomData };
}

export function resolveOnlineSeatIds(roomData: Room | null): string[] | undefined {
  if (!roomData) return undefined;
  return orderOnlineSeats(Object.values(roomData.players), roomData.hostId).map((p) => p.id);
}

export function resolveOnlinePlayersConfig(roomData: Room | null): Player[] {
  const configs = roomData
    ? createOnlinePlayers(Object.values(roomData.players), roomData.hostId)
    : createOnlinePlayers();
  logService.GAME_MODE(
    `[OnlineGameMode] Player configuration created (${roomData ? 'room' : 'default'}):`,
    configs.map((p) => ({ name: p.name, type: p.type, isComputer: p.isComputer }))
  );
  return configs;
}

export function resolveRoleAndApplyRoomSettings(
  roomData: Room,
  myPlayerId: string,
  setApplying: (v: boolean) => void
): { amIHost: boolean; myPlayerIndex: number; turnDuration: number | undefined } {
  const amIHost = roomData.hostId === myPlayerId;
  const seats = orderOnlineSeats(Object.values(roomData.players), roomData.hostId);
  const idx = seats.findIndex((p) => p.id === myPlayerId);
  const myPlayerIndex = idx >= 0 ? idx : -1;

  uiState.update((s) => ({
    ...s,
    amIHost,
    onlinePlayerIndex: myPlayerIndex,
    intendedGameType: 'online'
  }));
  logService.init(`[OnlineGameMode] Role determined. Host: ${amIHost}, Index: ${myPlayerIndex}`);

  let turnDuration: number | undefined;
  if (roomData.settings) {
    setApplying(true);
    gameSettingsState.updateSettings({
      ...roomData.settings,
      settingsLocked: roomData.settingsLocked
    });
    if (roomData.settings.turnDuration) turnDuration = roomData.settings.turnDuration;
    setApplying(false);
  }
  return { amIHost, myPlayerIndex, turnDuration };
}

export function applyOnlineLocalSpeechDefaults(): void {
  gameSettingsState.updateSettings({
    speechRate: 1.6,
    shortSpeech: true,
    speechFor: {
      player: false,
      computer: true,
      onlineMyMove: false,
      onlineOpponentMove: true
    }
  });
}

export async function initializeOnlineMatchSync(params: {
  stateSync: MatchLogGameStateSync;
  eventManager: OnlineGameEventManager;
  roomId: string;
  amIHost: boolean;
  newSize?: number;
  getPlayersConfiguration: () => Player[];
  getSeatIds: () => string[] | undefined;
  applyRemoteState: (state: SyncableGameState) => void;
  onSyncEvent: (event: GameStateSyncEvent) => void;
  setupSubscriptions: () => void;
  onStartTurn: () => void;
}): Promise<() => void> {
  await params.stateSync.initialize(params.roomId);
  const unsubscribeSync = params.stateSync.subscribe(params.onSyncEvent);

  const remoteState = await params.stateSync.pullState();
  if (remoteState) {
    logService.GAME_MODE('[OnlineGameMode] Партію відтворено з опису й журналу');
    params.applyRemoteState(remoteState);
  } else if (params.amIHost) {
    logService.GAME_MODE('[OnlineGameMode] Я господар. Починаю партію.');
    const playersConfig = params.getPlayersConfiguration();
    const finalSize = params.newSize || gameSettingsState.state.boardSize || 4;
    await params.stateSync.startMatch(playersConfig, finalSize, {
      playerIds: params.getSeatIds()
    });
  } else {
    logService.GAME_MODE('[OnlineGameMode] Я гість. Чекаю, доки господар почне партію.');
  }

  params.eventManager.setupSubscriptions();
  params.setupSubscriptions();
  applyOnlineLocalSpeechDefaults();
  gameEventBus.dispatch('GAME_INITIALIZED', { newSize: params.newSize });

  if (boardState.state) {
    setTimeout(() => {
      params.onStartTurn();
    }, 100);
  }

  return unsubscribeSync;
}
