<script lang="ts">
  import { appSettingsState } from "#lib/stores/appSettingsState.svelte.ts";
  import { gameSettingsState } from "#lib/stores/gameSettingsState.svelte.ts";
  import { gameModeService } from "#lib/services/gameModeService.ts";
  import { userActionService } from "#lib/services/userActionService.ts";
  import { logService } from "#lib/services/logService.svelte.ts";
  import { onMount, onDestroy, type Snippet } from "svelte";
  import ModalManager from "#lib/components/ModalManager.svelte";
  import PlayerColorProvider from "#lib/components/PlayerColorProvider.svelte";
  import hotkeyService from "#lib/services/hotkeyService.ts";
  import { gameState } from "#lib/stores/gameState.svelte.ts";
  import { uiState } from "#lib/stores/uiState.svelte.ts";
  import { boardState } from '#lib/stores/boardState.svelte.ts';
  import { enableAllGameCheckboxesIfNeeded } from "#lib/utils/uiUtils.js";

  import {
    initializeGameHotkeys,
    cleanupGameHotkeys,
    registerGameAction,
  } from "#lib/services/gameHotkeyService.ts";
  import { testModeState } from "#lib/stores/testModeState.svelte.ts";
  import "#lib/services/commandService.ts";
  import { animationService } from "#lib/services/animationService.ts";
  import ErrorBoundary from "#lib/components/ErrorBoundary.svelte";
  import { urlSyncService } from "#lib/services/urlSyncService.ts";

  let { children }: { children: Snippet } = $props();

  // НАВІЩО: Синхронізуємо URL з налаштуваннями стору ТІЛЬКИ коли ми знаходимося 
  // в контексті гри. Це дозволяє Deep Linking працювати без циклів редиректів.
  $effect(() => {
    const settings = gameSettingsState.state;
    urlSyncService.updateUrlFromSettings(settings);
  });

  onDestroy(() => {
    logService.init("[game/+layout] onDestroy called.");
    logService.GAME_MODE(
      "Game layout is being destroyed, cleaning up game mode.",
    );
    const activeGameMode = gameModeService.getCurrentMode();
    if (activeGameMode) {
      activeGameMode.cleanup();
    }
    gameState.reset();
    uiState.reset();
    boardState.reset();
    hotkeyService.popContext();
    cleanupGameHotkeys();
  });

  onMount(() => {
    const bState = boardState.state;

    if (bState) {
      const moveHistory = bState.moveHistory;
      logService.init(
        `[GameLayout] onMount. moveHistory.length is ${moveHistory.length}.`,
      );
      if (moveHistory.length <= 1) {
        logService.init(
          "[GameLayout] onMount: Applying initial settings for new game.",
        );
        enableAllGameCheckboxesIfNeeded();
      }
    } else {
      logService.init(
        "[GameLayout] onMount: boardState is null (game not initialized yet). Skipping initial settings check.",
      );
    }

    hotkeyService.pushContext("game");
    initializeGameHotkeys();

    registerGameAction("auto-hide-board", () => {
      gameSettingsState.toggleAutoHideBoard();
    });
    registerGameAction("toggle-block-mode", () => {
      gameSettingsState.toggleBlockMode();
    });
    registerGameAction("toggle-board", () => {
      gameSettingsState.toggleShowBoard();
    });
    registerGameAction("increase-board", () => {
      const currentSize = gameSettingsState.state.boardSize;
      if (currentSize < 9) {
        userActionService.changeBoardSize(currentSize + 1);
      }
    });
    registerGameAction("decrease-board", () => {
      const currentSize = gameSettingsState.state.boardSize;
      if (currentSize > 2) {
        userActionService.changeBoardSize(currentSize - 1);
      }
    });
    registerGameAction("toggle-speech", () => {
      gameSettingsState.toggleSpeech();
    });

    if (import.meta.env.DEV || testModeState.state.isEnabled) {
      window.userActionService = userActionService;
      window.gameModeService = gameModeService;
      window.appSettingsState = appSettingsState;
      window.gameSettingsState = gameSettingsState;
    }
    animationService.initialize();

    return () => {
      animationService.destroy();
    };
  });
</script>

<!-- FIX: Додано data-testid для головного контейнера ігрової сторінки -->
<div class="game-layout-container" data-testid="game-page-container">
  <ErrorBoundary>
    {@render children()}
  </ErrorBoundary>
</div>

<ModalManager />
<PlayerColorProvider />

<style>
  .game-layout-container {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding-bottom: 24px;
  }
</style>
