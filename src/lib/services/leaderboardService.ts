// src/lib/services/leaderboardService.ts
import { logService } from './logService.svelte';
import { storageService } from './storage';
import type { Timestamp, FieldValue } from 'firebase/firestore';
import {
    collection,
    deleteDoc,
    doc,
    getDocs,
    limit,
    loadFirebase,
    orderBy,
    query,
    runTransaction,
    serverTimestamp,
    where
} from './firebaseSdk';
import { getFirestoreDb } from './firebaseService';
import { authService } from './authService';
import { profileRef, showsOnBoard } from './social/profilesService';

const LOCAL_BEST_SCORE_KEY_PREFIX = 'best_score_';
/** Рівно стільки рядків за раз дозволяє правило `list`. */
const ERASE_PAGE = 100;

export interface LeaderboardEntry {
    uid: string;
    displayName: string;
    score: number;
    boardSize: number;
    timestamp: Timestamp | FieldValue | number | null;
}

export const leaderboardService = {
    /**
     * Зберігає кращий результат локально.
     */
    saveLocalBest(leaderboardKey: string, score: number): void {
        const localKey = `${LOCAL_BEST_SCORE_KEY_PREFIX}${leaderboardKey}`;
        const currentLocalBest = this.getLocalBestScore(leaderboardKey);

        if (score > currentLocalBest) {
            storageService.set(localKey, score.toString());
            logService.score(`[Leaderboard] New Local Best Saved: ${score}`);
        }
    },

    /**
     * Отримує кращий результат з локального сховища.
     */
    getLocalBestScore(leaderboardKey: string): number {
        if (typeof window === 'undefined') return 0;
        const val = storageService.get(`${LOCAL_BEST_SCORE_KEY_PREFIX}${leaderboardKey}`);
        return val ? parseInt(val, 10) : 0;
    },

    /**
     * Прибрати ВСІ свої рядки з таблиці лідерів.
     *
     * Потрібне двом речам, і обидві однаково важливі. Перше — перемикач
     * «показувати мене в таблиці»: правило бази цю згоду не перевіряє (рядок може
     * написати лише сам власник, тобто порушити її може тільки СВІЙ клієнт), тож
     * вимикання означає прибрати рядки й більше їх не писати. Друге — видалення
     * акаунта: доти рекорд видаленого лишався в публічній таблиці назавжди.
     *
     * Запитом за `uid`, а не переліком назв: ідентифікатор рядка —
     * `{uid}_{mode}_{size}`, тобто режимів і розмірів у людини стільки, скільки
     * вона зіграла. `limit` — умова доступу, а не оптимізація (§ 7.1).
     */
    async removeMyEntries(uid: string): Promise<void> {
        try {
            await this.eraseEntries(uid);
        } catch (error) {
            logService.error('[Leaderboard] Rows not removed', error);
        }
    },

    /**
     * Те саме, але КИДАЄ, якщо рядок лишився: видалення акаунта мусить про це знати.
     * Сторінками до порожньої — правило не віддає понад сто рядків за раз.
     */
    async eraseEntries(uid: string): Promise<void> {
        await loadFirebase();
        const mine = query(
            collection(getFirestoreDb(), 'leaderboards'),
            where('uid', '==', uid),
            limit(ERASE_PAGE)
        );
        for (;;) {
            const rows = await getDocs(mine);
            // Без мережі запит відповідає порожнім кешем, а не помилкою.
            if (rows.metadata.fromCache) throw new Error('Leaderboard rows: no server answer');
            if (rows.empty) return;
            await Promise.all(rows.docs.map((row) => deleteDoc(row.ref)));
        }
    },

    /**
     * Надсилає результат у хмарну таблицю лідерів (Firebase).
     *
     * Лише того, хто увійшов і не вимкнув `privacy.board`: правило бази цієї згоди
     * навмисно не перевіряє, тож тримає її цей клієнт. Згода читається в тій самій
     * транзакції, що й запис, — не прочиталася, то й рядка немає.
     */
    async submitScore(score: number, options: { mode: string; size: number; lastPlayed?: unknown }) {
        // Зберігаємо локально завжди
        this.saveLocalBest(options.mode, score);

        const user = authService.getCurrentUser();
        if (!user || user.isAnonymous) return;

        const db = getFirestoreDb();
        const leaderboardRef = collection(db, 'leaderboards');
        
        // Створюємо унікальний ID для запису (User + Mode + Size)
        const entryId = `${user.uid}_${options.mode}_${options.size}`;
        const entryRef = doc(leaderboardRef, entryId);

        const entry = {
            uid: user.uid,
            // Без імені — порожньо: слово «Гравець» кожен побачить своєю мовою.
            displayName: user.displayName || '',
            score: score,
            boardSize: options.size,
            mode: options.mode,
            timestamp: serverTimestamp()
        };

        try {
            // Таблиця показує НАЙКРАЩЕ, тож гірша партія рядка не чіпає.
            const written = await runTransaction(db, async (tx) => {
                if (!showsOnBoard((await tx.get(profileRef(user.uid))).data())) return false;
                const best: unknown = (await tx.get(entryRef)).data()?.score;
                if (typeof best === 'number' && best > score) return false;
                tx.set(entryRef, entry, { merge: true });
                return true;
            });
            logService.score(`[Leaderboard] ${written ? 'Score submitted to Firebase' : 'Row left as is'}`);
        } catch (e) {
            if ((e as { code?: string }).code === 'unavailable') {
                // Запис у чергу SDK пішов би без згоди, тож чекаємо на мережу самі.
                logService.warn('[Leaderboard] Offline — score waits for the network', e);
                window.addEventListener('online', () => void this.submitScore(score, options), { once: true });
                return;
            }
            logService.error('[Leaderboard] Failed to submit score', e);
        }
    },

    /**
     * Отримує топ гравців з Firebase.
     */
    async getTopPlayers(mode: string, size: number | 'all', limitCount: number = 10): Promise<LeaderboardEntry[]> {
        try {
            await loadFirebase();
        } catch (e) {
            logService.warn('[Leaderboard] SDK бази недоступний — таблиця порожня', e);
            return [];
        }
        const db = getFirestoreDb();
        const leaderboardRef = collection(db, 'leaderboards');
        
        let q;
        if (size === 'all') {
            q = query(
                leaderboardRef, 
                where('mode', '==', mode),
                orderBy('score', 'desc'),
                limit(limitCount)
            );
        } else {
            q = query(
                leaderboardRef, 
                where('mode', '==', mode),
                where('boardSize', '==', size),
                orderBy('score', 'desc'),
                limit(limitCount)
            );
        }

        try {
            const snap = await getDocs(q);
            return snap.docs.map(d => ({ ...d.data() } as LeaderboardEntry));
        } catch (e) {
            logService.error('[Leaderboard] Failed to fetch top players', e);
            return [];
        }
    }
};
