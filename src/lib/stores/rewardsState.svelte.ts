// src/lib/stores/rewardsState.svelte.ts
import { isObject, storageService } from '#lib/services/storage.ts';
import { logService } from '#lib/services/logService.svelte.ts';
import { RewardsStateSchema, type RewardsState as RewardsData } from '#lib/schemas/rewardsSchema.ts';
import { rewardsCloudService } from '#lib/services/rewardsCloudService.ts';
import { currentUserStore } from '#lib/stores/authState.svelte.ts';

const STORAGE_KEY = 'rewards';
/** Кілька нагород за одну партію мають піти в базу одним записом. */
const SYNC_DELAY_MS = 2000;
const defaultState: RewardsData = {
    unlockedRewards: {},
    hasUnseenRewards: false
};

class RewardsStore {
    private _state = $state<RewardsData>(defaultState);
    private subscribers: Set<(s: RewardsData) => void> = new Set();
    private syncTimer: ReturnType<typeof setTimeout> | null = null;
    /** Росте з кожним `reset()`: відповідь бази, що спізнилася, належить уже не цій людині. */
    private owner = 0;

    constructor() {
        this.loadLocal();
    }

    get state() { return this._state; }

    /**
     * Ініціалізація стору. Викликається ззовні для сумісності.
     */
    init() {
        this.loadLocal();
    }

    private loadLocal() {
        if (typeof window === 'undefined') return;

        try {
            const stored = storageService.getJSON<object>(STORAGE_KEY, isObject);
            if (stored) {
                const validation = RewardsStateSchema.safeParse(stored);
                if (validation.success) {
                    this._state = validation.data;
                    logService.info('[RewardsStore] Loaded validated state from storageService');
                } else {
                    logService.error('[RewardsStore] Invalid state in storageService, resetting to defaults.', validation.error.issues);
                    this.reset();
                }
            }
        } catch (e) {
            logService.error('[RewardsStore] Failed to load from storageService', e);
        }
        this.notifySubscribers();
    }

    private saveLocal() {
        if (typeof window !== 'undefined') {
            storageService.setJSON(STORAGE_KEY, this._state);
        }
    }

    unlock(rewardId: string) {
        if (!this._state.unlockedRewards[rewardId]) {
            this._state.unlockedRewards[rewardId] = {
                id: rewardId,
                unlockedAt: Date.now()
            };
            this._state.hasUnseenRewards = true;
            this.saveLocal();
            this.notifySubscribers();
            logService.info(`[RewardsStore] Unlocked reward: ${rewardId}`);
            this.scheduleSync();
        }
    }

    /** Доти нагорода йшла в хмару лише при НАСТУПНОМУ вході, а вихід її стирав. */
    private scheduleSync() {
        const user = currentUserStore.user;
        if (!user || user.isAnonymous) return;
        if (this.syncTimer) clearTimeout(this.syncTimer);
        this.syncTimer = setTimeout(() => {
            this.syncTimer = null;
            void this.syncWithCloud(user.uid);
        }, SYNC_DELAY_MS);
    }

    markAllAsSeen() {
        this._state.hasUnseenRewards = false;
        this.saveLocal();
        this.notifySubscribers();
    }

    /**
     * Злити нагороди з хмарою.
     *
     * SDK бази тут немає: це сховище з рунами, і мережа живе окремо
     * (`rewardsCloudService`). Збій синхронізації не чіпає місцевого стану —
     * нагорода, здобута офлайн, лишається здобутою.
     *
     * `false` — у хмарі нагород немає, і стирати місцеві ще не можна.
     */
    async syncWithCloud(uid: string): Promise<boolean> {
        const owner = this.owner;
        const merged = await rewardsCloudService.merge(uid, this._state.unlockedRewards);
        if (owner !== this.owner) return merged !== null;
        if (merged) {
            // Нагорода могла з'явитися, доки чекали на базу: її не губимо.
            this._state.unlockedRewards = {
                ...this._state.unlockedRewards,
                ...(merged as typeof this._state.unlockedRewards)
            };
            this.saveLocal();
        }
        this.notifySubscribers();
        return merged !== null;
    }

    reset() {
        this.owner += 1;
        if (this.syncTimer) clearTimeout(this.syncTimer);
        this.syncTimer = null;
        this._state = { 
            unlockedRewards: {},
            hasUnseenRewards: false
        };
        if (typeof window !== 'undefined') {
            storageService.remove(STORAGE_KEY);
        }
        this.notifySubscribers();
    }

    subscribe(fn: (s: RewardsData) => void): () => void {
        fn(this._state);
        this.subscribers.add(fn);
        return () => this.subscribers.delete(fn);
    }

    private notifySubscribers() {
        this.subscribers.forEach(fn => fn(this._state));
    }
}

export const rewardsState = new RewardsStore();
