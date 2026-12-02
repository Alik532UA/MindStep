<script lang="ts">
  import { derivedState } from "#lib/stores/derivedState.svelte.ts";
  import { gameState } from '#lib/stores/gameState.svelte.ts';

  const mode = $derived(gameState.state.mode);

  function formatTime(seconds: number) {
    return seconds;
  }
</script>

<div class="game-info-widget timer-widget" data-testid="timer-card">
  {#if mode}
    {#if mode.gameDuration > 0}
      <div class="info-item">
        <span class="value" data-testid="game-time-value">{formatTime(derivedState.remainingTime)}</span>
      </div>
    {/if}
    {#if mode.turnDuration > 0}
      <div class="info-item">
        <span class="value" data-testid="turn-time-value">{formatTime(derivedState.turnTimeLeft)}</span>
      </div>
    {/if}
  {/if}
</div>

<style>
  .timer-widget {
    padding: 0 15px; /* Adjusted padding */
    border-radius: var(--unified-border-radius);
    background: var(--bg-secondary);
    color: var(--text-primary);
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 1em; /* Adjusted font size */
    box-shadow: var(--dynamic-widget-shadow) var(--current-player-shadow-color);
    backdrop-filter: var(--unified-backdrop-filter);
    border: var(--unified-border);
    min-height: 50px;
    justify-content: center;
  }
  .info-item {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 16px;
  }
  .value {
    font-family: 'M PLUS Rounded 1c', sans-serif;
    font-size: 1.2rem;
    color: var(--text-accent);
    font-weight: 700;
    background: rgba(0,0,0,0.1);
    padding: 2px 8px;
    border-radius: 6px;
  }
</style>
