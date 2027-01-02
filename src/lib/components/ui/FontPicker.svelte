<script lang="ts">
  import {
    defaultFontName,
    fontState,
  } from "#lib/stores/fontState.svelte.ts";
  import { t } from "#lib/i18n/typedI18n.ts";

  const baseName = defaultFontName();
</script>

<div class="font-picker" data-testid="settings-font-fieldset">
  <span class="font-label">{$t("settings.font")}</span>
  <div class="font-options">
    <button
      type="button"
      class={["font-option", !fontState.zakon && "active"]}
      aria-pressed={!fontState.zakon}
      onclick={() => fontState.choose(false)}
      data-testid="settings-font-default-btn"
    >
      {baseName}
    </button>
    <button
      type="button"
      class={["font-option", fontState.zakon && "active"]}
      aria-pressed={fontState.zakon}
      onclick={() => fontState.choose(true)}
      data-testid="settings-font-zakon-btn"
    >
      Zakon
    </button>
  </div>
</div>

<style>
  /* Zakon має всі літери лише для української й англійської. */
  .font-picker {
    display: none;
    flex-direction: column;
    gap: 8px;
  }

  :global(:root:is(:lang(uk), :lang(en))) .font-picker {
    display: flex;
  }

  .font-label {
    font-weight: 600;
    color: var(--text-secondary);
  }

  .font-options {
    display: flex;
    gap: 8px;
  }

  .font-option {
    flex: 1;
    min-height: 44px;
    border-radius: 12px;
    border: 1px solid var(--border-color);
    background: var(--control-bg);
    color: var(--text-primary);
    font: inherit;
    cursor: pointer;
  }

  .font-option.active {
    background: var(--control-selected);
    border-color: var(--control-selected);
    color: #fff;
  }
</style>
