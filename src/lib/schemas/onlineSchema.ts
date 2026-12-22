import * as z from 'zod/mini';
import type { OnlinePlayer, Room, RoomSummary } from '#lib/types/online.ts';

export const PlayerNameSchema = z.string().check(z.minLength(2), z.maxLength(20), z.trim());
const TimestampValueSchema = z.union([z.number(), z.record(z.string(), z.unknown())]);

export const OnlinePlayerSchema = z.looseObject({
    id: z.string(),
    name: PlayerNameSchema,
    color: z._default(z.string().check(z.regex(/^#[0-9A-Fa-f]{6}$/)), '#4A90E2'),
    isReady: z._default(z.boolean(), false),
    joinedAt: z._default(TimestampValueSchema, 0),
    isOnline: z._default(z.boolean(), true),
    isWatchingReplay: z.optional(z.boolean()),
    lastSeen: z.optional(TimestampValueSchema),
    isDisconnected: z.optional(z.boolean()),
    disconnectStartedAt: z.optional(TimestampValueSchema)
});

export const OnlineRoomStatusSchema = z.enum(['waiting', 'playing', 'finished']);

// Спрощена схема налаштувань для онлайн, максимально гнучка
export const OnlineSettingsSchema = z.looseObject({
    boardSize: z._default(z.number().check(z.minimum(2), z.maximum(20)), 4),
    blockModeEnabled: z._default(z.boolean(), false),
    blockOnVisitCount: z._default(z.number().check(z.minimum(0)), 0),
    gameMode: z.optional(z.nullable(z.string())),
    turnDuration: z.optional(z.number()),
    settingsLocked: z.optional(z.boolean()),
}); // Дозволяємо будь-які інші поля

export const RoomSchema = z.looseObject({
    id: z.string().check(z.minLength(1)),
    name: z.string().check(z.minLength(1), z.maxLength(100)),
    hostId: z.string().check(z.minLength(1)),
    status: OnlineRoomStatusSchema,
    createdAt: z._default(TimestampValueSchema, 0),
    lastActivity: z._default(TimestampValueSchema, 0),
    isPrivate: z._default(z.boolean(), false),
    settingsLocked: z._default(z.boolean(), false),
    allowGuestSettings: z._default(z.boolean(), true),
    players: z.record(z.string(), OnlinePlayerSchema),
    settings: OnlineSettingsSchema,
    maxPlayers: z.optional(z.number().check(z.int(), z.minimum(2), z.maximum(8)))
});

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
export type OnlineRoom = Room;
export type PlayerData = OnlinePlayer;
export type GameStateData = Record<string, unknown>;
