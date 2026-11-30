<script lang="ts">
  import { t } from '../../lib/i18n';
  import type { DockPrefs, DockPresetId } from './types';

  let {
    prefs,
    onPreset,
  }: {
    prefs: DockPrefs;
    onPreset: (preset: DockPresetId) => void;
  } = $props();

  const presets: DockPresetId[] = ['standard', 'kids', 'elders'];
</script>

<section class="dock-settings" data-testid="dock-settings">
  <p class="label">{t('dock.settings.title')}</p>
  <div class="row">
    {#each presets as id (id)}
      <button
        type="button"
        class="choice"
        class:on={prefs.preset === id}
        aria-pressed={prefs.preset === id}
        data-testid={`dock-preset-${id}`}
        onclick={() => onPreset(id)}
      >{t(`dock.preset.${id}`)}</button>
    {/each}
  </div>
  <p class="note">{t('dock.settings.note')}</p>
</section>

<style>
  .dock-settings { margin: 0 0 14px; }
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
