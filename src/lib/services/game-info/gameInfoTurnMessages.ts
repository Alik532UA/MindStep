import type { GameInfoContext, GameInfoMessage } from './gameInfoMessageFactory';

export function getPlayerColor(players: Array<{ name: string; color?: string }>, playerName: string): string | null {
    const player = players.find((p) => p.name === playerName);
    return player?.color ?? null;
}

export function getPlayerNameStyle(players: Array<{ name: string; color?: string }>, playerName: string): string {
    const color = getPlayerColor(players, playerName);
    return color ? `background-color: ${color};` : "";
}

export function createTurnAndPlayerMoveMessage(ctx: GameInfoContext, isLocalGame: boolean): GameInfoMessage {
    const { playerState, lastPlayerMove, isPlayerTurn, translate: t, uiState } = ctx;
    const currentPlayer = playerState.players[playerState.currentPlayerIndex];

    if (lastPlayerMove && isLocalGame) {
        const previousPlayerIndex =
            (playerState.currentPlayerIndex + playerState.players.length - 1) %
            playerState.players.length;
        const safePreviousPlayer = playerState.players[previousPlayerIndex];

        const directionKey = lastPlayerMove.direction.replace(
            /-(\w)/g,
            (_: string, c: string) => c.toUpperCase(),
        );
        const direction = t(`gameBoard.directions.${directionKey}` as Parameters<typeof t>[0]);

        return {
            type: "STRUCTURED" as const,
            lines: [
                {
                    type: "line" as const,
                    parts: [
                        {
                            type: "text" as const,
                            content: t("gameBoard.gameInfo.playerMadeMove", {
                                player: safePreviousPlayer.name,
                                direction,
                                distance: lastPlayerMove.distance
                            })
                        }
                    ],
                },
                {
                    type: "line" as const,
                    parts: [
                        {
                            type: "text" as const,
                            content: t("gameBoard.gameInfo.nextTurnPrompt", {
                                player: currentPlayer.name
                            })
                        }
                    ],
                },
            ],
        };
    }

    if (isPlayerTurn) {
        if (isLocalGame) {
            return {
                type: "STRUCTURED" as const,
                lines: [
                    {
                        type: "line" as const,
                        parts: [
                            { type: "text" as const, content: t("gameBoard.gameInfo.playerTurnLabel") + ": " },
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
        return { type: "SIMPLE" as const, content: t("gameBoard.gameInfo.playerTurn") };
    }

    if (uiState.intendedGameType === "online") {
        return {
            type: "STRUCTURED" as const,
            lines: [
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

    return {
        type: "SIMPLE" as const,
        content: t("gameBoard.gameInfo.computerTurn"),
    };
}
