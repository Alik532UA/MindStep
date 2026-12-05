import type { GameSettingsState } from './gameSettingsTypes';

export const legacyPresetConfigurations: Record<
    'beginner' | 'experienced' | 'pro' | 'timed' | 'local' | 'online' | 'observer',
    Partial<GameSettingsState>
> = {
    beginner: {
        gameMode: 'virtual-player-beginner', // Auto-migrate to new preset
        blockModeEnabled: false,
        autoHideBoard: false,
        speechEnabled: false,
        rememberGameMode: true,
        speechRate: 1,
        shortSpeech: false,
        speechFor: {
            player: true,
            computer: true,
            onlineMyMove: false,
            onlineOpponentMove: true
        },
        showGameInfoWidget: 'shown',
        showBoard: true,
        showPiece: true,
        showMoves: true,
    },
    experienced: {
        gameMode: 'experienced', // Context-dependent migration needed
        blockModeEnabled: false,
        autoHideBoard: true,
        speechEnabled: true,
        rememberGameMode: true,
        speechRate: 1.4,
        shortSpeech: true,
        speechFor: {
            player: false,
            computer: true,
            onlineMyMove: false,
            onlineOpponentMove: true
        },
        showGameInfoWidget: 'compact',
    },
    pro: {
        gameMode: 'pro', // Context-dependent migration needed
        blockModeEnabled: true,
        autoHideBoard: true,
        speechEnabled: true,
        rememberGameMode: true,
        speechRate: 1.6,
        shortSpeech: true,
        speechFor: {
            player: false,
            computer: true,
            onlineMyMove: false,
            onlineOpponentMove: true
        },
        showGameInfoWidget: 'compact',
    },
    timed: {
        gameMode: 'virtual-player-timed', // Auto-migrate
        autoHideBoard: true,
        blockModeEnabled: true,
        speechEnabled: false,
        showGameInfoWidget: 'compact',
        speechRate: 1.6,
        shortSpeech: true,
        speechFor: {
            player: false,
            computer: true,
            onlineMyMove: false,
            onlineOpponentMove: true
        },
    },
    local: {
        gameMode: 'local-pro', // Default local preset
        autoHideBoard: true,
        blockModeEnabled: true,
        speechEnabled: false,
        showGameInfoWidget: 'compact',
        speechRate: 1.6,
        shortSpeech: true,
        speechFor: {
            player: false,
            computer: true,
            onlineMyMove: false,
            onlineOpponentMove: true
        },
    },
    online: {
        gameMode: 'online-pro', // Default online preset
        autoHideBoard: true,
        blockModeEnabled: true,
        speechEnabled: false,
        showGameInfoWidget: 'compact',
        speechRate: 1.6,
        shortSpeech: true,
        speechFor: {
            player: false,
            computer: true,
            onlineMyMove: false,
            onlineOpponentMove: true
        },
    },
    observer: {
        gameMode: 'local-observer', // Auto-migrate
        autoHideBoard: false,
        blockModeEnabled: false,
        speechEnabled: false,
        showGameInfoWidget: 'compact',
        speechRate: 1.6,
        shortSpeech: true,
        speechFor: {
            player: false,
            computer: true,
            onlineMyMove: false,
            onlineOpponentMove: true
        },
    },
};
