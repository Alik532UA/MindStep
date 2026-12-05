// src/lib/sync/gameStateSync.interface.ts
import type { BoardState } from '#lib/stores/boardState.svelte.ts';
import type { PlayerState } from '#lib/stores/playerState.svelte.ts';
import type { ScoreState } from '#lib/stores/scoreState.svelte.ts';
import type { GameSettingsState } from '#lib/stores/gameSettingsTypes.ts';
import type { FinalScoreDetails, GameOverPayload, PlayerScoreResult } from '#lib/stores/gameOverState.svelte.ts';

/**
 * Дані про заяву "Немає ходів"
 */
export interface NoMovesClaimPayload {
    playerId: string;
    scoreDetails: FinalScoreDetails;
    boardSize: number;
    timestamp: number;
    isCorrect: boolean;
    playerScores?: Array<PlayerScoreResult & { playerName: string; playerColor: string; isWinner?: boolean; isLoser?: boolean }>;
}

/**
 * Тип голосу гравця
 */
export type VoteType = 'continue' | 'finish';

export interface SyncableGameState {
    boardState: BoardState;
    playerState: PlayerState;
    scoreState: ScoreState;
    settings?: Partial<GameSettingsState>;
    version: number;
    updatedAt: number;
    gameOver?: GameOverPayload | null;
    restartRequests?: Record<string, boolean>;

    // Синхронізація модального вікна "Немає ходів"
    noMovesClaim?: NoMovesClaimPayload | null;

    // Єдине джерело правди для голосування (PlayerID -> VoteType)
    noMovesVotes?: Record<string, VoteType>;

    // FIX: Запити на завершення гри (Cash Out)
    finishRequests?: Record<string, boolean>;
}

export interface SyncMoveData {
    playerId: number;
    direction: string;
    distance: number;
    newPosition: { row: number; col: number };
    timestamp: number;
}

export type GameStateSyncEvent =
    | { type: 'state_updated'; state: SyncableGameState }
    | { type: 'player_joined'; playerId: number; playerName: string }
    | { type: 'player_left'; playerId: number }
    | { type: 'game_started' }
    | { type: 'game_ended'; reason: string }
    | { type: 'connection_lost' }
    | { type: 'connection_restored' }
    | { type: 'game_over_sync'; payload: GameOverPayload };

export type GameStateSyncCallback = (event: GameStateSyncEvent) => void;

export interface IGameStateSync {
    readonly sessionId: string | null;
    readonly isConnected: boolean;

    initialize(sessionId?: string): Promise<void>;
    pushState(state: SyncableGameState): Promise<void>;
    patchState(updates: Partial<SyncableGameState>): Promise<void>;
    resetState(): Promise<void>;
    pullState(): Promise<SyncableGameState | null>;
    pushMove(moveData: SyncMoveData): Promise<void>;

    // Метод для атомарного оновлення голосу
    updateVote(playerId: string, vote: VoteType): Promise<void>;

    // FIX: Метод для атомарного оновлення запиту на завершення
    updateFinishRequest(playerId: string, requested: boolean): Promise<void>;

    subscribe(callback: GameStateSyncCallback): () => void;
    cleanup(): Promise<void>;
}
