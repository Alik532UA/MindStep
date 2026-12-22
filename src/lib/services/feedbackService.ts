import { getFirestoreDb } from './firebaseService';
import { doc, loadFirebase, serverTimestamp, setDoc } from './firebaseSdk';
import { gameSettingsState } from '#lib/stores/gameSettingsState.svelte.ts';
import { playerState } from '#lib/stores/playerState.svelte.ts';
import { versionState } from '#lib/stores/versionState.svelte.ts';
import { logService } from "./logService.svelte";
import { notificationService } from './notificationService';
import { storageService } from './storage';

// Додано 'reward_suggestion'
export type FeedbackType = 'improvement' | 'bug' | 'other' | 'reward_suggestion';

export interface FeedbackData {
    type: FeedbackType;
    page?: string;
    text?: string; // Для "improvement", "other" та "reward_suggestion"
    actualResult?: string; // Для "bug"
    expectedResult?: string; // Для "bug"
}

class FeedbackService {
    /**
     * Збирає технічний контекст та відправляє відгук у Firestore.
     * Використовує структуру підколекцій для організації за типом.
     */
    async submitFeedback(data: FeedbackData): Promise<void> {
        logService.action('[FeedbackService] Submitting feedback...', data);

        try {
            await loadFirebase();
            const db = getFirestoreDb();

            // Генеруємо читабельний ID: YYYY-MM-DD_HH-mm-ss_SSS_RAND
            const docId = this.generateTimestampId();

            // Створюємо шлях: feedback (колекція) -> {type} (документ) -> entries (підколекція) -> {docId} (документ)
            const feedbackDocRef = doc(db, 'feedback', data.type, 'entries', docId);

            // Збір контексту
            const context = this.gatherContext();

            const payload = {
                ...data,
                context,
                createdAt: serverTimestamp(),
                status: 'new',
                id: docId
            };

            await setDoc(feedbackDocRef, payload);

            logService.action(`[FeedbackService] Feedback submitted successfully to ${data.type}/${docId}`);
            notificationService.show({
                type: 'success',
                messageKey: 'ui.feedback.success',
                duration: 4000
            });

        } catch (error) {
            logService.error('[FeedbackService] Failed to submit feedback', error);
            notificationService.show({
                type: 'error',
                messageKey: 'ui.feedback.error',
                duration: 5000
            });
            throw error;
        }
    }

    private generateTimestampId(): string {
        const now = new Date();
        const pad = (num: number) => num.toString().padStart(2, '0');
        const padMs = (num: number) => num.toString().padStart(3, '0');

        const year = now.getFullYear();
        const month = pad(now.getMonth() + 1);
        const day = pad(now.getDate());
        const hours = pad(now.getHours());
        const minutes = pad(now.getMinutes());
        const seconds = pad(now.getSeconds());
        const ms = padMs(now.getMilliseconds());

        const randomSuffix = Math.floor(Math.random() * 1000).toString().padStart(3, '0');

        return `${year}-${month}-${day}_${hours}-${minutes}-${seconds}_${ms}_${randomSuffix}`;
    }

    private gatherContext() {
        const settings = gameSettingsState.state;
        const pState = playerState.state;

        // Через storageService: ім'я гравця пишуть вісім інших місць, і всі —
        // з префіксом (mindstep_online_playerName). Тут воно читалося БЕЗ
        // префікса, тобто не знаходилося ніколи, і в кожен звіт про помилку
        // йшло 'anonymous' (STORAGE-NAMESPACE-v10 § 1).
        //
        // Перевірка `typeof localStorage !== 'undefined'`, що стояла тут,
        // більше не потрібна: storageService сам не кидає ні при SSR, ні в
        // приватному режимі.
        const playerId =
            pState && pState.players.length > 0
                ? pState.players[0].id.toString()
                : storageService.get('online_playerName') || 'anonymous';

        return {
            appVersion: versionState.state.current || 'unknown',
            gameMode: settings.gameMode,
            screenSize: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'unknown',
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
            url: typeof window !== 'undefined' ? window.location.href : 'unknown',
            timestamp: Date.now(),
            playerId
        };
    }
}

export const feedbackService = new FeedbackService();
