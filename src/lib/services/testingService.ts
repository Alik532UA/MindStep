// src/lib/services/testingService.ts

// НАВІЩО: Цей сервіс надає інструменти для скидання стану додатку під час E2E-тестування.
// Він гарантує, що кожен тест починається з чистого та передбачуваного стану,
// вирішуючи проблему "гонки станів" при паралельному виконанні тестів.

import { animationState } from '#lib/stores/animationState.svelte.ts';
import { appSettingsState } from '#lib/stores/appSettingsState.svelte.ts';
import { availableMovesState } from '#lib/stores/availableMovesState.svelte.ts';
import { boardState } from '#lib/stores/boardState.svelte.ts';
import { gameModeState, initialGameModeState } from '#lib/stores/gameModeState.svelte.ts';
import { gameOverState } from '#lib/stores/gameOverState.svelte.ts';
import { gameSettingsState } from '#lib/stores/gameSettingsState.svelte.ts';
import { gameState } from '#lib/stores/gameState.svelte.ts';
import { playerState } from '#lib/stores/playerState.svelte.ts';
import { scoreState } from '#lib/stores/scoreState.svelte.ts';
import { testModeState } from '#lib/stores/testModeState.svelte.ts';
import { timerState } from '#lib/stores/timerState.svelte.ts';
import { uiState } from '#lib/stores/uiState.svelte.ts';
import { uiEffectsState } from '#lib/stores/uiEffectsState.svelte.ts';
import { replayAutoPlayState } from '#lib/stores/replayAutoPlayState.svelte.ts';
import { initialUIState } from '#lib/types/uiState.ts';
import { defaultGameSettings } from '#lib/stores/gameSettingsDefaults.ts';

/**
 * Скидає всі стори до їхніх початкових значень та скасовує побічні ефекти.
 * Це ключова функція для забезпечення ізоляції тестів.
 */
export function resetAllStores() {
  // 1. Скасування активних побічних ефектів (таймери, інтервали)
  uiEffectsState.cancelAllEffects();
  replayAutoPlayState.cancelAllEffects();

  // 2. Скидання стану сторів (через руни)
  animationState.reset();
  appSettingsState.reset();
  availableMovesState.reset();
  boardState.reset();
  gameModeState.state = { ...initialGameModeState };
  gameOverState.resetGameOverState();
  gameSettingsState.state = { ...defaultGameSettings };
  gameState.reset();
  playerState.reset();
  scoreState.reset();
  testModeState.state = { 
    isEnabled: false, 
    startPositionMode: 'random', 
    manualStartPosition: null, 
    computerMoveMode: 'random', 
    manualComputerMove: { direction: null, distance: null } 
  };
  timerState.reset();
  uiState.reset();
}
