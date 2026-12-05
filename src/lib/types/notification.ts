// src/lib/types/notification.ts
import type { TranslationValues } from '#lib/i18n/typedI18n.ts';

export type NotificationType = 'info' | 'success' | 'warning' | 'error' | 'achievement';

export interface Notification {
    id: string;
    type: NotificationType;
    titleKey?: string; // Translation key
    titleRaw?: string; // Fallback plain text for title
    messageKey?: string; // Translation key
    messageValues?: TranslationValues;
    messageRaw?: string; // Fallback plain text
    icon?: string;
    duration?: number; // ms, default 4000
    anchor?: HTMLElement;
}
