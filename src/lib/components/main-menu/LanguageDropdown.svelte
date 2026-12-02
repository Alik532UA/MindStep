<script lang="ts">
    import { appSettingsState } from "#lib/stores/appSettingsState.svelte.ts";
    import { logService } from "#lib/services/logService.svelte.ts";
    import { languages } from "#lib/config/constants.ts";
    import { modalStateRune } from "#lib/stores/modalState.svelte.ts";

    function selectLang(lang: "uk" | "en" | "crh" | "nl") {
        logService.action(`Click: "Мова: ${lang}" (LanguageDropdown)`);
        appSettingsState.updateSettings({ language: lang });
        modalStateRune.closeModal();
    }
</script>

<div
    class="lang-dropdown"
    data-testid="lang-menu"
    role="menu"
    tabindex="0"
    onclick={(e) => {
        e.stopPropagation();
    }}
    onkeydown={(e) => e.key === "Escape" && modalStateRune.closeModal()}
>
    {#each languages as lang (lang.code)}
        {@const Flag = lang.component}
        <button
            class="lang-option"
            onclick={() => selectLang(lang.code)}
            aria-label={lang.code}
            data-testid={`lang-option-${lang.code}`}
        >
            <div class="flag-icon-wrapper">
                <Flag />
            </div>
        </button>
    {/each}
</div>

<style>
    .lang-dropdown {
        background: transparent;
        padding: 16px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 32px; /* Збільшено відступи між прапорами */
    }

    .lang-option {
        background: transparent;
        border: none;
        padding: 4px;
        cursor: pointer;
        transition: transform 0.2s ease;
        display: flex;
        align-items: center;
        justify-content: center;
        width: auto;
    }

    .lang-option:hover {
        transform: scale(1.05);
    }

    .lang-option:active {
        transform: scale(0.98);
    }

    .flag-icon-wrapper {
        border-radius: 8px; /* Більше заокруглення для великих прапорів */
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 112px; /* Значно більші прапори */
        height: 84px;
        flex-shrink: 0;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3); /* Додано тінь для об'єму */
    }

    /* FIX: Примусово розтягуємо SVG на всю ширину обгортки */
    .flag-icon-wrapper :global(svg) {
        width: 100% !important;
        height: 100% !important;
        object-fit: cover;
        display: block;
    }
</style>
