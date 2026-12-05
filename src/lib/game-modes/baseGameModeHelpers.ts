import { boardState } from '#lib/stores/boardState.svelte.ts';
import { playerState } from '#lib/stores/playerState.svelte.ts';
import { gameSettingsState } from '#lib/stores/gameSettingsState.svelte.ts';
import { uiState } from '#lib/stores/uiState.svelte.ts';
import { appSettingsState } from '#lib/stores/appSettingsState.svelte.ts';
import { sideEffectService } from '#lib/services/sideEffectService.ts';
import { gameEventBus } from '#lib/services/gameEventBus.ts';
import { endGameService } from '#lib/services/endGameService.ts';
import { Piece, type MoveDirectionType } from '../models/Piece';

export function speakPlayerMoveIfEnabled(
  direction: MoveDirectionType,
  distance: number,
  onEndCallback?: () => void
): void {
  const pState = playerState.state;
  const uState = uiState.state;
  if (!pState || !uState) return;

  const settings = gameSettingsState.state;
  const currentPlayer = pState.players[pState.currentPlayerIndex];
  let shouldSpeak = false;

  if (settings.speechEnabled) {
    if (uState.intendedGameType === 'online') {
      shouldSpeak =
        pState.currentPlayerIndex === uState.onlinePlayerIndex
          ? settings.speechFor.onlineMyMove
          : settings.speechFor.onlineOpponentMove;
    } else {
      shouldSpeak =
        (Boolean(currentPlayer?.isComputer) && settings.speechFor.computer) ||
        (!currentPlayer?.isComputer && settings.speechFor.player);
    }
  }

  if (shouldSpeak || onEndCallback) {
    sideEffectService.execute({
      type: 'speak_move',
      payload: {
        move: { direction, distance },
        lang: appSettingsState.state.language || 'uk',
        voiceURI: settings.selectedVoiceURI,
        onEndCallback,
        force: true
      }
    });
  }
}

export async function recordInvalidMoveAndEndGame(
  reason: string | undefined,
  direction: MoveDirectionType,
  distance: number
): Promise<void> {
  const bState = boardState.state;
  const pState = playerState.state;
  if (!bState || !pState || bState.playerRow === null || bState.playerCol === null) return;

  const piece = new Piece(bState.playerRow, bState.playerCol, bState.boardSize);
  const finalInvalidPosition = piece.calculateNewPosition(direction, distance);

  const finalMoveForAnimation = {
    player: pState.currentPlayerIndex + 1,
    direction,
    distance,
    to: finalInvalidPosition
  };

  boardState.update(s => {
    if (!s) return null;
    const updatedMoveHistory = [
      ...s.moveHistory,
      {
        pos: { row: finalInvalidPosition.row, col: finalInvalidPosition.col },
        blocked: [] as { row: number; col: number }[],
        visits: { ...s.cellVisitCounts },
        blockModeEnabled: gameSettingsState.state.blockModeEnabled
      }
    ];
    return {
      ...s,
      moveQueue: [...s.moveQueue, finalMoveForAnimation],
      moveHistory: updatedMoveHistory
    };
  });

  gameEventBus.dispatch('new_move_added', finalMoveForAnimation);

  if (reason === 'out_of_bounds') {
    await endGameService.endGame('modal.gameOverReasonOut');
  } else if (reason === 'blocked_cell') {
    await endGameService.endGame('modal.gameOverReasonBlocked');
  }
}
