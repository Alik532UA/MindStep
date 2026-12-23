import type { Unsubscribe, DocumentData, DocumentReference, QuerySnapshot } from 'firebase/firestore';
import {
    collection,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    limit,
    onSnapshot,
    orderBy,
    query,
    runTransaction,
    setDoc,
    updateDoc,
    where
} from '../firebaseSdk';
import { getFirestoreDb } from '../firebaseService';
import type { Room } from '#lib/types/online.ts';
import { withTimeout } from '#lib/utils/asyncUtils.ts';
import { networkStatsState } from '#lib/stores/networkStatsState.svelte.ts';
import { RoomSchema } from '#lib/schemas/onlineSchema.ts';
import { logService } from "#lib/services/logService.svelte.ts";
import { COLLECTIONS } from '#lib/types/firebaseSchema.ts';

const OPERATION_TIMEOUT_MS = 30000;
/** Дії, яких людина чекає перед екраном: вихід, старт, повернення в лобі. */
const TRANSACTION_TIMEOUT_MS = 10000;

/**
 * Скільки публічних кімнат показувати в лобі.
 *
 * Доти запит не мав `limit()` зовсім: читалися ВСІ публічні кімнати, і кожна
 * несла повний стан партії. Ціна росла лінійно з кількістю кімнат, помножена на
 * розмір документа, — і жоден тест цього не показував, бо на трьох кімнатах
 * поведінка бездоганна. Перший сигнал був би рахунок або повільне лобі в живих
 * людей (CLOUD-DATABASE-v8 § 7.1).
 *
 * Число мусить збігатися з межею у `firestore.rules` (`request.query.limit`):
 * правило відкидає запит без обмеження, тож розходження тут ламає лобі одразу.
 */
const PUBLIC_ROOMS_LIMIT = 50;

class RoomFirestoreService {
    private get db() {
        return getFirestoreDb();
    }

    private getRoomRef(roomId: string) {
        return doc(this.db, COLLECTIONS.ROOMS, roomId);
    }

    /**
     * Звірити кімнату зі схемою — і НЕ відкидати її при розходженні.
     *
     * Доти тут стояв коментар «повертаємо дані як є, щоб уникнути блокування
     * через валідацію», і схема, хоч і імпортована, не викликалася жодного разу.
     * Це найгірший із можливих станів: файл читається як перевірений, а не
     * перевіряється нічого.
     *
     * Чому не `throw`. Кімната приходить із мережі, і сувора валідація означала
     * б, що одне зайве поле від новішої збірки вибиває людину з партії. Тому
     * розходження **логується як дефект даних** і не зупиняє гру: у журналі є
     * слід, з якого видно, що саме розійшлося, а гравець продовжує грати.
     *
     * **Розібране значення ВИКОРИСТОВУЄТЬСЯ, і доти не використовувалося.** На
     * успішному розборі повертався не `parsed.data`, а сирий `data` через
     * `as Room` — тобто схема відпрацьовувала й результат ішов у смітник. Це той
     * самий стан, що й невикликана схема, лише дорожчий: значення за
     * замовчуванням, приведення типів і відкидання зайвих полів не діяли ні на
     * що, а файл читався як перевірений.
     */
    private validateRoom(data: unknown, id: string): Room | null {
        if (!data || typeof data !== 'object') {
            logService.error(`[RoomFirestoreService] Кімната ${id} має невалідну форму даних`);
            return null;
        }
        const parsed = RoomSchema.safeParse({ ...data, id });
        if (parsed.success) return parsed.data as unknown as Room;

        logService.error(
            `[RoomFirestoreService] Кімната ${id} не відповідає схемі`,
            parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        );
        return null;
    }

    async createRoomDoc(roomId: string, roomData: DocumentData): Promise<void> {
        await withTimeout(
            setDoc(this.getRoomRef(roomId), roomData),
            OPERATION_TIMEOUT_MS,
            'Timeout: Failed to connect to Firebase Firestore.'
        );
    }

    async getStatsDoc(): Promise<DocumentData | null> {
        const statsRef = doc(this.db, COLLECTIONS.GENERAL, 'stats');
        const snap = await getDoc(statsRef);
        return snap.exists() ? snap.data() : null;
    }

    async updateStatsDoc(data: Partial<DocumentData>): Promise<void> {
        const statsRef = doc(this.db, COLLECTIONS.GENERAL, 'stats');
        await setDoc(statsRef, data, { merge: true });
    }

    async getPublicRoomsQuerySnapshot(): Promise<[QuerySnapshot<DocumentData>, DocumentData | null]> {
        const q = query(
            collection(this.db, COLLECTIONS.ROOMS),
            where('isPrivate', '==', false),
            orderBy('lastActivity', 'desc'),
            limit(PUBLIC_ROOMS_LIMIT)
        );

        const [querySnapshot, statsData] = await Promise.all([
            withTimeout(getDocs(q), OPERATION_TIMEOUT_MS, 'Timeout fetching rooms'),
            this.getStatsDoc().catch((): null => null)
        ]);

        return [querySnapshot, statsData];
    }

    subscribeToPublicRooms(callback: (snapshot: QuerySnapshot<DocumentData>) => void, errorCallback: (error: unknown) => void): Unsubscribe {
        const q = query(
            collection(this.db, COLLECTIONS.ROOMS),
            where('isPrivate', '==', false),
            orderBy('lastActivity', 'desc'),
            limit(PUBLIC_ROOMS_LIMIT)
        );
        return onSnapshot(q, callback, errorCallback);
    }

    async deleteRoomDoc(ref: DocumentReference): Promise<void> {
        await deleteDoc(ref);
    }

    async getRoomDoc(roomId: string): Promise<Room | null> {
        const roomSnap = await withTimeout(
            getDoc(this.getRoomRef(roomId)),
            OPERATION_TIMEOUT_MS,
            'Timeout connecting to room'
        );
        if (roomSnap.exists()) {
            return this.validateRoom(roomSnap.data(), roomSnap.id);
        }
        return null;
    }

    // Спрощена версія без таймауту для простих перевірок
    async getRoomDocSimple(roomId: string): Promise<Room | null> {
        const roomSnap = await getDoc(this.getRoomRef(roomId));
        if (roomSnap.exists()) {
            return this.validateRoom(roomSnap.data(), roomSnap.id);
        }
        return null;
    }

    async updateRoomDoc(roomId: string, updates: Partial<DocumentData>, useTimeout: boolean = false): Promise<void> {
        const promise = updateDoc(this.getRoomRef(roomId), updates);
        if (useTimeout) {
            await withTimeout(promise, OPERATION_TIMEOUT_MS, 'Timeout updating room');
        } else {
            await promise;
        }
    }

    /**
     * Прочитати кімнату й записати рішення про неї ОДНІЄЮ дією.
     *
     * Окремі читання й запис вирішують за станом, якого вже може не бути. База
     * повторить `decide`, якщо кімнату змінили посередині.
     *
     * `decide` повертає поля для запису, `'delete'` — знести кімнату, `null` —
     * нічого не робити. `false` у відповідь — кімнати немає.
     */
    async transactRoom(
        roomId: string,
        decide: (room: Room, raw: DocumentData) => Record<string, unknown> | 'delete' | null
    ): Promise<boolean> {
        const ref = this.getRoomRef(roomId);
        return withTimeout(
            runTransaction(this.db, async (tx) => {
                const snap = await tx.get(ref);
                if (!snap.exists()) return false;
                // Без звірки зі схемою: кімнату з одним кривим налаштуванням інакше не
                // можна було б ні покинути, ні знести. Рішенню досить складу.
                const room = { ...snap.data(), id: snap.id } as Room;
                if (!room.players) throw new Error(`Room ${roomId} has no players`);
                const decision = decide(room, snap.data());
                if (decision === 'delete') tx.delete(ref);
                else if (decision) tx.update(ref, decision);
                return true;
            }),
            TRANSACTION_TIMEOUT_MS,
            'Timeout updating room'
        );
    }

    subscribeToRoom(roomId: string, callback: (room: Room | null) => void, errorCallback: (error: Error) => void): Unsubscribe {
        return onSnapshot(
            this.getRoomRef(roomId),
            (doc) => {
                if (doc.exists()) {
                    const data = doc.data();
                    networkStatsState.recordRead('RoomSubscription', data);
                    callback(this.validateRoom(data, doc.id));
                } else {
                    callback(null);
                }
            },
            errorCallback
        );
    }
}

export const roomFirestoreService = new RoomFirestoreService();
