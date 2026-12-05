<script lang="ts">
    import "#lib/css/components/game-board.css";
    import "#lib/css/components/controls.css";
    import DraggableColumns, {
        type DropDetail
    } from "#lib/components/DraggableColumns.svelte";
    import { layoutState, type WidgetId } from "#lib/stores/layoutState.svelte.ts";
    import { widgetRegistry } from "#lib/config/widgetRegistry.ts"; // <-- Новий імпорт
    import URLSyncManager from "#lib/components/utils/URLSyncManager.svelte"; // <-- Новий імпорт

    import { onMount } from "svelte";
    import type ReplayViewerComponent from "#lib/components/ReplayViewer.svelte";
    import { animationService } from "#lib/services/animationService.js";
    import { boardState } from '#lib/stores/boardState.svelte.ts';
    import { replayState } from "#lib/stores/replayState.svelte.ts";
    import { i18nReady } from "#lib/i18n/init.svelte.ts";
    import { t } from "#lib/i18n/typedI18n.ts";
    import { logService } from "#lib/services/logService.svelte.ts";
    import ErrorBoundary from "#lib/components/ErrorBoundary.svelte";

    interface Props {
        widgetFilter?: (widgetId: string) => boolean;
        initLogic?: () => void;
    }

    let { 
        widgetFilter = () => true, 
        initLogic 
    }: Props = $props();

    // Lazy Loading для важких компонентів
    let ReplayViewer = $state<typeof ReplayViewerComponent | null>(null);

    $effect(() => {
        if (replayState.state.isReplayMode && !ReplayViewer) {
            import("#lib/components/ReplayViewer.svelte").then(m => {
                ReplayViewer = m.default;
            });
        }
    });

    onMount(() => {
        if (initLogic) {
            logService.init("[GamePageLayout] Running custom init logic.");
            initLogic();
        } else {
            const bState = boardState.state;
            if (!bState || bState.moveHistory.length <= 1) {
                logService.init(
                    "[GamePageLayout] No active game found and no custom init logic provided.",
                );
            }
        }
        animationService.initialize();
    });

    // Реактивне формування колонок на основі стану та фільтру
    const columns = $derived(i18nReady.ready
        ? layoutState.state.map((col) => ({
              id: col.id,
              label: col.id,
              items: col.widgets.filter(widgetFilter).map((id) => ({
                  id,
                  label: id,
              })),
          }))
        : []);

    function itemContent(item: { id: string; label: string }) {
        // Використовуємо централізований реєстр
        return widgetRegistry[item.id] || item.id;
    }

    function handleDrop({ dragging, dropTargetCol, dropIndex }: DropDetail) {
        // Колонка-джерело в обчисленні не бере участі: віджет видаляється з
        // УСІХ колонок нижче, а потім вставляється в цільову. Раніше вона
        // діставалася з `e.detail` і не використовувалася.
        if (dropTargetCol === null || dropIndex === null) return;
        layoutState.update((cols) => {
            let newCols = cols.map((col) => ({
                ...col,
                widgets: col.widgets.filter((id) => id !== dragging.id),
            }));
            return newCols.map((col) => {
                if (col.id === dropTargetCol) {
                    const widgets = [...col.widgets];
                    widgets.splice(dropIndex, 0, dragging.id as WidgetId);
                    return { ...col, widgets };
                }
                return col;
            });
        });
    }
</script>

{#if replayState.state.isReplayMode}
    <ErrorBoundary>
        {#if ReplayViewer}
            <ReplayViewer
                moveHistory={replayState.state.moveHistory}
                boardSize={replayState.state.boardSize}
                autoPlayForward={true}
            />
        {:else}
            <div class="loading-overlay">{$t("replay.loading")}</div>
        {/if}
    </ErrorBoundary>
{:else}
    <URLSyncManager />
    <DraggableColumns
        {columns}
        {itemContent}
        ondrop={handleDrop}
        class_name="game-layout"
    />
{/if}
