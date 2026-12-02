<script lang="ts">
    import { t } from "#lib/i18n/typedI18n.ts";
    import type { TranslationKey } from "#lib/types/i18n.ts";
    import { i18nReady } from "#lib/i18n/init.svelte.ts";
    import { gameEventBus } from "#lib/services/gameEventBus.ts";
    import { logService } from "#lib/services/logService.svelte.ts";
    import StyledButton from "#lib/components/ui/StyledButton.svelte";
    import DontShowAgainCheckbox from "../../DontShowAgainCheckbox.svelte";
    import type { ModalState } from "#lib/stores/modalState.svelte.ts";
    import type { Snippet } from "svelte";

    interface Props {
        modalState: ModalState;
        currentModalContext: string | null;
        isComputerMoveInProgress?: boolean;
        buttonRefs?: (HTMLButtonElement | null)[];
        children?: Snippet;
    }

    let {
        modalState,
        currentModalContext,
        isComputerMoveInProgress = false,
        buttonRefs = $bindable([]),
        children,
    }: Props = $props();

    let processingButtons = $state<boolean[]>([]);

    $effect(() => {
        if (modalState.buttons) {
            processingButtons = Array(modalState.buttons.length).fill(false);
            buttonRefs = Array(modalState.buttons.length).fill(null);
        }
    });
</script>

<div class="modal-action-buttons">
    {#each modalState.buttons as btn, i (i)}
        <StyledButton
            variant={btn.customClass === "blue-btn"
                ? "info"
                : btn.customClass === "green-btn"
                  ? "primary"
                  : btn.customClass === "danger-btn"
                    ? "danger"
                    : btn.primary
                      ? "primary"
                      : "default"}
            bind:buttonElement={buttonRefs[i]}
            dataTestId={btn.dataTestId ||
                `${modalState.dataTestId}-${btn.textKey || btn.text}-btn`}
            disabled={btn.disabled ||
                isComputerMoveInProgress ||
                processingButtons[i]}
            onclick={async () => {
                if (processingButtons[i] || isComputerMoveInProgress) return;
                processingButtons[i] = true;
                logService.action(
                    `Click: "${btn.textKey ? $t(btn.textKey as TranslationKey) : btn.text}" (Modal)`,
                );
                if (btn.onClick) await btn.onClick();
                else gameEventBus.dispatch("CloseModal");
            }}
        >
            {i18nReady.ready && btn.textKey
                ? $t(btn.textKey as TranslationKey)
                : btn.text}
        </StyledButton>
    {/each}

    {#if modalState.titleKey === "gameModes.title"}
        <DontShowAgainCheckbox
            modalType="gameMode"
            tid={`${modalState.dataTestId}-dont-show-again-switch`}
            scope={currentModalContext || ""}
        />
    {:else if modalState.titleKey === "modal.expertModeTitle"}
        <DontShowAgainCheckbox
            modalType="expertMode"
            tid={`${modalState.dataTestId}-dont-show-again-switch`}
            scope={currentModalContext || ""}
        />
    {/if}

    {#if children}
        {@render children()}
    {/if}
</div>
