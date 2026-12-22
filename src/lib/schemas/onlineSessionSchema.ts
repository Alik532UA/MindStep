import * as z from 'zod/mini';

export const OnlineSessionSchema = z.object({
    roomId: z.nullable(z.string()),
    playerId: z.nullable(z.string())
});

export type OnlineSession = z.infer<typeof OnlineSessionSchema>;
