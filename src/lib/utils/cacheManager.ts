import { storageService } from '#lib/services/storage.ts';

export interface ClearCacheOptions {
  /** Зберегти тему, стиль та мову. */
  keepAppearance?: boolean;
  /** Зберегти всі налаштування гри. */
  keepSettings?: boolean;
}

/**
 * Очищує сховище MindStep через фасад, зберігаючи вказані логічні ключі.
 */
export function clearCache(options: ClearCacheOptions = {}): void {
  const keysToKeep = new Set<string>();

  if (options.keepAppearance) {
    keysToKeep.add('theme');
    keysToKeep.add('style');
    keysToKeep.add('lang');
    keysToKeep.add('font');
    keysToKeep.add('app-settings'); // Новий формат налаштувань застосунку
  }

  if (options.keepSettings) {
    keysToKeep.add('game-settings');
    keysToKeep.add('showMoves');
    keysToKeep.add('showBoard');
    keysToKeep.add('speechEnabled');
    keysToKeep.add('selectedVoiceURI');
    keysToKeep.add('blockModeEnabled');
    keysToKeep.add('showPiece');
    keysToKeep.add('blockOnVisitCount');
    keysToKeep.add('keybindings');
    keysToKeep.add('keyConflictResolution');
  }

  const isBrowser = typeof window !== 'undefined';
  if (!isBrowser) return;

  storageService.clearExcept(keysToKeep);

  // Перезавантажуємо сторінку, щоб застосувати зміни
  location.reload();
}
