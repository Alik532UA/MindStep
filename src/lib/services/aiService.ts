// src/lib/services/aiService.ts
import { logService } from "./logService.svelte";
import type { MoveDirectionType } from '../models/Piece';
import type { BoardState } from '#lib/stores/boardState.svelte.ts';
import type { PlayerState } from '#lib/stores/playerState.svelte.ts';
import type { UiState } from '#lib/types/uiState.ts';
import { gameSettingsState } from '#lib/stores/gameSettingsState.svelte.ts';

class AiService {
  private worker: Worker | null = null;

  constructor() {
    // Ініціалізуємо воркер тільки в браузері
    if (typeof window !== 'undefined') {
      try {
        // Використовуємо Vite-синтаксис для воркерів
        this.worker = new Worker(new URL('../workers/ai.worker.ts', import.meta.url), {
          type: 'module'
        });
        logService.init('AiService: Web Worker успішно ініціалізовано');
      } catch (error) {
        logService.error('AiService: Помилка ініціалізації Web Worker', error);
      }
    }
  }

  public async getComputerMove(
    boardState: BoardState,
    playerState: PlayerState,
    uiState: UiState
  ): Promise<{ direction: MoveDirectionType; distance: number } | null> {
    logService.logicVirtualPlayer('AiService.getComputerMove CALLED', { 
      currentPlayer: playerState?.currentPlayerIndex,
      players: playerState?.players?.map(p => ({ name: p.name, type: p.type }))
    });
    if (!boardState || !playerState || !uiState) return null;

    logService.testMode('aiService: отримано стан', { boardState, playerState, uiState });

    if (uiState.testModeOverrides?.nextComputerMove) {
      logService.testMode('aiService: виконується ручний хід з testModeOverrides', uiState.testModeOverrides.nextComputerMove);
      return uiState.testModeOverrides.nextComputerMove;
    }

    // Якщо воркер доступний, використовуємо його
    if (this.worker) {
      return new Promise((resolve) => {
        const settings = gameSettingsState.state;

        const timeoutId = setTimeout(() => {
          logService.error('AiService: Worker timeout!');
          this.worker?.removeEventListener('message', handleMessage);
          resolve(null);
        }, 5000);

        const handleMessage = (e: MessageEvent) => {
          clearTimeout(timeoutId);
          this.worker?.removeEventListener('message', handleMessage);
          this.worker?.removeEventListener('error', handleError);
          logService.logicVirtualPlayer('getComputerMove (worker): отримано хід', e.data);
          resolve(e.data);
        };

        const handleError = (err: ErrorEvent) => {
          clearTimeout(timeoutId);
          this.worker?.removeEventListener('error', handleError);
          this.worker?.removeEventListener('message', handleMessage);
          logService.error('AiService: Worker error:', err);
          resolve(null);
        };

        this.worker?.addEventListener('message', handleMessage);
        this.worker?.addEventListener('error', handleError);

        logService.logicVirtualPlayer('getComputerMove (worker): надсилаю запит у воркер');
        try {
          this.worker?.postMessage(JSON.parse(JSON.stringify({
            boardState,
            playerState,
            settings
          })));
        } catch (e) {
          clearTimeout(timeoutId);
          this.worker?.removeEventListener('message', handleMessage);
          this.worker?.removeEventListener('error', handleError);
          logService.error('AiService: postMessage failed', e);
          resolve(null);
        }
      });
    }

    // Фолбек на синхронний розрахунок (якщо воркер не завантажився)
    logService.testMode('aiService: воркер недоступний, виконується синхронний випадковий хід');
    const { calculateAvailableMoves } = await import('./availableMovesService');
    const availableMoves = calculateAvailableMoves(boardState, playerState, gameSettingsState.state);

    if (availableMoves.length === 0) {
      logService.logicVirtualPlayer('getComputerMove: немає доступних ходів');
      return null;
    }

    const randomIndex = Math.floor(Math.random() * availableMoves.length);
    const randomMove = availableMoves[randomIndex];

    return randomMove;
  }
}

export const aiService = new AiService();
