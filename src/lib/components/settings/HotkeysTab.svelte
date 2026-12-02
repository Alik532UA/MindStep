<script lang="ts">
  import { t } from "#lib/i18n/typedI18n.ts";
  import type { TranslationKey } from "#lib/types/i18n.ts";
  import { gameSettingsState } from "#lib/stores/gameSettingsState.svelte.ts";
  import type { KeybindingAction } from "#lib/stores/gameSettingsTypes.ts";
  import { onMount } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { userActionService } from "#lib/services/userActionService.ts";
  import { modalStateRune } from "#lib/stores/modalState.svelte.ts";
  import KeybindingButton from "./KeybindingButton.svelte";
  import StyledButton from "#lib/components/ui/StyledButton.svelte";
  import { actionGroups } from "#lib/config/hotkeyConfig.ts";

  let listeningFor = $state<{ action: KeybindingAction; index: number } | null>(null);

  const settings = $derived(gameSettingsState.state);
  let keybindings = $derived(settings.keybindings);

  let conflicts = $derived((() => {
    const counts: Record<string, number> = {};
    const conflictKeys = new SvelteSet<string>();
    // Явне приведення типів для Object.values
    const allKeys = Object.values(keybindings) as string[][];
    for (const keys of allKeys) {
      for (const key of keys) {
        counts[key] = (counts[key] || 0) + 1;
        if (counts[key] > 1) {
          conflictKeys.add(key);
        }
      }
    }
    return conflictKeys;
  })());

  function listenForKey(action: KeybindingAction, index: number = -1) {
    listeningFor = { action, index };
  }

  function removeKey(action: KeybindingAction, index: number) {
    const newKeybindings = { ...settings.keybindings };
    const updatedKeys = [...(newKeybindings[action] || [])];
    updatedKeys.splice(index, 1);
    newKeybindings[action] = updatedKeys;
    gameSettingsState.update((s) => ({ ...s, keybindings: newKeybindings }));
  }

  function handleKeydown(event: KeyboardEvent) {
    if (modalStateRune.state.isOpen) return;
    if (listeningFor) {
      event.preventDefault();
      if (event.code === "Escape") {
        listeningFor = null;
        return;
      }
      const { action, index } = listeningFor;
      const newKeybindings = { ...settings.keybindings };
      const keysForAction = [...(newKeybindings[action] || [])];
      if (index !== -1) {
        keysForAction[index] = event.code;
      } else {
        keysForAction.push(event.code);
      }
      newKeybindings[action] = keysForAction;
      gameSettingsState.update((s) => ({ ...s, keybindings: newKeybindings }));
      listeningFor = null;
    }
  }

  onMount(() => {
    window.addEventListener("keydown", handleKeydown);
    return () => {
      window.removeEventListener("keydown", handleKeydown);
    };
  });
</script>

<div class="hotkeys-tab">
  {#each actionGroups as group (group.title)}
    <h3 class="group-title">{$t(group.title as TranslationKey)}</h3>
    <div class="key-grid">
      {#each group.actions as action (action)}
        <div class="key-item">
          <span class="action-name"
            >{$t(`controlsPage.actions.${action}` as TranslationKey)}</span
          >
          <div class="key-buttons-container">
            {#each keybindings[action] || [] as key, i (`${action}-${i}-${key}`)}
              <KeybindingButton
                keyName={key}
                isListening={listeningFor?.action === action &&
                  listeningFor?.index === i}
                hasConflict={conflicts.has(key)}
                onclick={() => listenForKey(action, i)}
                onremove={() => removeKey(action, i)}
              />
            {/each}
            {#if (keybindings[action]?.length || 0) < 8}
              {#if listeningFor?.action === action && listeningFor?.index === -1}
                <span class="press-key-hint"
                  >{$t("controlsPage.pressKey") || "Натисніть клавішу"}</span
                >
              {:else}
                <button
                  class="add-key-btn"
                  aria-label={$t("controlsPage.addKey")}
                  onclick={() => listenForKey(action, -1)}>+</button
                >
              {/if}
            {/if}
          </div>
        </div>
      {/each}
    </div>
  {/each}

  <div class="controls-footer">
    {#if conflicts.size > 0}
      <p class="conflict-warning">{$t("controlsPage.keyConflict")}</p>
    {/if}
    <!--
      `StyledButton`, а не власна кнопка — і це не косметика.

      Доти тут стояв `<button class="reset-button">`, у якого в стилях були лише
      `padding`, `background` і `cursor: pointer`. Ні `:hover`, ні `:active`, ні
      `:focus-visible` — тобто натискання не давало ЖОДНОГО відгуку: людина не
      бачила, що кнопка спрацювала, а той, хто ходить Tab-ом, не бачив навіть,
      де він стоїть.

      Усі три стани вже описані один раз у `styled-button.css`
      (`:active` — `translateY(1px)`, `:hover` — підйом і `brightness(1.1)`,
      `:focus-visible` — рамка 3px). Дописувати їх тут четвертим місцем означало
      б четвертий набір, який розійдеться з рештою; варіант `warning` дає ще й
      ті самі кольори, які ця кнопка й так вживала (`--warning-action-bg/-text`).

      Обгортка потрібна, бо `.styled-button` — `width: 100%`: `inline-block`
      стискає її до вмісту, і кнопка лишається такою ж, як була. Клас на
      обгортці, а не переданий у компонент: scoped-стиль Svelte не доїжджає до
      елемента, який малює інший компонент.
    -->
    <div class="reset-button-wrapper">
      <StyledButton
        variant="warning"
        onclick={userActionService.resetKeybindings}
        dataTestId="hotkeys-reset-btn"
      >
        {$t("controlsPage.resetToDefaults")}
      </StyledButton>
    </div>
  </div>
</div>

<style>
  .hotkeys-tab {
    width: 100%;
    padding-bottom: 40px;
  }

  .group-title {
    margin-top: 2rem;
    border-bottom: 1px solid var(--border-color);
    padding-bottom: 0.5rem;
    color: var(--text-primary);
    font-size: 1.2em;
  }

  .key-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1rem;
  }

  .key-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.75rem;
    background: rgba(0, 0, 0, 0.1);
    border-radius: 8px;
    flex-wrap: wrap;
    gap: 10px;
  }

  .action-name {
    font-weight: 500;
    flex-shrink: 0;
    margin-right: 1rem;
    color: var(--text-primary);
  }

  .key-buttons-container {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
    justify-content: flex-end;
    flex-grow: 1;
  }

  .add-key-btn {
    width: 36px;
    height: 36px;
    border-radius: 6px;
    border: var(--global-border-width) dashed var(--border-color);
    background: transparent;
    color: var(--text-primary);
    font-size: 1.5em;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .add-key-btn:hover {
    border-color: var(--control-selected);
    color: var(--control-selected);
  }

  .controls-footer {
    margin-top: 3rem;
    text-align: center;
  }

  .conflict-warning {
    color: var(--error-color);
    font-weight: bold;
    margin-bottom: 1rem;
  }

  .reset-button-wrapper {
    display: inline-block;
  }

  .press-key-hint {
    display: inline-block;
    min-width: 120px;
    padding: 0.6rem 1.2rem;
    background: linear-gradient(90deg, #ffe082 0%, #ffd54f 100%);
    color: #b26a00;
    border: var(--global-border-width) solid #ffb300;
    border-radius: 8px;
    text-align: center;
    font-weight: 600;
    font-size: 1.08em;
    box-shadow: 0 2px 12px 0 rgba(255, 193, 7, 0.18);
    animation:
      pressKeyPulse 1.2s infinite alternate,
      fadeIn 0.2s;
  }

  @keyframes pressKeyPulse {
    from {
      box-shadow: 0 2px 12px 0 rgba(255, 193, 7, 0.18);
    }
    to {
      box-shadow: 0 4px 24px 0 rgba(255, 193, 7, 0.38);
    }
  }

  @keyframes fadeIn {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
</style>
