<script lang="ts">
  import { resolve } from "$app/paths";
  import { goto } from "$app/navigation";
  import { t } from "#lib/i18n/typedI18n.ts";
  import { modalStateRune } from "#lib/stores/modalState.svelte.ts";
  import { onMount } from "svelte";
  import { logService } from "#lib/services/logService.svelte.ts";
  import { gameSettingsState } from "#lib/stores/gameSettingsState.svelte.ts";
  import type { GameModePreset } from "#lib/stores/gameSettingsTypes.ts";
  import GameModeButton from "./game-modes/GameModeButton.svelte";
  import NotoEmoji from "./NotoEmoji.svelte";

  import { showGameInfoModal } from "#lib/utils/uiHelpers.ts";

  import { uiState } from "#lib/stores/uiState.svelte.ts";

  interface Props {
    extended?: boolean;
  }

  let { extended = true }: Props = $props();

  let buttonsNode: HTMLElement;

  async function handleOnlineGame() {
    logService.ui("Online Game selected from modal");
    uiState.update((s) => ({ ...s, intendedGameType: 'online' }));
    modalStateRune.closeModal();
    await goto(resolve(`online`));
  }

  function selectMode(mode: GameModePreset) {
    logService.ui(`Mode selected: ${mode}`);
    gameSettingsState.applyPreset(mode);
    
    // Встановлюємо тип гри для правильної маршрутизації в uiService
    const gameType = mode === 'timed' || mode === 'virtual-player-timed' ? 'timed' : 'virtual-player';

    uiState.update((s) => ({ ...s, intendedGameType: gameType }));

    if (mode === 'beginner') {
      showGameInfoModal();
    } else {
      modalStateRune.closeModal();
      goto(resolve(`game/virtual-player`));
    }
  }

  function handleLocalGame() {
    logService.ui("Local Game selected");
    uiState.update((s) => ({ ...s, intendedGameType: 'local' }));
    gameSettingsState.applyPreset('local');
    modalStateRune.closeModal();
    goto(resolve(`local-setup`));
  }

  onMount(() => {
    const firstButton = buttonsNode?.querySelector("button");
    if (firstButton) (firstButton as HTMLElement).focus();
  });
</script>

{#snippet globeIcon()}
  <NotoEmoji name="globe_showing_europe_africa" size="100%" />
{/snippet}

{#snippet chickIcon()}
  <NotoEmoji name="hatching_chick" size="100%" />
{/snippet}

{#snippet brainIcon()}
  <NotoEmoji name="brain" size="100%" />
{/snippet}

{#snippet fireIcon()}
  <NotoEmoji name="fire" size="100%" />
{/snippet}

{#snippet stopwatchIcon()}
  <NotoEmoji name="stopwatch" size="100%" />
{/snippet}

{#snippet usersIcon()}
  <NotoEmoji name="busts_in_silhouette" size="100%" />
{/snippet}

<div class="game-mode-buttons" bind:this={buttonsNode}>
  {#if extended}
    <GameModeButton
      text={$t("mainMenu.playOnline")}
      dataTestId="online-game-btn"
      onclick={handleOnlineGame}
      iconSnippet={globeIcon}
    />
    <div class="divider"></div>
  {/if}

  <GameModeButton
    text={$t("gameModes.beginner")}
    dataTestId="beginner-mode-btn"
    onclick={() => selectMode("beginner")}
    iconSnippet={chickIcon}
  />

  <GameModeButton
    text={$t("gameModes.experienced")}
    dataTestId="experienced-mode-btn"
    onclick={() => selectMode("experienced")}
    iconSnippet={brainIcon}
  />

  <GameModeButton
    text={$t("gameModes.pro")}
    dataTestId="pro-mode-btn"
    onclick={() => selectMode("pro")}
    iconSnippet={fireIcon}
  />

  {#if extended}
    <GameModeButton
      text={$t("mainMenu.timedGame")}
      dataTestId="timed-game-btn"
      onclick={() => selectMode("timed")}
      iconSnippet={stopwatchIcon}
    />

    <div class="divider"></div>

    <GameModeButton
      text={$t("mainMenu.localGame")}
      dataTestId="local-game-btn"
      onclick={handleLocalGame}
      iconSnippet={usersIcon}
    />
  {/if}
</div>

<style>
  .game-mode-buttons {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: 100%;
    max-width: 400px;
    margin: 0 auto;
    padding: 10px;
    container-type: inline-size;
  }

  .divider {
    height: 1px;
    background: var(--border-color, rgba(255, 255, 255, 0.15));
    opacity: 0.4;
    margin: 8px 0;
  }
</style>
