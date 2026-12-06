import { z } from 'zod';
import type { OnlinePlayer, Room, RoomSummary } from '#lib/types/online.ts';

export const PlayerNameSchema = z.string().min(2).max(20).trim();
const TimestampValueSchema = z.union([z.number(), z.record(z.string(), z.unknown())]);

export const OnlinePlayerSchema = z.object({
    id: z.string(),
    name: PlayerNameSchema,
    color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#4A90E2'),
    isReady: z.boolean().default(false),
    joinedAt: TimestampValueSchema.default(0),
    isOnline: z.boolean().default(true),
    isWatchingReplay: z.boolean().optional(),
    lastSeen: TimestampValueSchema.optional(),
    isDisconnected: z.boolean().optional(),
    disconnectStartedAt: TimestampValueSchema.optional()
}).passthrough();

export const OnlineRoomStatusSchema = z.enum(['waiting', 'playing', 'finished']);

// Спрощена схема налаштувань для онлайн, максимально гнучка
export const OnlineSettingsSchema = z.object({
    boardSize: z.number().min(2).max(20).default(4),
    blockModeEnabled: z.boolean().default(false),
    blockOnVisitCount: z.number().min(0).default(0),
    gameMode: z.string().nullable().optional(),
    turnDuration: z.number().optional(),
    settingsLocked: z.boolean().optional(),
}).passthrough(); // Дозволяємо будь-які інші поля

export const RoomSchema = z.object({
    id: z.string().min(1),
    name: z.string().min(1).max(100),
    hostId: z.string().min(1),
    status: OnlineRoomStatusSchema,
    createdAt: TimestampValueSchema.default(0),
    lastActivity: TimestampValueSchema.default(0),
    isPrivate: z.boolean().default(false),
    settingsLocked: z.boolean().default(false),
    allowGuestSettings: z.boolean().default(true),
    players: z.record(z.string(), OnlinePlayerSchema),
    settings: OnlineSettingsSchema,
    maxPlayers: z.number().int().min(2).max(8).optional()
}).passthrough();

export const RoomSummarySchema = z.object({
    id: z.string(),
    name: z.string(),
    status: OnlineRoomStatusSchema,
    playerCount: z.number(),
    maxPlayers: z.number(),
    isPrivate: z.boolean()
});

export type { OnlinePlayer, Room, RoomSummary };

// Aliases for compatibility
export const OnlineRoomSchema = RoomSchema;
export type OnlineRoom = Room;
export type PlayerData = OnlinePlayer;
export type GameStateData = Record<string, unknown>;
