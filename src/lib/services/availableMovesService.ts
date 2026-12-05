// src/lib/services/availableMovesService.ts
import { boardState, type BoardState } from '#lib/stores/boardState.svelte.ts';
import { gameSettingsState } from '#lib/stores/gameSettingsState.svelte.ts';
import { availableMovesState } from '#lib/stores/availableMovesState.svelte.ts';
import { logService } from "#lib/services/logService.svelte.ts";
import { playerState, type PlayerState } from '#lib/stores/playerState.svelte.ts';
import { calculateAvailableMoves as calculateMovesLogic, type MoveCalculationSettings } from '../logic/availableMovesLogic';

/**
 * Обертка над чистою логікою для зручного використання в UI.
 */
export function calculateAvailableMoves(bState: BoardState | null, pState: PlayerState | null, settings: MoveCalculationSettings) {
  if (!bState || !pState) return [];
  
  return calculateMovesLogic({
    playerRow: bState.playerRow,
    playerCol: bState.playerCol,
    boardSize: bState.boardSize,
    cellVisitCounts: bState.cellVisitCounts,
    moveHistory: bState.moveHistory,
    players: pState.players,
    currentPlayerIndex: pState.currentPlayerIndex,
    settings: settings
  });
}

export const availableMovesService = {
  updateAvailableMoves() {
    const bState = boardState.state;
    const pState = playerState.state;
    const settings = gameSettingsState.state;

    logService.logicAvailability(`[availableMovesService] updateAvailableMoves called. BoardState present: ${!!bState}, PlayerState present: ${!!pState}`);

    if (!bState || !pState) {
      availableMovesState.state = [];
      return;
    }
    
    const moves = calculateAvailableMoves(bState, pState, settings);
    availableMovesState.state = moves;
  },
  getAvailableMoves: () => availableMovesState.state
};
