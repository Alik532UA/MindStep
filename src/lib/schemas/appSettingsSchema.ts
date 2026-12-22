import * as z from 'zod/mini';

export const AppSettingsSchema = z.object({
    language: z._default(z.enum(['uk', 'en', 'crh', 'nl']), 'uk'),
    /*
     * Три теми з 2026-08-28: `normal` — середній тон між світлою й темною.
     * Типовим стало `normal`, а не `dark`: для чотирьох стилів нинішній темний
     * вигляд отримав саме цю назву, тож новий відвідувач бачить те саме, що
     * бачив досі (рішення автора).
     */
    theme: z._default(z.enum(['light', 'normal', 'dark']), 'normal'),
    style: z._default(z.enum(['purple', 'green', 'blue', 'gray', 'orange', 'wood']), 'gray'),
    singleKeyShortcuts: z._default(z.boolean(), true)
});

export type AppSettings = z.infer<typeof AppSettingsSchema>;
