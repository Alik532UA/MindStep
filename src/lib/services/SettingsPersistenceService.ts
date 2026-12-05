// src/lib/services/SettingsPersistenceService.ts
import { logService } from "./logService.svelte";
import { defaultGameSettings } from '../stores/gameSettingsDefaults';
import type { GameSettingsState } from '../stores/gameSettingsTypes';
import { GameSettingsSchema } from '../schemas/gameSettingsSchema';
import { isObject, sessionService, storageService } from './storage';

const isBrowser = typeof window !== 'undefined';
const GAME_SETTINGS_KEY = 'gameSettings';
const SETTINGS_VERSION = 2;

export const settingsPersistenceService = {
  load(): GameSettingsState {
    if (!isBrowser) return defaultGameSettings;

    try {
      const storedSettings = storageService.getJSON<object>(GAME_SETTINGS_KEY, isObject);
      if (!storedSettings) return defaultGameSettings;
      
      // Валідація через Zod
      const validationResult = GameSettingsSchema.safeParse(storedSettings);
      
      if (!validationResult.success) {
        logService.error('[SettingsPersistenceService] Invalid settings in storage. Falling back to defaults.', validationResult.error.format());
        return defaultGameSettings;
      }

      const { version, ...gameSettings } = validationResult.data as GameSettingsState & { version?: number };

      // Міграція версій (якщо потрібно)
      if (!version || version < SETTINGS_VERSION) {
        logService.init(`[SettingsPersistenceService] Migrating settings from version ${version || 0} to ${SETTINGS_VERSION}`);
        // Тут можна додати специфічну логіку міграції, якщо структура змінилася кардинально
      }

      return gameSettings as GameSettingsState;
    } catch (error) {
      logService.error('Error loading game settings:', error);
      return defaultGameSettings;
    }
  },

  save(settings: GameSettingsState) {
    if (!isBrowser) return;
    
    const stateToPersist = { ...settings, version: SETTINGS_VERSION };

    if (settings.gameMode) {
      sessionService.set('gameMode', settings.gameMode);
    } else {
      sessionService.remove('gameMode');
    }

    logService.state('Saving game settings to storageService:', stateToPersist);
    storageService.setJSON(GAME_SETTINGS_KEY, stateToPersist);
  }
};
