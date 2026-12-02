<script lang="ts">
	import { onMount } from "svelte";
	import { gameEventBus } from "#lib/services/gameEventBus.ts";
	import { userActionService } from "#lib/services/userActionService.ts";
	import { get } from "svelte/store";
	import { modalStateRune } from "#lib/stores/modalState.svelte.ts";
	import { t as tStore } from "#lib/i18n/typedI18n.ts";
	import type { TranslationKey } from "#lib/types/i18n.ts";
	import { locale } from "svelte-i18n";
	import { gameSettingsState } from "#lib/stores/gameSettingsState.svelte.ts";
	import { speakText } from "#lib/services/speechService.ts";
	import GameOverContent from "#lib/components/modals/GameOverContent.svelte";

	onMount(() => {
		const unsubscribe = gameEventBus.subscribe(
			"ShowNoMovesModal",
			(payload) => {
				const { playerType, scoreDetails, boardSize, playerScores } =
					payload;
				const titleKey =
					playerType === "human"
						? "modal.playerNoMovesTitle"
						: "modal.computerNoMovesTitle";
				const contentKey =
					playerType === "human"
						? "modal.playerNoMovesContent"
						: "modal.computerNoMovesContent";

				if (gameSettingsState.state.speakModalTitles) {
					const title = get(tStore)(titleKey as TranslationKey);
					const lang = get(locale) || "uk";
					const voiceURI = gameSettingsState.state.selectedVoiceURI;
					speakText(title, lang, voiceURI, undefined);
				}

				modalStateRune.showModal({
					component: GameOverContent,
					variant: "menu",
					content: {
						reason: get(tStore)(contentKey as TranslationKey),
						scoreDetails: scoreDetails,
						playerScores: playerScores,
					},
					// FIX: Передаємо дії як props, а не як buttons
					props: {
						titleKey: titleKey,
						mode: "no-moves",
						finishText: get(tStore)("modal.finishGameWithBonus", {
							bonus: boardSize,
						}),
						onContinue: () =>
							userActionService.handleModalAction(
								"continueAfterNoMoves",
							),
						onFinish: () =>
							userActionService.handleModalAction(
								"finishWithBonus",
								{ reasonKey: "modal.gameOverReasonBonus" },
							),
						onWatchReplay: () =>
							userActionService.handleModalAction(
								"requestReplay",
							),
						dataTestId:
							playerType === "human"
								? "player-no-moves-modal"
								: "opponent-trapped-modal",
					},
					buttons: [], // Кнопки тепер всередині компонента
					closable: false,
					dataTestId:
						playerType === "human"
							? "player-no-moves-modal"
							: "opponent-trapped-modal",
				});
			},
		);

		return () => {
			unsubscribe();
		};
	});
</script>
