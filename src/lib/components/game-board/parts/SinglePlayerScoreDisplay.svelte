<script lang="ts">
    import { t } from "#lib/i18n/typedI18n.ts";
    import { modalStateRune } from "#lib/stores/modalState.svelte.ts";
    import SimpleModalContent from "../../modals/SimpleModalContent.svelte";
    import { customTooltip } from "#lib/actions/customTooltip.js";
    import type { ScoreState } from "#lib/stores/scoreState.svelte.ts";

    interface Props {
        score?: number;
        scoreStore: ScoreState;
    }

    let { score = 0, scoreStore }: Props = $props();

    function showScoreInfo() {
        modalStateRune.showModal({
            component: SimpleModalContent,
            variant: "menu",
            dataTestId: "score-info-modal",
            props: {
                titleKey: "modal.scoreInfoTitle",
                contentKey: "modal.scoreInfoContent",
                actions: [
                    {
                        labelKey: "modal.ok",
                        variant: "primary",
                        isHot: true,
                        onclick: () => modalStateRune.closeModal(),
                        dataTestId: "score-info-ok-btn",
                    },
                ],
            },
        });
    }

    function showPenaltyInfo() {
        modalStateRune.showModal({
            component: SimpleModalContent,
            variant: "menu",
            dataTestId: "penalty-info-modal",
            props: {
                titleKey: "gameBoard.penaltyInfoTitle",
                contentKey: "gameBoard.penaltyHint",
                actions: [
                    {
                        labelKey: "modal.ok",
                        variant: "primary",
                        isHot: true,
                        onclick: () => modalStateRune.closeModal(),
                        dataTestId: "penalty-info-ok-btn",
                    },
                ],
            },
        });
    }
</script>

<div class="score-display">
    <span class="score-label-text">
        {$t("gameBoard.scoreLabel")}:
    </span>
    <span
        class="score-value-clickable"
        class:positive-score={score > 0}
        onclick={showScoreInfo}
        onkeydown={(e) =>
            (e.key === "Enter" || e.key === " ") && showScoreInfo()}
        role="button"
        tabindex="0"
        use:customTooltip={$t("modal.scoreInfoTitle")}
        data-testid="score-value">{score}</span
    >
    {#if scoreStore && scoreStore.penaltyPoints > 0}
        <span
            class="penalty-display"
            onclick={showPenaltyInfo}
            onkeydown={(e) =>
                (e.key === "Enter" || e.key === " ") && showPenaltyInfo()}
            use:customTooltip={$t("gameBoard.penaltyHint")}
            role="button"
            tabindex="0"
            data-testid="penalty-value">- {scoreStore.penaltyPoints}</span
        >
    {/if}
</div>

<style>
    .score-display {
        display: flex;
        align-items: center;
        gap: 16px;
    }

    .score-value-clickable {
        cursor: pointer;
        text-decoration: none;
        transition:
            color 0.2s,
            text-shadow 0.2s;
    }
    .score-value-clickable:hover,
    .score-value-clickable:focus {
        color: var(--text-accent, #ff9800);
        text-shadow: 0 0 8px var(--shadow-color);
        outline: none;
    }
    .positive-score {
        color: var(--positive-score-color, #4caf50);
        font-weight: bold;
    }
    .penalty-display {
        color: var(--error-color);
        font-weight: bold;
        cursor: pointer;
        transition:
            color 0.2s,
            transform 0.2s;
        border-radius: 4px;
        padding: 2px 6px;
    }
    .penalty-display:hover {
        color: #d32f2f;
        transform: scale(1.1);
        background: rgba(244, 67, 54, 0.1);
    }
</style>
