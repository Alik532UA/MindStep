<script lang="ts">
  import { t } from "#lib/i18n/typedI18n.ts";
  import StyledButton from "#lib/components/ui/StyledButton.svelte";

  interface Props {
    mode?: "game-over" | "no-moves";
    onPlayAgain?: () => void;
    onWatchReplay?: () => void;
    onMainMenu?: () => void;
    onLeaveLobby?: () => void;
    onContinue?: () => void;
    onFinish?: () => void;
    continueText?: string;
    finishText?: string;
  }

  let {
    mode = "game-over",
    onPlayAgain,
    onWatchReplay,
    onMainMenu,
    onLeaveLobby,
    onContinue,
    onFinish,
    continueText,
    finishText
  }: Props = $props();
</script>

<div class="actions-column">
  {#if mode === "no-moves"}
    {#if onContinue}
      <StyledButton
        variant="primary"
        size="large"
        onclick={onContinue}
        dataTestId="continue-game-no-moves-btn"
      >
        {continueText || $t("modal.continueGame")}
      </StyledButton>
    {/if}

    {#if onFinish}
      <StyledButton
        variant="default"
        onclick={onFinish}
        dataTestId="finish-game-with-bonus-btn"
      >
        {finishText || $t("modal.finishGameWithBonus")}
      </StyledButton>
    {/if}
  {:else if onPlayAgain}
    <StyledButton
      variant="primary"
      size="large"
      onclick={onPlayAgain}
      dataTestId="play-again-btn"
    >
      {$t("modal.playAgain")}
    </StyledButton>
  {/if}

  {#if onWatchReplay}
    <StyledButton
      variant="info"
      onclick={onWatchReplay}
      dataTestId="watch-replay-btn"
    >
      {$t("modal.watchReplay")}
    </StyledButton>
  {/if}

  {#if onLeaveLobby}
    <StyledButton
      variant="danger"
      onclick={onLeaveLobby}
      dataTestId="leave-lobby-btn"
    >
      {$t("modal.leaveLobby")}
    </StyledButton>
  {/if}

  {#if mode === "game-over" && onMainMenu}
    <StyledButton
      variant="default"
      onclick={onMainMenu}
      dataTestId="game-over-main-menu-btn"
    >
      {$t("modal.mainMenu")}
    </StyledButton>
  {/if}
</div>

<style>
  .actions-column {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: 100%;
    margin-top: 10px;
  }
</style>
