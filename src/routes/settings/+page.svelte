<script>
  import Settings from '#lib/components/Settings.svelte';
  import FloatingBackButton from '#lib/components/FloatingBackButton.svelte';
  import { t } from '#lib/i18n/typedI18n.ts';
</script>

<div class="page-container" data-testid="settings-page-container">
  <div class="header-container" data-testid="settings-header-container">
    <FloatingBackButton />
    <h1 data-testid="settings-title">{$t('settings.title')}</h1>
  </div>

  <Settings />
</div>

<style>
  .page-container {
    width: 95%;
    /* min-width: 150%; */
    /* max-width: 1600px; */
    margin: 0 auto;
    padding: 1rem;
  }

  .header-container {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 2rem;
  }

  h1 {
    text-align: center;
    color: var(--text-primary);
    margin: 0;
  }
</style>
