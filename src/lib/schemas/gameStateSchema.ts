import * as z from 'zod/mini';

// === Player State ===
export const PlayerSchema = z.object({
  id: z.coerce.number(),
  name: z.string(),
  type: z.enum(['human', 'computer', 'ai']),
  color: z.string(), // Hex color regex removed for simplicity unless strict
  isComputer: z.boolean(),
  score: z.coerce.number(),
  roundScore: z._default(z.optional(z.coerce.number()), 0),
});

export const PlayerStateSchema = z.object({
  players: z.array(PlayerSchema),
  currentPlayerIndex: z.coerce.number().check(z.int(), z.minimum(0)),
});

// === Score State ===
export const ScoreStateSchema = z.object({
  penaltyPoints: z.coerce.number(),
  movesInBlockMode: z.coerce.number(),
  jumpedBlockedCells: z.coerce.number(),
  distanceBonus: z.optional(z._default(z.coerce.number(), 0)),
});

// === Board State ===
const MoveDirectionSchema = z.enum([
  'up', 'down', 'left', 'right',
  'up-left', 'up-right', 'down-left', 'down-right'
]);

const PositionSchema = z.object({
  row: z.number().check(z.int()),
  col: z.number().check(z.int()),
});

// Допоміжний об'єкт для історії ходів
const MoveHistoryItemSchema = z.object({
  pos: PositionSchema,
  blocked: z.array(PositionSchema),
  visits: z.record(z.string(), z.number()), // key: "row-col" -> count
  blockModeEnabled: z.boolean(),
  lastMove: z.optional(z.object({
      direction: MoveDirectionSchema,
      distance: z.number(),
      player: z.number(),
  })),
});

const MoveQueueItemSchema = z.object({
  player: z.number(),
  direction: MoveDirectionSchema,
  distance: z.number(),
  to: PositionSchema,
});

export const BoardStateSchema = z.object({
  boardSize: z.coerce.number().check(z.int(), z.minimum(2), z.maximum(20)),
  board: z.array(z.array(z.coerce.number())), // 0 or 1
  playerRow: z.nullable(z.coerce.number().check(z.int())),
  playerCol: z.nullable(z.coerce.number().check(z.int())),
  cellVisitCounts: z.record(z.string(), z.coerce.number()),
  moveHistory: z.array(MoveHistoryItemSchema),
  moveQueue: z.array(MoveQueueItemSchema),
});

// === Combined Game State ===
// Використовуємо .merge() для чистого поєднання об'єктів
export const CombinedGameStateSchema = z.object({
  ...BoardStateSchema.shape,
  ...PlayerStateSchema.shape,
  ...ScoreStateSchema.shape,
  isFirstMove: z.optional(z.boolean()),
  selectedDirection: z.optional(z.nullable(z.string())),
  selectedDistance: z.optional(z.nullable(z.number())),
});

export type Player = z.infer<typeof PlayerSchema>;
export type PlayerState = z.infer<typeof PlayerStateSchema>;
export type ScoreState = z.infer<typeof ScoreStateSchema>;
export type BoardState = z.infer<typeof BoardStateSchema>;
export type CombinedGameState = z.infer<typeof CombinedGameStateSchema>;
