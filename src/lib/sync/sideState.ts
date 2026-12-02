import type { SyncableGameState, VoteType } from './gameStateSync.interface';
import type { GameOverPayload } from '#lib/stores/gameOverState.svelte.ts';

export interface RawSideDoc {
	vote?: VoteType;
	finishRequested?: boolean;
	claim?: SyncableGameState['noMovesClaim'];
	over?: GameOverPayload;
	segment?: number;
	seed?: number;
}

export interface ComputedSideState {
	votes: Record<string, VoteType>;
	finishRequests: Record<string, boolean>;
	claim: SyncableGameState['noMovesClaim'];
	over: GameOverPayload | null;
}

/**
 * Filters `rooms/{id}/votes/{playerId}` snapshots by current match `segment` and `seed`.
 * Prevents stale guest votes/claims/game-over flags (which host cannot delete under
 * owner-only Firestore rules) from leaking across "continue" segments or rematches.
 */
export function computeSideState(
	docs: ReadonlyMap<string, RawSideDoc>,
	segment: number,
	seed: number | undefined
): ComputedSideState {
	const votes: Record<string, VoteType> = {};
	const finishRequests: Record<string, boolean> = {};
	let claim: SyncableGameState['noMovesClaim'] = null;
	let over: GameOverPayload | null = null;

	for (const [id, data] of docs.entries()) {
		if (data.segment !== undefined && data.segment !== segment) continue;
		if (seed !== undefined && seed !== 0 && data.seed !== undefined && data.seed !== seed) {
			continue;
		}
		if (data.vote) votes[id] = data.vote;
		if (data.finishRequested) finishRequests[id] = true;
		if (data.claim) claim = data.claim;
		if (data.over) over = data.over;
	}

	return { votes, finishRequests, claim, over };
}
