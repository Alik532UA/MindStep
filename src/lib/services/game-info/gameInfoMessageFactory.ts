import type { PlayerState } from '#lib/stores/playerState.svelte.ts';
import type { UiState } from "#lib/types/uiState.ts";
import type { TranslationKey } from "#lib/types/i18n.ts";
import type { GameSettingsState } from '#lib/stores/gameSettingsTypes.ts';
import { getPlayerNameStyle, createTurnAndPlayerMoveMessage } from './gameInfoTurnMessages';

export interface GameInfoContext {
    playerState: PlayerState;
    isGameOver: boolean;
    isFirstMove: boolean;
    lastComputerMove: { direction: string; distance: number } | null;
    lastPlayerMove: { direction: string; distance: number } | null;
    isPlayerTurn: boolean;
    translate: (key: TranslationKey, values?: Record<string, string | number>) => string;
    isCompact: boolean;
    gameSettings: GameSettingsState | Record<string, unknown>;
    uiState: UiState;
}

export type GameInfoLinePart =
    | { type: 'text'; content: string }
    | { type: 'player'; name: string; style: string };

export type GameInfoMessage =
    | { type: 'SIMPLE'; content: string }
    | { type: 'COMPACT_COMPUTER_MOVE'; part1: string; move: string; part2: string }
    | { type: 'STRUCTURED'; lines: Array<{ type: 'line'; parts: GameInfoLinePart[] }> };

const directionArrows: Record<string, string> = {
    "up-left": "↖", up: "↑", "up-right": "↗", left: "←", right: "→", "down-left": "↙", down: "↓", "down-right": "↘"
};

export function createGameInfoMessage(ctx: GameInfoContext): GameInfoMessage {
    const {
        playerState,
        isGameOver,
        isFirstMove,
        lastComputerMove,
        isPlayerTurn,
        translate: t,
        isCompact,
        gameSettings,
        uiState,
    } = ctx;

    if (!playerState || !playerState.players || playerState.players.length === 0) {
        return { type: "SIMPLE" as const, content: "" };
    }

    const humanPlayersCount = playerState.players.filter(
        (p) => p?.type === "human",
    ).length;
    const isLocalGame = humanPlayersCount > 1;
    const currentPlayer = playerState.players[playerState.currentPlayerIndex];

    if (!currentPlayer) {
        return { type: "SIMPLE" as const, content: t("gameBoard.gameInfo.gameStarted") };
    }

    if (isGameOver)
        return { type: "SIMPLE" as const, content: t("gameBoard.gameInfo.gameOver") };

    if (isFirstMove) {
        if (uiState.intendedGameType === "online") {
            if (isPlayerTurn) {
                return {
                    type: "SIMPLE" as const,
                    content: `${t("gameBoard.gameInfo.firstMove")}\n${t("gameBoard.gameInfo.yourTurnToMakeAMove")}`,
                };
            } else {
                return {
                    type: "STRUCTURED" as const,
                    lines: [
                        {
                            type: "line" as const,
                            parts: [
                                {
                                    type: "text" as const,
                                    content: t("gameBoard.gameInfo.firstMove"),
                                },
                            ],
                        },
                        {
                            type: "line" as const,
                            parts: [
                                { type: "text" as const, content: t("gameBoard.gameInfo.nowTurn") + ": " },
                                {
                                    type: "player" as const,
                                    name: currentPlayer.name,
                                    style: getPlayerNameStyle(
                                        playerState.players,
                                        currentPlayer.name,
                                    ),
                                },
                            ],
                        },
                    ],
                };
            }
        }

        if (isLocalGame) {
            return {
                type: "STRUCTURED" as const,
                lines: [
                    {
                        type: "line" as const,
                        parts: [
                            {
                                type: "text" as const,
                                content: t("gameBoard.gameInfo.firstMove"),
                            },
                        ],
                    },
                    {
                        type: "line" as const,
                        parts: [
                            {
                                type: "player" as const,
                                name: currentPlayer.name,
                                style: getPlayerNameStyle(
                                    playerState.players,
                                    currentPlayer.name,
                                ),
                            },
                            {
                                type: "text" as const,
                                content:
                                    ", " +
                                    t(
                                        "gameBoard.gameInfo.yourTurnToMakeAMove",
                                    ).toLowerCase(),
                            },
                        ],
                    },
                ],
            };
        }

        let message = `${t("gameBoard.gameInfo.firstMove")}\n`;
        if (gameSettings.gameMode !== "beginner") {
            message += `${t("gameBoard.gameInfo.rememberPieceLocation")}\n`;
        }
        message += t("gameBoard.gameInfo.yourTurnToMakeAMove");
        return { type: "SIMPLE" as const, content: message };
    }

    if (lastComputerMove) {
        const directionKey = lastComputerMove.direction.replace(
            /-(\w)/g,
            (_: string, c: string) => c.toUpperCase(),
        );
        const direction = t(`gameBoard.directions.${directionKey}` as TranslationKey);
        const distance = lastComputerMove.distance;

        if (isCompact) {
            return {
                type: "COMPACT_COMPUTER_MOVE" as const,
                part1: t("gameBoard.gameInfo.computerMadeMovePart1"),
                move: `${directionArrows[lastComputerMove.direction] || "?"}${distance}`,
                part2: t("gameBoard.gameInfo.computerMadeMovePart2"),
            };
        }
        return {
            type: "SIMPLE" as const,
            content: t("gameBoard.gameInfo.computerMadeMove", {
                direction,
                distance,
            }),
        };
    }

    return createTurnAndPlayerMoveMessage(ctx, isLocalGame);
}
