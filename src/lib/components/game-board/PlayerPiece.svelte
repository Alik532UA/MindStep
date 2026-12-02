<script lang="ts">
  import { logService } from "#lib/services/logService.svelte.ts";
  import SvgIcons from "../SvgIcons.svelte";
  import NotoEmoji from "../NotoEmoji.svelte";

  interface Props {
    row: number;
    col: number;
    boardSize: number;
  }

  let { row, col, boardSize }: Props = $props();

  // `$effect`, а не `$derived`: тут не обчислення, а побічна дія — рядок у лог.
  $effect(() => {
    logService.animation("Visual Position (PlayerPiece props)", { row, col });
  });
</script>

<div
  class="player-piece"
  style="
    --current-board-size: {boardSize};
    --cell-width: calc((100% - (var(--current-board-size) - 1) * var(--global-border-width)) / var(--current-board-size));
    --offset-row: calc(var(--row-idx) * (var(--cell-width) + var(--global-border-width)));
    --offset-col: calc(var(--col-idx) * (var(--cell-width) + var(--global-border-width)));
    top: var(--offset-row); 
    left: var(--offset-col);
    --row-idx: {row};
    --col-idx: {col};
    z-index: 10;
  "
>
  <div class="piece-container">
    <NotoEmoji name="crown" size="100%" />
  </div>
</div>

<style>
  .player-piece {
    position: absolute;
    width: var(--cell-width);
    height: var(--cell-width);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10;
    pointer-events: none;
    transition:
      top 0.5s cubic-bezier(0.4, 0, 0.2, 1),
      left 0.5s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .piece-container {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    animation: crown-pop 0.5s ease-out forwards;
  }
  @keyframes crown-pop {
    0% {
      transform: scale(0.5) rotate(-20deg);
      opacity: 0;
    }
    60% {
      transform: scale(1.2) rotate(8deg);
      opacity: 1;
    }
    100% {
      transform: scale(1) rotate(0);
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .piece-container {
      animation: none;
    }
    .player-piece {
      transition: none;
    }
  }
</style>
