<script lang="ts">
  import { t } from '../../lib/i18n';
  import { THEME_IDS, type ThemeId } from '../../lib/themeIds';

  let {
    value,
    eventLocked = false,
    eventTheme = null,
    onPick,
  }: {
    value: ThemeId;
    /** True when an event theme is currently applied over the player's preference. */
    eventLocked?: boolean;
    eventTheme?: ThemeId | null;
    onPick: (id: ThemeId) => void;
  } = $props();
</script>

<section class="theme-picker" data-testid="theme-picker">
  <p class="label">{t('theme.picker.title')}</p>
  <div class="row">
    {#each THEME_IDS as id (id)}
      <button
        type="button"
        class="choice"
        class:on={value === id}
        aria-pressed={value === id}
        data-testid={`theme-option-${id}`}
        onclick={() => onPick(id)}
      >
        {t(`theme.name.${id}`)}
      </button>
    {/each}
  </div>
  {#if eventLocked && eventTheme}
    <p class="note" data-testid="theme-event-note">{t('theme.picker.eventActive', { name: t(`theme.name.${eventTheme}`) })}</p>
  {:else}
    <p class="note">{t('theme.picker.note')}</p>
  {/if}
</section>

<style>
  .theme-picker { margin: 0 0 14px; }
  .label { margin: 0 0 6px; }
  .row { display: flex; flex-wrap: wrap; gap: 8px; }
  .choice {
    min-height: var(--theme-choice-h, 44px);
    padding: 8px 14px;
    border-radius: var(--radius-pill, 999px);
    border: 2px solid var(--line, var(--cyan));
    background: var(--paper, transparent);
    color: inherit;
    font: inherit;
    font-weight: 700;
  }
  .choice.on {
    background: var(--accent, var(--cyan));
    color: var(--accent-ink, var(--accent-ink));
    border-color: var(--accent, var(--cyan));
  }
  .note { margin: 8px 0 0; opacity: 0.85; font-size: 0.92em; }
</style>
