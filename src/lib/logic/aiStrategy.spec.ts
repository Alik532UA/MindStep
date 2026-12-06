import { describe, expect, it } from 'vitest';
import { resolveAiDifficulty, selectAiMove } from './aiStrategy';

describe('aiStrategy', () => {
	it('розпізнає рівень складності з gameMode', () => {
		expect(resolveAiDifficulty('virtual-player-beginner')).toBe('beginner');
		expect(resolveAiDifficulty('beginner')).toBe('beginner');
		expect(resolveAiDifficulty('virtual-player-experienced')).toBe('experienced');
		expect(resolveAiDifficulty('virtual-player-pro')).toBe('pro');
		expect(resolveAiDifficulty('pro')).toBe('pro');
		expect(resolveAiDifficulty(null)).toBe('experienced');
	});

	it('повертає null, коли доступних ходів немає', () => {
		const blockedAll: Record<string, number> = {};
		for (let r = 0; r < 3; r++) {
			for (let c = 0; c < 3; c++) blockedAll[`${r}-${c}`] = 2;
		}
		const move = selectAiMove({
			playerRow: 1,
			playerCol: 1,
			boardSize: 3,
			cellVisitCounts: blockedAll,
			moveHistory: [],
			players: [{ type: 'ai' }, { type: 'human' }],
			currentPlayerIndex: 0,
			settings: { blockModeEnabled: true, blockOnVisitCount: 0, gameMode: 'virtual-player-pro' }
		});
		expect(move).toBeNull();
	});

	it('experienced та pro уникають тупикової клітинки в blockMode', () => {
		// На дошці 3x3 із (1,1) усе заблоковано, окрім (0,0) [тупик] і (0,2) -> (1,2) -> (2,2) [відкрита гілка].
		const visits: Record<string, number> = {
			'0-1': 1,
			'1-0': 1,
			'2-0': 1,
			'2-1': 1
		};
		// З (0,0) не лишається виходів (0-1 і 1-0 заблоковані, 1-1 блокується відходом).
		// З (0,2) можна йти далі в (1,2), (2,2).
		const proMove = selectAiMove({
			playerRow: 1,
			playerCol: 1,
			boardSize: 3,
			cellVisitCounts: visits,
			moveHistory: [],
			players: [{ type: 'ai' }, { type: 'human' }],
			currentPlayerIndex: 0,
			settings: { blockModeEnabled: true, blockOnVisitCount: 0, gameMode: 'virtual-player-pro' },
			randomFn: () => 0
		});
		expect(proMove).not.toEqual({ direction: 'up-left', distance: 1 });

		const expMove = selectAiMove({
			playerRow: 1,
			playerCol: 1,
			boardSize: 3,
			cellVisitCounts: visits,
			moveHistory: [],
			players: [{ type: 'ai' }, { type: 'human' }],
			currentPlayerIndex: 0,
			settings: { blockModeEnabled: true, blockOnVisitCount: 0, gameMode: 'virtual-player-experienced' },
			randomFn: () => 0
		});
		expect(expMove).not.toEqual({ direction: 'up-left', distance: 1 });
	});

	it('pro віддає перевагу більшій досяжній компоненті над ізольованим кутом', () => {
		// 4x4: центр (1,1), заблоковано смугу (1,0) і (0,1), тому (0,0) має вихід лише через діагональ?
		// Заблокуємо (0,1), (1,0), (2,1): (0,0) має меншу досяжність, а (1,2) відкриває праву половину (2x4).
		const visits: Record<string, number> = {
			'0-1': 1,
			'1-0': 1,
			'2-0': 1,
			'3-0': 1,
			'3-1': 1
		};
		const move = selectAiMove({
			playerRow: 1,
			playerCol: 1,
			boardSize: 4,
			cellVisitCounts: visits,
			moveHistory: [],
			players: [{ type: 'ai' }, { type: 'human' }],
			currentPlayerIndex: 0,
			settings: { blockModeEnabled: true, blockOnVisitCount: 0, gameMode: 'virtual-player-pro' },
			randomFn: () => 0
		});
		expect(move).not.toBeNull();
		expect(move).not.toEqual({ direction: 'up-left', distance: 1 });
	});
});
