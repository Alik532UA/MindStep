// src/lib/workers/ai.worker.ts
import { selectAiMove } from '../logic/aiStrategy';

self.onmessage = (e: MessageEvent) => {
  const { boardState, playerState, settings } = e.data;
  const move = selectAiMove({
    playerRow: boardState.playerRow,
    playerCol: boardState.playerCol,
    boardSize: boardState.boardSize,
    cellVisitCounts: boardState.cellVisitCounts,
    moveHistory: boardState.moveHistory,
    players: playerState.players,
    currentPlayerIndex: playerState.currentPlayerIndex,
    settings
  });
  self.postMessage(move);
};
