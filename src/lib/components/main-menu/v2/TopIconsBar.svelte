<script lang="ts">
    import { goto } from "$app/navigation";
    import { resolve } from "$app/paths";
    import { t } from "#lib/i18n/typedI18n.ts";
    import NotoEmoji from "#lib/components/NotoEmoji.svelte";
    import { logService } from "#lib/services/logService.svelte.ts";
    import { modalStateRune } from "#lib/stores/modalState.svelte.ts";

    interface Props {
        onFeedback: () => void;
    }

    let { onFeedback }: Props = $props();

    function navigateTo(route: string) {
        logService.action(`Click: "Навігація: ${route}" (TopIconsBar)`);
        goto(resolve(route as '/'));
    }

    function toggleTheme() {
        logService.action('Click: "Theme" (TopIconsBar)');
        modalStateRune.open("theme-modal");
    }

    function toggleLang() {
        logService.action('Click: "Language" (TopIconsBar)');
        modalStateRune.open("language-modal");
    }

    function openAuthModal() {
        logService.action('Click: "Account" (TopIconsBar)');
        modalStateRune.open("auth-modal");
    }
</script>

<!-- Іконка для екранного читача прихована: назву кнопки дає підпис. -->
{#snippet face(icon: string, label: string)}
    <div class="icon-inner" aria-hidden="true"><NotoEmoji name={icon} size="24px" /></div>
    <span class="icon-caption">{label}</span>
{/snippet}

<div class="top-icons-bar" data-testid="top-icons-toolbar">
    <button class="icon-btn" onclick={() => navigateTo("/rules")} data-testid="top-rules-btn">
        {@render face("memo", $t("mainMenu.rules"))}
    </button>

    <button class="icon-btn" onclick={() => navigateTo("/rewards")} data-testid="top-rewards-btn">
        {@render face("trophy", $t("rewards.pageTitle"))}
    </button>

    <button class="icon-btn" onclick={() => navigateTo("/settings")} data-testid="top-settings-btn">
        {@render face("gear", $t("mainMenu.settings"))}
    </button>

    <button class="icon-btn" onclick={toggleLang} data-testid="top-language-btn">
        {@render face("languages", $t("mainMenu.language"))}
    </button>

    <button class="icon-btn" onclick={toggleTheme} data-testid="top-theme-btn">
        {@render face("palette", $t("mainMenu.theme"))}
    </button>

    <button class="icon-btn desktop-only" onclick={() => navigateTo("/settings?tab=hotkeys")} data-testid="top-controls-btn">
        {@render face("keyboard", $t("mainMenu.controls"))}
    </button>

    <button class="icon-btn" onclick={() => navigateTo("/supporters")} data-testid="top-donate-btn">
        {@render face("coin", $t("mainMenu.donate"))}
    </button>

    <button class="icon-btn" onclick={onFeedback} data-testid="top-feedback-btn">
        {@render face("speech_balloon", $t("ui.feedback.title"))}
    </button>

    <button class="icon-btn" onclick={openAuthModal} data-testid="top-account-btn">
        {@render face("bust_in_silhouette", $t("mainMenu.account"))}
    </button>
</div>

<style>
    /*
     * У потоці, а не `position: absolute`: на вузькому екрані підписані іконки
     * стають у кілька рядів, і накладена панель заходила б на кнопку гри.
     */
    .top-icons-bar {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(84px, 100%), 1fr));
        gap: 4px;
        width: 100%;
        max-width: 420px;
        box-sizing: border-box;
        padding: 12px 10px 0;
        z-index: 10;
    }

    .icon-btn {
        background: transparent;
        border: none;
        border-radius: 12px;
        width: 100%;
        min-width: 0;
        min-height: 64px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: flex-start;
        gap: 6px;
        cursor: pointer;
        transition:
            transform 0.2s,
            background 0.2s;
        box-shadow: none;
        padding: 8px 0;
        color: var(--text-primary);
    }

    .icon-btn:hover {
        transform: scale(1.05);
        background: rgba(255, 255, 255, 0.1);
    }

    .icon-inner {
        width: 28px;
        height: 28px;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .icon-caption {
        font-size: 0.75rem;
        line-height: 1.2;
        text-align: center;
    }

    :global(.icon-inner svg) {
        width: 100%;
        height: 100%;
        display: block;
    }

    .desktop-only {
        display: none;
    }

    @media (min-width: 768px) {
        .desktop-only {
            display: flex;
        }
        .top-icons-bar {
            grid-template-columns: none;
            grid-auto-flow: column;
            grid-auto-columns: minmax(0, 1fr);
            gap: 0;
            max-width: 960px;
        }
    }
</style>
