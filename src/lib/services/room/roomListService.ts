import type { Unsubscribe, QuerySnapshot, DocumentData } from 'firebase/firestore';
import type { Room, RoomSummary } from '#lib/types/online.ts';
import { logService } from '#lib/services/logService.svelte.ts';
import { authService } from '#lib/services/authService.ts';
import { errorHandlerService } from '#lib/services/errorHandlerService.ts';
import { AuthError } from '#lib/models/errors.ts';
import { ensureNumber } from '#lib/utils/timeUtils.ts';
import { sweepOwnExpiredRooms } from './roomLifetime';
import { classifyNetProblem, withRetry, type NetProblem } from '#lib/utils/netProblem.ts';
import { roomFirestoreService } from './roomFirestoreService';

const ROOM_TIMEOUT_MS = 600000;
const MAX_PLAYERS = 8;

export const roomListState = {
    lastPublicRoomsProblem: null as NetProblem | null
};

export function processRoomsSnapshot(querySnapshot: QuerySnapshot<DocumentData>): { rooms: RoomSummary[], latestCreatedAt?: number } {
    const rooms: RoomSummary[] = [];
    const now = Date.now();
    let activeRoomsLatestCreated = 0;
    sweepOwnExpiredRooms(querySnapshot);

    querySnapshot.forEach((doc) => {
        const data = doc.data() as Room;
        const createdAtNum = ensureNumber(data.createdAt);
        const lastActivityNum = ensureNumber(data.lastActivity);

        if (createdAtNum > activeRoomsLatestCreated) {
            activeRoomsLatestCreated = createdAtNum;
        }

        if (now - lastActivityNum > ROOM_TIMEOUT_MS) return;

        const allPlayers = Object.values(data.players || {});
        const activePlayers = allPlayers.filter(p => {
            const lastSeen = ensureNumber(p.lastSeen || p.joinedAt);
            const isNotStale = (now - lastSeen) < 120000;
            return !p.isDisconnected && isNotStale;
        });

        if (data.status === 'playing' && activePlayers.length === 0) {
            return;
        }

        if (allPlayers.length > 0) {
            rooms.push({
                id: doc.id,
                name: data.name,
                status: data.status,
                playerCount: allPlayers.length,
                maxPlayers: data.maxPlayers || MAX_PLAYERS,
                isPrivate: data.isPrivate
            });
        }
    });

    return {
        rooms,
        latestCreatedAt: activeRoomsLatestCreated > 0 ? activeRoomsLatestCreated : undefined
    };
}

export async function fetchPublicRoomsList(): Promise<{ rooms: RoomSummary[], latestCreatedAt?: number, unavailable?: boolean }> {
    const user = await authService.ensureUser();
    if (!user) {
        logService.error('[RoomService] Немає користувача — перелік кімнат не читається');
        roomListState.lastPublicRoomsProblem = classifyNetProblem(new AuthError('Authentication required'), { fallbackKey: 'onlineMenu.errors.fetchFailed' });
        return { rooms: [], unavailable: true };
    }

    try {
        const [querySnapshot, statsData] = await withRetry(() => roomFirestoreService.getPublicRoomsQuerySnapshot(), { attempts: 2, baseDelayMs: 300 });
        const result = processRoomsSnapshot(querySnapshot);
        const finalLatestCreatedAt = Math.max(result.latestCreatedAt || 0, statsData?.lastRoomCreatedAt || 0);
        roomListState.lastPublicRoomsProblem = null;
        return { rooms: result.rooms, latestCreatedAt: finalLatestCreatedAt > 0 ? finalLatestCreatedAt : undefined };
    } catch (error) {
        errorHandlerService.handle(error, { context: 'RoomService:GetPublicRooms', showToast: false });
        roomListState.lastPublicRoomsProblem = classifyNetProblem(error, { fallbackKey: 'onlineMenu.errors.fetchFailed' });
        return { rooms: [], unavailable: true };
    }
}

export function watchPublicRoomsList(callback: (data: { rooms: RoomSummary[], latestCreatedAt?: number, unavailable?: boolean }) => void): Unsubscribe {
    let stop: Unsubscribe | null = null;
    let cancelled = false;

    void authService.ensureUser().then((user) => {
        if (cancelled) return;
        if (!user) {
            logService.error('[RoomService] Немає користувача — живий перелік не відкривається');
            roomListState.lastPublicRoomsProblem = classifyNetProblem(new AuthError('Authentication required'), { fallbackKey: 'onlineMenu.errors.fetchFailed' });
            callback({ rooms: [], unavailable: true });
            return;
        }

        stop = roomFirestoreService.subscribeToPublicRooms(
            (snapshot) => {
                roomListState.lastPublicRoomsProblem = null;
                callback(processRoomsSnapshot(snapshot));
            },
            (error) => {
                errorHandlerService.handle(error, { context: 'RoomService:SubscribePublicRooms', showToast: false });
                roomListState.lastPublicRoomsProblem = classifyNetProblem(error, { fallbackKey: 'onlineMenu.errors.fetchFailed' });
                callback({ rooms: [], unavailable: true });
            }
        );
    });

    return () => { cancelled = true; stop?.(); stop = null; };
}
