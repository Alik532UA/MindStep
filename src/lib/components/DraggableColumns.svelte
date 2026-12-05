<script lang="ts">
  import type { Component } from "svelte";
  import { onMount, tick } from "svelte";
  import { scale } from "svelte/transition";
  import { flip } from "svelte/animate";
  import { columnStyleState } from "#lib/stores/columnStyleState.svelte.ts";
  import { t } from "#lib/i18n/typedI18n.ts";
  import { layoutUpdateState } from "#lib/stores/layoutUpdateState.svelte.ts";
  import ErrorBoundary from "./ErrorBoundary.svelte";
  import { throttle } from "#lib/utils/throttle.ts";

  interface DraggableItem {
    id: string;
    label: string;
    props?: Record<string, unknown>;
  }

  interface Props {
    columns: {
      id: string;
      label: string;
      items: DraggableItem[];
    }[];
    itemContent?: (item: DraggableItem) => Component | string;
    class_name?: string;
    /** Віджет перетягнули в іншу колонку або на іншу позицію. */
    ondrop?: (detail: DropDetail) => void;
  }

  export interface DropDetail {
    dragging: { id: string; label: string };
    dragSourceCol: string | null;
    dropTargetCol: string | null;
    dropIndex: number | null;
  }

  let {
    columns,
    itemContent = (item) => item.label,
    class_name = "",
    ondrop
  }: Props = $props();

  let dragging: { id: string; label: string } | null = $state(null);
  let dragSourceCol: string | null = $state(null);
  let dragX = $state(0);
  let dragY = $state(0);
  let isDragging = $state(false);
  let dropTargetCol: string | null = $state(null);
  let dropIndex: number | null = $state(null);
  let colRefs: HTMLUListElement[] = $state([]);
  let isHorizontalLayout = $state(true);
  let containerRef: HTMLDivElement | undefined = $state();
  let marginTop = $state("0");

  const columnMode = $derived(columnStyleState.state);

  function updateLayoutMode() {
    isHorizontalLayout = window.innerWidth > 1270;
    tick().then(() => {
      if (isHorizontalLayout && containerRef) {
        const contentHeight = containerRef.offsetHeight;
        const windowHeight = window.innerHeight;
        if (contentHeight < windowHeight) {
          marginTop = `${(windowHeight - contentHeight) / 2}px`;
        } else {
          marginTop = "2dvh";
        }
      } else {
        marginTop = "0";
      }
    });
  }

  const throttledUpdateLayoutMode = throttle(updateLayoutMode, 200);

  onMount(() => {
    window.addEventListener("resize", throttledUpdateLayoutMode);
    return () => window.removeEventListener("resize", throttledUpdateLayoutMode);
  });

  $effect(() => {
    // Читання створює залежність: ефект мусить перезапускатися, коли зовні
    // просять перерахувати розкладку. Голий вираз-статемент тут eslint ловить
    // як забутий виклик, тому читаємо у змінну — сенс той самий.
    const dependency = layoutUpdateState.state;
    void dependency;
    updateLayoutMode();
  });

  function handlePointerDown(
    e: PointerEvent,
    item: { id: string; label: string },
    colId: string,
  ) {
    dragging = item;
    dragSourceCol = colId;
    isDragging = true;
    dragX = e.clientX;
    dragY = e.clientY;
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
  }

  function handlePointerMove(e: PointerEvent) {
    dragX = e.clientX;
    dragY = e.clientY;
    if (isDragging) {
      for (let i = 0; i < columns.length; i++) {
        const col = columns[i];
        const ul = colRefs[i];
        if (!ul) continue;
        const ulRect = ul.getBoundingClientRect();
        if (
          e.clientX >= ulRect.left &&
          e.clientX <= ulRect.right &&
          e.clientY >= ulRect.top &&
          e.clientY <= ulRect.bottom
        ) {
          dropTargetCol = col.id;
          let found = false;
          const liArr = Array.from(ul.querySelectorAll("li"));
          for (let j = 0; j < liArr.length; j++) {
            const rect = liArr[j].getBoundingClientRect();
            if (e.clientY < rect.top + rect.height / 2) {
              dropIndex = j;
              found = true;
              break;
            }
          }
          if (!found) dropIndex = liArr.length;
        }
      }
    }
  }

  function handlePointerUp() {
    if (isDragging && dragging && dropTargetCol !== null) {
      ondrop?.({ dragging, dragSourceCol, dropTargetCol, dropIndex });
    }
    isDragging = false;
    dragging = null;
    dragSourceCol = null;
    dropTargetCol = null;
    dropIndex = null;
    document.body.style.userSelect = "";
    window.removeEventListener("pointermove", handlePointerMove);
    window.removeEventListener("pointerup", handlePointerUp);
  }
</script>

<div
  bind:this={containerRef}
  class="dnd-columns-container {class_name}"
  style="margin-top: {marginTop};"
  data-testid="game-widgets-container"
>
  {#each columns as col, i (col.id)}
    <ul
      bind:this={colRefs[i]}
      class="dnd-column"
      data-testid="dnd-column-{col.id}-list"
      class:editing-column={columnMode === "flexible"}
      style={columnMode === "flexible"
        ? "padding: 0; background: none; border-radius: 8px; list-style: none; min-height: 80px;"
        : "padding: 16px; background: #222; border-radius: 8px; list-style: none; min-height: 80px;"}
      transition:scale={{ duration: 300, start: 0.95 }}
    >
      {#if columnMode !== "flexible"}
        <b class="dnd-column-header" style="color: #fff;">{col.label}</b>
      {/if}
      {#each col.items as item (item.id)}
        <li
          animate:flip={{ duration: 300 }}
          data-testid="widget-card-{item.id}"
          class="dnd-item"
          style="padding: 12px; margin: 8px 0; background: none; color: #fff; border-radius: 4px; {columnMode ===
          'flexible'
            ? 'cursor: grab;'
            : 'cursor: default;'} opacity: {dragging && dragging.id === item.id
            ? 0.5
            : 1};"
          onpointerdown={columnMode === "flexible"
            ? (e) => handlePointerDown(e, item, col.id)
            : undefined}
          transition:scale={{ duration: 300, start: 0.9 }}
        >
          <div class="dnd-item-content">
            <ErrorBoundary compact={true}>
              {@const resolvedItem = itemContent?.(item)}
              {#if typeof resolvedItem === "function"}
                {@const DynamicComponent = resolvedItem as Component<Record<string, unknown>>}
                <DynamicComponent {...item.props} />
              {:else}
                {resolvedItem}
              {/if}
            </ErrorBoundary>
          </div>
        </li>
      {/each}
    </ul>
  {/each}
</div>

{#if isDragging && dragging && columnMode === "flexible"}
  <div
    class="dnd-edit-instruction"
    style="
      position: fixed;
      top: 0;
      left: 0;
      pointer-events: none;
      z-index: 9999;
      transform: translate({dragX}px, {dragY}px) scale(1.05);
    "
  >
    {$t("ui.dndEditInstruction")}
  </div>
{/if}

<style>
  .dnd-columns-container {
    display: flex;
    gap: 16px;
    justify-content: center;
    margin-top: 0;
    flex-direction: row;
    transition:
      gap 0.6s cubic-bezier(0.4, 0, 0.2, 1),
      padding 0.6s cubic-bezier(0.4, 0, 0.2, 1),
      margin 0.6s cubic-bezier(0.4, 0, 0.2, 1);
  }
  @media (max-width: 1270px) {
    .dnd-columns-container {
      flex-direction: column;
      align-items: center;
    }
  }
  ul:not(.editing-column) {
    background: none !important;
    padding: 0 !important;
    margin: 0 !important;
    box-shadow: none !important;
  }
  ul:not(.editing-column) li {
    background: none !important;
    color: #fff;
    border: none !important;
    padding: 0 !important;
    margin: 0 !important;
  }
  ul:not(.editing-column) b {
    display: none !important;
  }
  ul {
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: 400px;
    max-width: 100vw;
    min-width: 0;
    box-sizing: border-box;
  }
  @media (max-width: 600px) {
    ul {
      width: 95vw !important;
      max-width: 100vw !important;
      min-width: 0 !important;
      box-sizing: border-box;
    }
  }
  ul li {
    background: none !important;
    color: #fff;
    /* border: none !important; */
    padding: 0 !important;
    margin: 4px !important;
  }
  ul.editing-column {
    background: none !important;
    padding: 0 !important;
    margin: 0 !important;
    box-shadow: none !important;
    border: var(--global-border-width) dashed #888;
    display: flex;
    flex-direction: column;
    gap: 0px;
  }
  ul.editing-column b {
    display: none !important;
  }
  ul.editing-column li {
    border: var(--global-border-width) dashed #888;
  }
  .dnd-edit-instruction {
    max-width: 300px;
    min-width: 220px;
    word-break: break-word;
    white-space: pre-line;
    padding: 14px 18px;
    font-size: 1.08em;
    background: #666;
    color: #fff;
    border-radius: 8px;
    box-shadow: 0 4px 16px #0008;
    opacity: 0.92;
    pointer-events: none;
  }
</style>
