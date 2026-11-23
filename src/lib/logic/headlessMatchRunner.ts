import { GameEngine } from './GameEngine';
import { calculateAvailableMoves, type MoveCalculationSettings } from './availableMovesLogic';
import { initialCellFromSeed } from '../sync/matchReplay';
import { createEmptyBoard } from '../utils/boardUtils';
import { defaultGameSettings } from '../stores/gameSettingsDefaults';
import type { GameSettingsState } from '../stores/gameSettingsTypes';
import type { MoveDirectionType } from '../models/Piece';
import type { CombinedGameState } from '../models/gameState';
import type { Player } from '../models/player';
import type { MoveHistoryEntry } from '../models/moveHistory';

export interface HeadlessPlayerConfig {
  id: string;
  name: string;
  type?: 'human' | 'ai';
  strategy?: 'first' | 'random' | 'greedy';
}

export interface HeadlessRunnerConfig {
  boardSize: number;
  seed: number;
  maxTurns?: number;
  players?: HeadlessPlayerConfig[];
  settings?: Partial<GameSettingsState>;
}

export interface HeadlessTurnRecord {
  turnIndex: number;
  playerIndex: number;
  playerId: string;
  direction: MoveDirectionType;
  distance: number;
  from: { row: number; col: number };
  to: { row: number; col: number };
  scoreGained: number;
}

export interface HeadlessMatchSummary {
  seed: number;
  boardSize: number;
  totalTurns: number;
  completed: boolean;
  terminationReason: 'no_moves' | 'max_turns_reached';
  winnerIndex: number | null;
  winnerId: string | null;
  scores: number[];
  turns: HeadlessTurnRecord[];
  finalPosition: { row: number; col: number };
  executionDurationMs: number;
}

/**
 * HeadlessMatchRunner — автономний рушій симуляції матчів без прив'язки до DOM чи UI.
 * Забезпечує детермінований запуск сотень ігрових циклів для тестування балансу,
 * масштабування нових режимів та валідації AI-стратегій.
 */
export class HeadlessMatchRunner {
  private engine: GameEngine;
  private settings: GameSettingsState;

  constructor(customSettings?: Partial<GameSettingsState>) {
    this.settings = { ...defaultGameSettings, ...customSettings };
    this.engine = new GameEngine(this.settings);
  }

  public runMatch(config: HeadlessRunnerConfig): HeadlessMatchSummary {
    const startTime = performance.now();
    const boardSize = config.boardSize;
    const seed = config.seed;
    const maxTurns = config.maxTurns ?? 100;
    const playersConfig = config.players ?? [
      { id: 'bot-1', name: 'Bot 1', type: 'ai', strategy: 'first' },
      { id: 'bot-2', name: 'Bot 2', type: 'ai', strategy: 'first' }
    ];

    if (config.settings) {
      this.settings = { ...this.settings, ...config.settings };
      this.engine.updateSettings(this.settings);
    }

    const { row: startRow, col: startCol } = initialCellFromSeed(seed, boardSize);
    const board = createEmptyBoard(boardSize);
    board[startRow][startCol] = 1;

    const players: Player[] = playersConfig.map((p, idx) => ({
      id: idx,
      name: p.name,
      score: 0,
      color: idx === 0 ? 'blue' : 'green',
      type: p.type ?? 'ai',
      isComputer: (p.type ?? 'ai') !== 'human',
      penaltyPoints: 0,
      bonusPoints: 0,
      bonusHistory: []
    }));

    let state: CombinedGameState = {
      boardSize,
      board,
      playerRow: startRow,
      playerCol: startCol,
      cellVisitCounts: {},
      moveHistory: [
        {
          pos: { row: startRow, col: startCol },
          blocked: [],
          visits: {},
          blockModeEnabled: this.settings.blockModeEnabled
        } as MoveHistoryEntry
      ],
      moveQueue: [],
      players,
      currentPlayerIndex: 0,
      penaltyPoints: 0,
      movesInBlockMode: 0,
      jumpedBlockedCells: 0,
      distanceBonus: 0,
      noMovesBonus: 0
    };

    const turns: HeadlessTurnRecord[] = [];
    let currentPlayerIndex = 0;
    let terminationReason: 'no_moves' | 'max_turns_reached' = 'max_turns_reached';
    let winnerIndex: number | null = null;

    for (let turn = 0; turn < maxTurns; turn++) {
      const available = calculateAvailableMoves({
        playerRow: state.playerRow,
        playerCol: state.playerCol,
        boardSize: state.boardSize,
        cellVisitCounts: state.cellVisitCounts,
        moveHistory: state.moveHistory,
        players: state.players,
        currentPlayerIndex,
        settings: this.settings as MoveCalculationSettings
      });

      if (available.length === 0) {
        terminationReason = 'no_moves';
        winnerIndex = (currentPlayerIndex + 1) % players.length;
        break;
      }

      const playerCfg = playersConfig[currentPlayerIndex];
      const selectedMove = this.pickMove(available, playerCfg.strategy ?? 'first', turn + seed);
      const fromPos = { row: state.playerRow!, col: state.playerCol! };

      const moveResult = this.engine.performMove(
        state,
        selectedMove.direction,
        selectedMove.distance,
        currentPlayerIndex,
        'headless'
      );

      if (!moveResult.success || !moveResult.changes || !moveResult.newPosition) {
        terminationReason = 'no_moves';
        winnerIndex = (currentPlayerIndex + 1) % players.length;
        break;
      }

      const { boardState: bs, playerState: ps, scoreState: ss } = moveResult.changes;
      state = {
        ...state,
        playerRow: bs?.playerRow ?? state.playerRow,
        playerCol: bs?.playerCol ?? state.playerCol,
        cellVisitCounts: bs?.cellVisitCounts ?? state.cellVisitCounts,
        moveQueue: bs?.moveQueue ?? state.moveQueue,
        moveHistory: bs?.moveHistory ?? state.moveHistory,
        players: ps?.players ?? state.players,
        penaltyPoints: ss?.penaltyPoints ?? state.penaltyPoints,
        movesInBlockMode: ss?.movesInBlockMode ?? state.movesInBlockMode,
        jumpedBlockedCells: ss?.jumpedBlockedCells ?? state.jumpedBlockedCells,
        distanceBonus: ss?.distanceBonus ?? state.distanceBonus
      };

      turns.push({
        turnIndex: turn,
        playerIndex: currentPlayerIndex,
        playerId: playerCfg.id,
        direction: selectedMove.direction,
        distance: selectedMove.distance,
        from: fromPos,
        to: moveResult.newPosition,
        scoreGained: (moveResult.bonusPoints || 0) - (moveResult.penaltyPoints || 0)
      });

      currentPlayerIndex = (currentPlayerIndex + 1) % players.length;
    }

    if (terminationReason === 'max_turns_reached') {
      const maxScore = Math.max(...state.players.map(p => p.score));
      const candidates = state.players
        .map((p, idx) => ({ p, idx }))
        .filter(item => item.p.score === maxScore);
      winnerIndex = candidates.length === 1 ? candidates[0].idx : null;
    }

    const endTime = performance.now();

    return {
      seed,
      boardSize,
      totalTurns: turns.length,
      completed: true,
      terminationReason,
      winnerIndex,
      winnerId: winnerIndex !== null ? playersConfig[winnerIndex].id : null,
      scores: state.players.map(p => p.score),
      turns,
      finalPosition: { row: state.playerRow!, col: state.playerCol! },
      executionDurationMs: endTime - startTime
    };
  }

  private pickMove(
    moves: Array<{ direction: MoveDirectionType; distance: number; isPenalty: boolean }>,
    strategy: 'first' | 'random' | 'greedy',
    stepSeed: number
  ) {
    if (strategy === 'greedy') {
      const nonPenalized = moves.filter(m => !m.isPenalty);
      const pool = nonPenalized.length > 0 ? nonPenalized : moves;
      return pool.reduce((best, cur) => cur.distance > best.distance ? cur : best, pool[0]);
    }
    if (strategy === 'random') {
      const idx = Math.abs(Math.sin(stepSeed) * 10000) % moves.length;
      return moves[Math.floor(idx)];
    }
    return moves[0];
  }
}
