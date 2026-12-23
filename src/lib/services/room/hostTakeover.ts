import type { OnlinePlayer, Room } from '#lib/types/online.ts';
import { ensureNumber } from '#lib/utils/timeUtils.ts';

/**
 * ХТО Й КОЛИ ЗАМІНЯЄ ЗНИКЛОГО ГОСПОДАРЯ. Чисті рішення; запис робить
 * `roomPlayerService.takeOverRoom`, а право на нього тримає правило `hostTakeover()`.
 */

/** Довше за дві хвилини з правила: рівно на межі вирішувала б різниця годинників. */
const HOST_GONE_MS = 125_000;

type Seat = Pick<OnlinePlayer, 'id' | 'joinedAt' | 'lastSeen'>;
type Seats = Pick<Room, 'hostId' | 'status'> & { players: Record<string, Seat> };

const pulseOf = (player: Seat): number =>
	ensureNumber(player.lastSeen || player.joinedAt);

/** Лише під час партії: у лобі пульсу немає, і кожен мав би вигляд зниклого. */
export function isHostGone(room: Seats, now = Date.now()): boolean {
	if (room.status !== 'playing') return false;
	const host = room.players[room.hostId];
	return !host || now - pulseOf(host) > HOST_GONE_MS;
}

/** Скільки секунд ще чекати, доки господаря можна буде замінити. */
export function secondsUntilHostGone(room: Seats, now = Date.now()): number {
	const host = room.players[room.hostId];
	return host ? Math.max(0, Math.ceil((pulseOf(host) + HOST_GONE_MS - now) / 1000)) : 0;
}

/**
 * Хто стає господарем: перший за часом входу з тих, хто подає пульс.
 *
 * Один, а не всі одразу: решта побачить його з бази. Якщо й він замовкне, його
 * пульс застаріє, і черга дійде до наступного. Себе (`me`) вважаємо живим.
 */
export function nextHostId(room: Seats, me: string, silentMs: number, now = Date.now()): string | undefined {
	return Object.values(room.players)
		.filter((p) => p.id !== room.hostId && (p.id === me || now - pulseOf(p) < silentMs))
		.sort((a, b) => ensureNumber(a.joinedAt) - ensureNumber(b.joinedAt) || (a.id < b.id ? -1 : 1))[0]?.id;
}
