<script lang="ts">
  import { t } from "#lib/i18n/typedI18n.ts";
  import ToggleButton from "./ToggleButton.svelte";
  import StyledButton from "./ui/StyledButton.svelte";

  interface Props {
    limitReplayPath: boolean;
    currentStep: number;
    totalSteps: number;
    autoPlayDirection: "paused" | "forward" | "backward";
    ongoToStep: (step: number) => void;
    ontoggleAutoPlay: (direction: "forward" | "backward") => void;
    ontoggleLimitPath: () => void;
  }

  let {
    limitReplayPath,
    currentStep,
    totalSteps,
    autoPlayDirection,
    ongoToStep,
    ontoggleAutoPlay,
    ontoggleLimitPath
  }: Props = $props();
</script>

<div class="replay-ui-container">
  <div class="replay-controls">
    <StyledButton
      shape="circle"
      variant="menu"
      dataTestId="replay-prev-step-btn"
      onclick={() => ongoToStep(currentStep - 1)}
      disabled={currentStep === 0}
      aria-label={$t("replay.prev")}
      tooltip={$t("replay.prev")}>«</StyledButton
    >
    <StyledButton
      shape="circle"
      variant={autoPlayDirection === "backward" ? "primary" : "menu"}
      dataTestId="replay-play-backward-btn"
      onclick={() => ontoggleAutoPlay("backward")}
      aria-label={$t("replay.playBackward")}
      tooltip={$t("replay.playBackward")}
    >
      {#if autoPlayDirection === "backward"}❚❚{:else}◀{/if}
    </StyledButton>
    <StyledButton
      shape="circle"
      variant={autoPlayDirection === "forward" ? "primary" : "menu"}
      dataTestId="replay-play-forward-btn"
      onclick={() => ontoggleAutoPlay("forward")}
      aria-label={$t("replay.play")}
      tooltip={$t("replay.play")}
    >
      {#if autoPlayDirection === "forward"}❚❚{:else}▶{/if}
    </StyledButton>
    <StyledButton
      shape="circle"
      variant="menu"
      dataTestId="replay-next-step-btn"
      onclick={() => ongoToStep(currentStep + 1)}
      disabled={currentStep >= totalSteps - 1}
      aria-label={$t("replay.next")}
      tooltip={$t("replay.next")}>»</StyledButton
    >
    <div class="step-counter" data-testid="replay-step-count">
      {$t("replay.step", { current: currentStep + 1, total: totalSteps })}
    </div>
  </div>

  <div class="limit-path-container">
    <ToggleButton
      label={$t("replay.limitPath")}
      checked={limitReplayPath}
      ontoggle={() => ontoggleLimitPath()}
      dataTestId="limit-path-toggle"
    />
  </div>
</div>

<style>
  .replay-ui-container {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    margin-top: 16px;
    width: 100%;
  }

  .limit-path-container {
    width: 100%;
    max-width: 250px; /* Or adjust as needed */
    --button-height: 40px; /* Example height */
  }

  .replay-controls {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    background: var(--bg-secondary);
    padding: 12px;
    border-radius: 16px;
    box-shadow: var(--unified-shadow);
    width: 100%;
  }
  .step-counter {
    font-weight: bold;
    min-width: 80px;
    text-align: center;
  }
</style>
