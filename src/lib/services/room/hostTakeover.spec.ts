// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Room } from '#lib/types/online.ts';
import { isHostGone, nextHostId, secondsUntilHostGone } from './hostTakeover';

/** Господар мовчить `silent` мс; гості зайшли по черзі, `b` раніше за `c`. */
const room = (silent: number, status: Room['status'] = 'playing', pulses: Partial<Record<'b' | 'c', number>> = {}) => {
	const now = 1_000_000;
	const seat = (id: string, joinedAt: number, lastSeen: number) => ({ id, name: id, color: '#fff', isReady: true, joinedAt, lastSeen });
	return {
		now,
		room: {
			hostId: 'a',
			status,
			players: {
				a: seat('a', 1, now - silent),
				c: seat('c', 3, now - (pulses.c ?? 0)),
				b: seat('b', 2, now - (pulses.b ?? 0))
			}
		}
	};
};

describe('заміна зниклого господаря', () => {
	it('дві хвилини мовчання під час партії, але не в лобі', () => {
		const gone = room(130_000);
		expect(isHostGone(gone.room, gone.now)).toBe(true);
		const brief = room(60_000);
		expect(isHostGone(brief.room, brief.now)).toBe(false);
		expect(secondsUntilHostGone(brief.room, brief.now)).toBe(65);
		const lobby = room(600_000, 'waiting');
		expect(isHostGone(lobby.room, lobby.now)).toBe(false);
	});

	it('місце займає рівно один — перший за часом входу', () => {
		const { room: seats, now } = room(130_000);
		expect(nextHostId(seats, 'b', 15_000, now)).toBe('b');
		expect(nextHostId(seats, 'c', 15_000, now)).toBe('b');
	});

	it('якщо й перший мовчить, черга доходить до наступного', () => {
		const { room: seats, now } = room(130_000, 'playing', { b: 60_000 });
		expect(nextHostId(seats, 'c', 15_000, now)).toBe('c');
	});
});
