<script lang="ts">
  import { t, type TranslationValues } from "#lib/i18n/typedI18n.ts";
  import type { TranslationKey } from "#lib/types/i18n.ts";
  import ScoreBonusExpander from "../widgets/ScoreBonusExpander.svelte";
  import GameOverActions from "./GameOverActions.svelte";
  import GameOverPlayerScores from "./GameOverPlayerScores.svelte";
  import type { FinalScoreDetails, PlayerScoreResult } from "#lib/stores/gameOverState.svelte.ts";
  import type { ModalContent } from "#lib/stores/modalState.svelte.ts";

  interface Props {
    content: ModalContent | string | undefined;
    titleKey?: TranslationKey;
    titleValues?: TranslationValues;
    mode?: "game-over" | "no-moves";
    onPlayAgain?: () => void;
    onWatchReplay?: () => void;
    onMainMenu?: () => void;
    onLeaveLobby?: () => void;
    onContinue?: () => void;
    onFinish?: () => void;
    dataTestId?: string;
    continueText?: string;
    finishText?: string;
  }

  let {
    content,
    titleKey = "modal.gameOverTitle",
    titleValues = {},
    mode = "game-over",
    onPlayAgain,
    onWatchReplay,
    onMainMenu,
    onLeaveLobby,
    onContinue,
    onFinish,
    dataTestId = "game-over-modal",
    continueText,
    finishText
  }: Props = $props();

  let isCompactScoreMode = $state(true);

  const contentObj = $derived(typeof content === "object" && content !== null ? content : null);
  const scoreDetails = $derived(contentObj?.scoreDetails as FinalScoreDetails);
  const totalBonus = $derived(scoreDetails
    ? (scoreDetails.sizeBonus ?? 0) +
      (scoreDetails.blockModeBonus ?? 0) +
      (scoreDetails.jumpBonus ?? 0) +
      (scoreDetails.noMovesBonus ?? 0) +
      (scoreDetails.distanceBonus ?? 0) +
      (scoreDetails.finishBonus ?? 0)
    : 0);

  const playerScores = $derived(contentObj?.playerScores as Array<
    PlayerScoreResult & {
      playerName: string;
      playerColor: string;
      isWinner: boolean;
      isLoser: boolean;
    }
  >);
</script>

<div class="game-over-content" data-testid="game-over-panel">
  <!-- Заголовок -->
  <h2
    class="modal-title-menu"
    data-testid={`${dataTestId}-title`}
    data-i18n-key={titleKey}
  >
    {$t(titleKey, titleValues)}
  </h2>

  <!-- Причина (текст) -->
  {#if typeof content === "object" && content && "reason" in content}
    <p
      class="reason-text"
      data-testid={`${dataTestId}-reason-text`}
      data-i18n-key={content.reasonKey}
    >
      {content.reason}
    </p>
  {/if}

  <!-- Картка з результатами -->
  <div class="results-card">
    {#if playerScores && playerScores.length > 0}
      <GameOverPlayerScores {playerScores} />
    {:else if scoreDetails}
      <div
        class="score-details-container"
        data-testid="score-details-container"
      >
        <div class="score-detail-row" data-testid="base-score-row">
          {$t("modal.scoreDetails.baseScore")}
          <span data-testid="base-score-value"
            >{scoreDetails.baseScore ?? 0}</span
          >
        </div>
      </div>

      {#if totalBonus > 0}
        <ScoreBonusExpander
          bonusDetails={scoreDetails}
          {totalBonus}
          expanded={!isCompactScoreMode}
        />
      {/if}

      {#if scoreDetails.totalPenalty > 0}
        <div class="score-detail-row penalty" data-testid="total-penalty-row">
          {$t("modal.scoreDetails.penalty")}
          <span data-testid="total-penalty-value"
            >-{scoreDetails.totalPenalty}</span
          >
        </div>
      {/if}

      <div class="final-score-container" class:compact={isCompactScoreMode}>
        {#if isCompactScoreMode}
          <div class="final-score-compact">
            <span class="final-score-label-inline"
              >{$t("modal.scoreDetails.finalScore")}</span
            >
            <span
              class="final-score-value-inline"
              data-testid="final-score-value"
            >
              {scoreDetails.totalScore ?? 0}
            </span>
          </div>
        {:else}
          <div class="final-score-label">
            {$t("modal.scoreDetails.finalScore")}
          </div>
          <div class="final-score-value" data-testid="final-score-value">
            {scoreDetails.totalScore ?? 0}
          </div>
        {/if}
      </div>
    {/if}
  </div>

  <GameOverActions
    {mode}
    {onPlayAgain}
    {onWatchReplay}
    {onLeaveLobby}
    {onMainMenu}
    {onContinue}
    {onFinish}
    {continueText}
    {finishText}
  />
</div>

<style>
  .game-over-content {
    display: flex;
    flex-direction: column;
    gap: 20px;
    width: 100%;
    max-width: var(--responsive-max-width, 360px);
    box-sizing: border-box;
  }

  .modal-title-menu {
    text-align: center;
    font-size: 1.8em;
    font-weight: 800;
    color: #fff;
    margin: 0;
    text-shadow: 0 2px 4px rgba(0, 0, 0, 0.3);
    white-space: pre-line;
  }

  .reason-text {
    text-align: center;
    color: rgba(255, 255, 255, 0.9);
    font-size: 1.1em;
    margin: 0;
    white-space: pre-line;
  }

  .results-card {
    background: rgba(255, 255, 255, 0.05);
    border-radius: 16px;
    padding: 16px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    width: 100%;
    box-sizing: border-box;
  }

  /* Стилі для деталей рахку */
  .score-details-container {
    background: rgba(0, 0, 0, 0.2);
    border-radius: 12px;
    padding: 12px 16px;
    margin-bottom: 20px;
  }
  .score-detail-row {
    display: flex;
    justify-content: space-between;
    padding: 8px 0;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    font-size: 1em;
    color: rgba(255, 255, 255, 0.7);
  }
  .score-detail-row.penalty span {
    color: var(--error-color);
  }
  .score-detail-row span {
    font-weight: bold;
    color: #fff;
  }
  .final-score-container {
    background: rgba(0, 0, 0, 0.3);
    border-radius: 12px;
    padding: 16px;
    text-align: center;
  }
  .final-score-container.compact {
    padding: 12px;
  }
  .final-score-compact {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
  }
  .final-score-label-inline {
    font-size: 1em;
    color: rgba(255, 255, 255, 0.7);
    font-weight: 500;
  }
  .final-score-value-inline {
    font-size: 2.2em;
    font-weight: 700;
    color: #fff;
    line-height: 1;
  }
  .final-score-label {
    font-size: 1em;
    color: rgba(255, 255, 255, 0.7);
    margin-bottom: 8px;
  }
  .final-score-value {
    font-size: 2.8em;
    font-weight: 700;
    color: #fff;
    line-height: 1;
  }
</style>
