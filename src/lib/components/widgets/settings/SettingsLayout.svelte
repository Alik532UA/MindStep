<script lang="ts">
    import { columnStyleState } from "#lib/stores/columnStyleState.svelte.ts";
    import { layoutState } from "#lib/stores/layoutState.svelte.ts";
    import { logService } from "#lib/services/logService.svelte.ts";
    import { t } from "#lib/i18n/typedI18n.ts";
    import { blurOnClick } from "#lib/utils/actions.ts";
    import { customTooltip } from "#lib/actions/customTooltip.js";
    import SvgIcons from "#lib/components/SvgIcons.svelte";

    const styleMode = $derived(columnStyleState.state);
</script>

<!-- FIX: Додано data-testid для контейнера -->
<div
    class="settings-expander__setting-item"
    data-testid="settings-layout-container"
>
    <span class="settings-expander__label">{$t("ui.moveMenuItems")}</span>
    <div
        style="display: flex; gap: 12px;"
        data-testid="settings-layout-toolbar"
    >
        <button
            data-testid="settings-expander-column-style-fixed-btn"
            class="settings-expander__square-btn"
            aria-label={$t("ui.columnStyleFixed")}
            onclick={() => (columnStyleState.state = "fixed")}
            class:active={styleMode === "fixed"}
        >
            <SvgIcons name="fixed" />
        </button>
        <button
            data-testid="settings-expander-column-style-editing-btn"
            class="settings-expander__square-btn"
            aria-label={$t("ui.columnStyleFlexible")}
            onclick={() => (columnStyleState.state = "flexible")}
            class:active={styleMode === "flexible"}
        >
            <SvgIcons name="editing" />
        </button>
        <button
            data-testid="settings-expander-reset-layout-btn"
            class="settings-expander__square-btn"
            use:blurOnClick
            aria-label={$t("ui.resetMenuLayout")}
            use:customTooltip={$t("ui.resetMenuLayout")}
            onclick={() => layoutState.reset()}
        >
            <span
                style="width:50%;height:50%;display:flex;align-items:center;justify-content:center;"
            >
                <SvgIcons name="clear-cache" />
            </span>
        </button>
    </div>
</div>
