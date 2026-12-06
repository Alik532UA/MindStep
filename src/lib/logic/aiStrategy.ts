import { calculateAvailableMoves, isCellBlocked, type MoveCalculationSettings } from './availableMovesLogic';
import { MoveDirection, Piece, type MoveDirectionType } from '../models/Piece';

export type AiDifficulty = 'beginner' | 'experienced' | 'pro';

export interface AiBoardMove {
	direction: MoveDirectionType;
	distance: number;
	row: number;
	col: number;
	isPenalty: boolean;
}

export interface AiDecisionInput {
	playerRow: number | null;
	playerCol: number | null;
	boardSize: number;
	cellVisitCounts: Record<string, number>;
	moveHistory: Array<{ lastMove?: { player: number; direction: string; distance: number } | null }>;
	players: Array<{ type?: string }>;
	currentPlayerIndex: number;
	settings: MoveCalculationSettings & { gameMode?: string | null };
	randomFn?: () => number;
}

export function resolveAiDifficulty(gameMode?: string | null): AiDifficulty {
	if (!gameMode) return 'experienced';
	if (gameMode.includes('beginner')) return 'beginner';
	if (gameMode.includes('pro')) return 'pro';
	return 'experienced';
}

function nextVisitMap(
	fromRow: number,
	fromCol: number,
	visits: Record<string, number>,
	settings: MoveCalculationSettings
): Record<string, number> {
	if (!settings.blockModeEnabled) return visits;
	const key = `${fromRow}-${fromCol}`;
	return { ...visits, [key]: (visits[key] || 0) + 1 };
}

function centerScore(row: number, col: number, boardSize: number): number {
	const mid = (boardSize - 1) / 2;
	return (boardSize - 1) - (Math.abs(row - mid) + Math.abs(col - mid));
}

/** Швидкий підрахунок кількості досяжних відкритих клітинок (BFS). */
function countReachableCells(
	startRow: number,
	startCol: number,
	boardSize: number,
	visits: Record<string, number>,
	settings: MoveCalculationSettings
): number {
	if (!settings.blockModeEnabled) return boardSize * boardSize;
	const seen = new Set<string>([`${startRow}-${startCol}`]);
	const queue: Array<[number, number]> = [[startRow, startCol]];
	const dirs = Object.values(MoveDirection) as MoveDirectionType[];

	for (let head = 0; head < queue.length; head++) {
		const [r, c] = queue[head];
		const piece = new Piece(r, c, boardSize);
		for (const dir of dirs) {
			for (let dist = 1; dist < boardSize; dist++) {
				const pos = piece.calculateNewPosition(dir, dist);
				if (!piece.isValidPosition(pos.row, pos.col)) break;
				const key = `${pos.row}-${pos.col}`;
				if (seen.has(key) || isCellBlocked(pos.row, pos.col, visits, settings)) continue;
				seen.add(key);
				queue.push([pos.row, pos.col]);
			}
		}
	}
	return seen.size;
}

function legalMovesFrom(
	row: number,
	col: number,
	boardSize: number,
	visits: Record<string, number>,
	players: Array<{ type?: string }>,
	currentPlayerIndex: number,
	settings: MoveCalculationSettings
): AiBoardMove[] {
	return calculateAvailableMoves({
		playerRow: row,
		playerCol: col,
		boardSize,
		cellVisitCounts: visits,
		moveHistory: [],
		players,
		currentPlayerIndex,
		settings
	});
}

function evaluateProMove(
	move: AiBoardMove,
	fromRow: number,
	fromCol: number,
	input: AiDecisionInput,
	deadlineMs: number
): number {
	const { boardSize, cellVisitCounts, players, currentPlayerIndex, settings } = input;
	const visits1 = nextVisitMap(fromRow, fromCol, cellVisitCounts, settings);
	const nextIdx = players.length > 0 ? (currentPlayerIndex + 1) % players.length : 0;
	const replyMoves = legalMovesFrom(move.row, move.col, boardSize, visits1, players, nextIdx, settings);
	if (replyMoves.length === 0) return -1000;

	const area1 = countReachableCells(move.row, move.col, boardSize, visits1, settings);
	let bestReplyScore = 0;

	if (Date.now() < deadlineMs) {
		const visits2 = nextVisitMap(move.row, move.col, visits1, settings);
		const replyIdx = players.length > 0 ? (nextIdx + 1) % players.length : 0;
		const sample = replyMoves.slice(0, 12);
		let worstSecondMobility = Infinity;
		for (const reply of sample) {
			if (Date.now() >= deadlineMs) break;
			const grandMoves = legalMovesFrom(reply.row, reply.col, boardSize, visits2, players, replyIdx, settings);
			if (grandMoves.length < worstSecondMobility) worstSecondMobility = grandMoves.length;
		}
		if (Number.isFinite(worstSecondMobility)) {
			bestReplyScore = worstSecondMobility * 2.5;
		}
	}

	return area1 * 4 + replyMoves.length * 2 + bestReplyScore + centerScore(move.row, move.col, boardSize) * 1.5;
}

function evaluateExperiencedMove(
	move: AiBoardMove,
	fromRow: number,
	fromCol: number,
	input: AiDecisionInput
): number {
	const { boardSize, cellVisitCounts, players, currentPlayerIndex, settings } = input;
	const visits1 = nextVisitMap(fromRow, fromCol, cellVisitCounts, settings);
	const nextIdx = players.length > 0 ? (currentPlayerIndex + 1) % players.length : 0;
	const replyMoves = legalMovesFrom(move.row, move.col, boardSize, visits1, players, nextIdx, settings);
	if (replyMoves.length === 0) return -500;
	return replyMoves.length * 3 + centerScore(move.row, move.col, boardSize) * 1.5;
}

export function selectAiMove(input: AiDecisionInput): { direction: MoveDirectionType; distance: number } | null {
	const { playerRow, playerCol, boardSize, cellVisitCounts, moveHistory, players, currentPlayerIndex, settings } = input;
	if (playerRow === null || playerCol === null) return null;

	const moves = calculateAvailableMoves({
		playerRow,
		playerCol,
		boardSize,
		cellVisitCounts,
		moveHistory,
		players,
		currentPlayerIndex,
		settings
	});
	if (moves.length === 0) return null;
	if (moves.length === 1) return { direction: moves[0].direction, distance: moves[0].distance };

	const rand = input.randomFn ?? Math.random;
	const difficulty = resolveAiDifficulty(settings.gameMode);
	const deadlineMs = Date.now() + 80;

	let bestMove = moves[0];
	let bestScore = -Infinity;

	for (const move of moves) {
		let score: number;
		if (difficulty === 'pro') {
			score = evaluateProMove(move, playerRow, playerCol, input, deadlineMs) + rand() * 0.05;
		} else if (difficulty === 'experienced') {
			score = evaluateExperiencedMove(move, playerRow, playerCol, input) + rand() * 0.1;
		} else {
			const visits1 = nextVisitMap(playerRow, playerCol, cellVisitCounts, settings);
			const nextIdx = players.length > 0 ? (currentPlayerIndex + 1) % players.length : 0;
			const hasExit = legalMovesFrom(move.row, move.col, boardSize, visits1, players, nextIdx, settings).length > 0;
			score = (hasExit ? 10 : -100) + centerScore(move.row, move.col, boardSize) * 0.4 + rand() * 4;
		}
		if (score > bestScore) {
			bestScore = score;
			bestMove = move;
		}
	}

	return { direction: bestMove.direction, distance: bestMove.distance };
}
