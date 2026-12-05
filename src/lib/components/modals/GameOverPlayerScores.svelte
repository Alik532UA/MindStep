<script lang="ts">
  import { t } from "#lib/i18n/typedI18n.ts";
  import NotoEmoji from "#lib/components/NotoEmoji.svelte";
  import type { PlayerScoreResult } from "#lib/stores/gameOverState.svelte.ts";

  type DisplayPlayerScore = PlayerScoreResult & {
    playerName: string;
    playerColor: string;
    isWinner: boolean;
    isLoser: boolean;
  };

  interface Props {
    playerScores: DisplayPlayerScore[];
  }

  let { playerScores }: Props = $props();
</script>

<div class="player-scores-container">
  <h3>{$t("modal.playerScores")}:</h3>
  {#each playerScores as playerScore, i (i)}
    <div
      class="player-score-row"
      class:winner={playerScore.isWinner}
      class:loser={playerScore.isLoser}
    >
      <div class="score-content-wrapper">
        {#if playerScore.isWinner}
          <span class="winner-badge">
            <NotoEmoji name="trophy" size="1.2em" />
          </span>
        {:else if playerScore.isLoser}
          <span class="loser-badge">
            <NotoEmoji name="spiral_shell" size="1.2em" />
          </span>
        {/if}

        <span
          class="player-name-plate"
          style={playerScore.playerColor
            ? `background-color: ${playerScore.playerColor}`
            : ""}
        >
          {playerScore.playerName}
        </span>

        <span class="score-value">: {playerScore.score}</span>
      </div>
    </div>
  {/each}
</div>

<style>
  .player-scores-container {
    margin-bottom: 0;
    padding: 0;
    background: transparent;
    border: none;
  }
  .player-scores-container h3 {
    margin: 0 0 10px 0;
    font-size: 1.1em;
    color: #fff;
  }
  .player-score-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 8px 0;
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  }
  .player-score-row:last-child {
    border-bottom: none;
  }
  .score-content-wrapper {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    width: 100%;
  }
  .winner-badge,
  .loser-badge {
    margin-right: 10px;
    display: inline-flex;
    align-items: center;
  }
  .player-name-plate {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 12px;
    color: #ffffff;
    font-weight: bold;
    text-shadow: 1px 1px 3px rgba(0, 0, 0, 0.6);
    border: 1px solid rgba(255, 255, 255, 0.3);
    box-shadow: 0 2px 5px rgba(0, 0, 0, 0.2);
  }
  .score-value {
    font-weight: bold;
    white-space: nowrap;
    margin-left: 4px;
    color: #fff;
  }
</style>
