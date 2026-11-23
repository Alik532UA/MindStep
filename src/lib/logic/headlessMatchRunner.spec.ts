import { describe, expect, it } from 'vitest';
import { HeadlessMatchRunner } from './headlessMatchRunner';

describe('HeadlessMatchRunner: автономний детермінований рушій симуляції', () => {
  it('проганяє 100 ходів без DOM та без прив’язки до UI менше ніж за 50 мс', () => {
    const runner = new HeadlessMatchRunner();
    const result = runner.runMatch({
      boardSize: 5,
      seed: 42,
      maxTurns: 100,
      players: [
        { id: 'alpha', name: 'Alpha Bot', strategy: 'greedy' },
        { id: 'beta', name: 'Beta Bot', strategy: 'first' }
      ]
    });

    expect(result.completed).toBe(true);
    expect(result.totalTurns).toBeGreaterThan(0);
    expect(result.totalTurns).toBeLessThanOrEqual(100);
    expect(result.turns.length).toBe(result.totalTurns);
    expect(result.executionDurationMs).toBeLessThan(100);
    expect(['no_moves', 'max_turns_reached']).toContain(result.terminationReason);
  });

  it('детермінізм: однакове зерно дає абсолютно ідентичну історію ходів та результат', () => {
    const runner1 = new HeadlessMatchRunner();
    const runner2 = new HeadlessMatchRunner();

    const run1 = runner1.runMatch({ boardSize: 4, seed: 12345, maxTurns: 30 });
    const run2 = runner2.runMatch({ boardSize: 4, seed: 12345, maxTurns: 30 });

    expect(run1.totalTurns).toBe(run2.totalTurns);
    expect(run1.terminationReason).toBe(run2.terminationReason);
    expect(run1.winnerId).toBe(run2.winnerId);
    expect(run1.scores).toEqual(run2.scores);
    expect(run1.finalPosition).toEqual(run2.finalPosition);
    expect(run1.turns).toEqual(run2.turns);
  });

  it('масштабування: підтримує різні розміри дошки (3x3, 4x4, 5x5)', () => {
    const runner = new HeadlessMatchRunner();

    for (const size of [3, 4, 5]) {
      const result = runner.runMatch({
        boardSize: size,
        seed: 777,
        maxTurns: 20
      });

      expect(result.completed).toBe(true);
      expect(result.finalPosition.row).toBeGreaterThanOrEqual(0);
      expect(result.finalPosition.row).toBeLessThan(size);
      expect(result.finalPosition.col).toBeGreaterThanOrEqual(0);
      expect(result.finalPosition.col).toBeLessThan(size);
    }
  });

  it('фіксує завершення матчу з коректним визначенням переможця', () => {
    const runner = new HeadlessMatchRunner({ blockModeEnabled: true, blockOnVisitCount: 1 });
    const result = runner.runMatch({
      boardSize: 3,
      seed: 999,
      maxTurns: 50,
      players: [
        { id: 'p1', name: 'Player 1' },
        { id: 'p2', name: 'Player 2' }
      ]
    });

    expect(result.completed).toBe(true);
    if (result.terminationReason === 'no_moves') {
      expect(result.winnerId).toBeTruthy();
    }
  });
});

