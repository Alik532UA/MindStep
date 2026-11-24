import { describe, expect, it } from 'vitest';
import { computeSideState, type RawSideDoc } from './sideState';

describe('computeSideState (segment & seed scoping for owner-only votes)', () => {
	it('ignores stale guest vote, claim, and gameOver from earlier segments or rematches', () => {
		const docs = new Map<string, RawSideDoc>([
			['host', { vote: 'continue', segment: 1, seed: 100 }],
			[
				'guest',
				{
					vote: 'finish',
					finishRequested: true,
					claim: { playerId: 'guest', turn: 5 } as never,
					over: { reasonKey: 'modal.gameOverReasonOut' } as never,
					segment: 0,
					seed: 100
				}
			]
		]);

		const seg1 = computeSideState(docs, 1, 100);
		expect(seg1.votes).toEqual({ host: 'continue' });
		expect(seg1.finishRequests).toEqual({});
		expect(seg1.claim).toBeNull();
		expect(seg1.over).toBeNull();

		const rematch = computeSideState(docs, 1, 200);
		expect(rematch.votes).toEqual({});
	});

	it('includes matching segment and seed entries as well as legacy unscoped docs', () => {
		const docs = new Map<string, RawSideDoc>([
			['guest', { vote: 'continue', segment: 2, seed: 555 }],
			['legacy', { finishRequested: true }]
		]);

		const res = computeSideState(docs, 2, 555);
		expect(res.votes).toEqual({ guest: 'continue' });
		expect(res.finishRequests).toEqual({ legacy: true });
	});
});
