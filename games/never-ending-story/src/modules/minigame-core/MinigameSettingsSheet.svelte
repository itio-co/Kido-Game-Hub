<script lang="ts">
  import { getContext } from 'svelte';
  import { t } from '../../lib/i18n';
  import { version } from '../../../package.json';
  import { readSave, writeSave } from '../../lib/save.ts';
  import { MINIGAME_SETTINGS_KEY, type MetroControl, type MinigameSettingsApi } from './host';

  let {
    open = false,
    metronome = null,
    detail = null,
    onClose,
  }: {
    open?: boolean;
    metronome?: MetroControl | null;
    detail?: string | null;
    onClose: () => void;
  } = $props();

  const settings = getContext<MinigameSettingsApi | undefined>(MINIGAME_SETTINGS_KEY);

  let localSound = $state(false);
  $effect(() => {
    if (!open) return;
    localSound = settings?.soundEnabled ?? readSave().player.soundEnabled === true;
  });

  const soundOn = $derived(settings?.soundEnabled ?? localSound);

  function toggleSound(): void {
    const next = !soundOn;
    if (settings) {
      settings.setSound(next);
    } else {
      const save = readSave();
      save.player.soundEnabled = next;
      writeSave(save);
      localSound = next;
    }
  }

  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') onClose();
  }
</script>

{#if open}
  <div class="scrim" data-testid="minigame-settings" role="presentation" onclick={onClose} onkeydown={onKey}>
    <div class="sheet" role="dialog" aria-labelledby="mg-settings-title" tabindex="-1" onclick={(e) => e.stopPropagation()}>
      <h2 id="mg-settings-title">{t('minigame.bar.settings')}</h2>
      <div class="row">
        <span>{t('settings.sound')}</span>
        <button
          type="button"
          class="toggle"
          class:on={soundOn}
          aria-pressed={soundOn}
          data-testid="minigame-sound"
          onclick={toggleSound}
        >{soundOn ? t('settings.sound.on') : t('settings.sound.off')}</button>
      </div>
      {#if metronome}
        <div class="row">
          <span>{t('minigame.bar.metro')}</span>
          <button
            type="button"
            class="toggle"
            class:on={metronome.on}
            role="switch"
            aria-checked={metronome.on}
            data-testid="rhythm-metronome"
            onclick={metronome.toggle}
          >{metronome.on ? metronome.onLabel : metronome.offLabel}</button>
        </div>
      {/if}
      <p class="detail">v{version}{detail ? ` · ${detail}` : ''}</p>
      <button type="button" class="close" onclick={onClose}>{t('settings.close')}</button>
    </div>
  </div>
{/if}

<style>
  .scrim {
    position: absolute;
    inset: 0;
    z-index: 40;
    background: color-mix(in srgb, var(--scrim) 55%, transparent);
    display: flex;
    align-items: flex-start;
    justify-content: flex-end;
    padding: calc(56px + env(safe-area-inset-top)) 10px 16px;
    box-sizing: border-box;
  }
  .sheet {
    width: min(100%, 320px);
    background: var(--surface);
    color: var(--text);
    border: 2px solid var(--border);
    border-radius: 16px;
    padding: 14px;
    display: grid;
    gap: 12px;
    box-shadow: 0 12px 32px color-mix(in srgb, var(--scrim) 40%, transparent);
  }
  h2 { margin: 0; font-size: calc(var(--fs) + 2px); }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-weight: 700;
  }
  .toggle {
    min-height: 36px;
    padding: 0 12px;
    border-radius: 999px;
    border: 2px solid var(--border);
    background: var(--chip);
    color: var(--text);
    font-weight: 800;
    font-size: 12px;
  }
  .toggle.on {
    background: var(--accent);
    color: var(--accent-ink);
    border-color: var(--accent);
  }
  .detail {
    margin: 0;
    font-size: 11px;
    font-weight: 700;
    opacity: 0.75;
    overflow-wrap: anywhere;
  }
  .close {
    min-height: 44px;
    border-radius: 12px;
    border: 2px solid var(--border);
    background: var(--chip);
    color: var(--text);
    font-weight: 800;
  }
</style>
