import { describe, expect, it, vi } from 'vitest';
import { GameEventBus } from './gameEventBus';

describe('GameEventBus: шина подій гри', () => {
  it('доставляє подію з payload підписнику', () => {
    const bus = new GameEventBus();
    const handler = vi.fn();

    bus.subscribe('BoardResizeConfirmed', handler);
    bus.dispatch('BoardResizeConfirmed', { newSize: 5 });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({ newSize: 5 });
  });

  it('доставляє void подію без аргументів', () => {
    const bus = new GameEventBus();
    const handler = vi.fn();

    bus.subscribe('GAME_RESET', handler);
    bus.dispatch('GAME_RESET');

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(undefined);
  });

  it('функція відписки коректно видаляє лише відповідного підписника', () => {
    const bus = new GameEventBus();
    const handler1 = vi.fn();
    const handler2 = vi.fn();

    const unsubscribe1 = bus.subscribe('GAME_RESET', handler1);
    bus.subscribe('GAME_RESET', handler2);

    bus.dispatch('GAME_RESET');
    expect(handler1).toHaveBeenCalledTimes(1);
    expect(handler2).toHaveBeenCalledTimes(1);

    unsubscribe1();

    bus.dispatch('GAME_RESET');
    expect(handler1).toHaveBeenCalledTimes(1);
    expect(handler2).toHaveBeenCalledTimes(2);
  });

  it('повторний виклик unsubscribe безпечний і не ламає шину', () => {
    const bus = new GameEventBus();
    const handler = vi.fn();

    const unsubscribe = bus.subscribe('GAME_RESET', handler);
    unsubscribe();
    expect(() => unsubscribe()).not.toThrow();
  });

  it('clearListeners видаляє підписників для обраної події або для всіх подій', () => {
    const bus = new GameEventBus();
    const resetHandler = vi.fn();
    const resizeHandler = vi.fn();

    bus.subscribe('GAME_RESET', resetHandler);
    bus.subscribe('BoardResizeConfirmed', resizeHandler);

    bus.clearListeners('GAME_RESET');
    bus.dispatch('GAME_RESET');
    bus.dispatch('BoardResizeConfirmed', { newSize: 4 });

    expect(resetHandler).not.toHaveBeenCalled();
    expect(resizeHandler).toHaveBeenCalledTimes(1);

    bus.clearListeners();
    bus.dispatch('BoardResizeConfirmed', { newSize: 5 });
    expect(resizeHandler).toHaveBeenCalledTimes(1);
  });

  it('dispatch події без підписників не викликає помилок', () => {
    const bus = new GameEventBus();
    expect(() => bus.dispatch('GAME_RESET')).not.toThrow();
    expect(() => bus.dispatch('BoardResizeConfirmed', { newSize: 3 })).not.toThrow();
  });
});
