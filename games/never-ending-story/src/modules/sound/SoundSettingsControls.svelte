<script lang="ts">
  import { t } from '../../lib/i18n';
  import { soundPrefs, setBgmVolume, setSfxVolume, setBgmEnabled, setSfxEnabled, setAllSoundEnabled, playSfx } from './engine.ts';

  let {
    compact = false,
    previewSlot = 'markX',
    previewPack,
  }: {
    /** Tighter spacing for the in-game popover. */
    compact?: boolean;
    /** SFX slot played as a short preview when the SFX slider is released. */
    previewSlot?: string | null;
    previewPack?: string;
  } = $props();

  const pct = (v: number): number => Math.round(v * 100);
  const allOn = $derived($soundPrefs.bgmEnabled || $soundPrefs.sfxEnabled);

  let previewTimer = 0;
  function preview(): void {
    if (!previewSlot) return;
    window.clearTimeout(previewTimer);
    previewTimer = window.setTimeout(() => playSfx(previewSlot, previewPack), 60);
  }
</script>

<div class="snd-controls" class:snd-compact={compact} data-testid="sound-controls">
  <div class="snd-row snd-master">
    <span class="snd-label">{t('sound.all')}</span>
    <button
      type="button"
      class="snd-switch"
      class:on={allOn}
      role="switch"
      aria-checked={allOn}
      aria-label={t('sound.all')}
      data-testid="sound-all-toggle"
      onclick={() => setAllSoundEnabled(!allOn)}
    >{allOn ? t('sound.on') : t('sound.off')}</button>
  </div>

  <div class="snd-row" data-testid="sound-bgm-row">
    <button
      type="button"
      class="snd-mute"
      class:off={!$soundPrefs.bgmEnabled}
      aria-pressed={!$soundPrefs.bgmEnabled}
      aria-label={t('sound.bgm')}
      data-testid="sound-bgm-toggle"
      onclick={() => setBgmEnabled(!$soundPrefs.bgmEnabled)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l10-2v12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6.8" cy="18" r="2.4" fill="currentColor"/><circle cx="16.8" cy="16" r="2.4" fill="currentColor"/>{#if !$soundPrefs.bgmEnabled}<path d="M3 3l18 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>{/if}</svg>
    </button>
    <label class="snd-slider">
      <span class="snd-label">{t('sound.bgm')} <b data-testid="sound-bgm-pct">{pct($soundPrefs.bgmVolume)}%</b></span>
      <input
        type="range" min="0" max="100" step="1"
        value={pct($soundPrefs.bgmVolume)}
        disabled={!$soundPrefs.bgmEnabled}
        aria-label={t('sound.bgm')}
        data-testid="sound-bgm-volume"
        oninput={(e) => setBgmVolume(Number(e.currentTarget.value) / 100)}
      />
    </label>
  </div>

  <div class="snd-row" data-testid="sound-sfx-row">
    <button
      type="button"
      class="snd-mute"
      class:off={!$soundPrefs.sfxEnabled}
      aria-pressed={!$soundPrefs.sfxEnabled}
      aria-label={t('sound.sfx')}
      data-testid="sound-sfx-toggle"
      onclick={() => setSfxEnabled(!$soundPrefs.sfxEnabled)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>{#if !$soundPrefs.sfxEnabled}<path d="M3 3l18 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>{/if}</svg>
    </button>
    <label class="snd-slider">
      <span class="snd-label">{t('sound.sfx')} <b data-testid="sound-sfx-pct">{pct($soundPrefs.sfxVolume)}%</b></span>
      <input
        type="range" min="0" max="100" step="1"
        value={pct($soundPrefs.sfxVolume)}
        disabled={!$soundPrefs.sfxEnabled}
        aria-label={t('sound.sfx')}
        data-testid="sound-sfx-volume"
        oninput={(e) => setSfxVolume(Number(e.currentTarget.value) / 100)}
        onchange={preview}
      />
    </label>
  </div>
</div>

<style>
  .snd-controls { display: flex; flex-direction: column; gap: 10px; color: inherit; font: inherit; }
  .snd-compact { gap: 8px; }
  .snd-row { display: flex; align-items: center; gap: 10px; }
  .snd-master { justify-content: space-between; }
  .snd-label { font-size: 13px; font-weight: 800; }
  .snd-label b { font-variant-numeric: tabular-nums; opacity: 0.8; margin-left: 4px; }
  .snd-switch {
    min-height: 34px; min-width: 64px; padding: 0 12px; border-radius: 999px; cursor: pointer; font: inherit; font-weight: 800;
    border: 2px solid color-mix(in srgb, currentColor 30%, transparent); background: transparent; color: inherit;
  }
  .snd-switch.on { background: var(--accent); color: var(--accent-ink, var(--surface)); border-color: var(--accent); }
  .snd-mute {
    flex: none; width: 38px; height: 38px; padding: 0; border-radius: 999px; display: grid; place-items: center; cursor: pointer;
    border: 2px solid color-mix(in srgb, currentColor 25%, transparent); background: color-mix(in srgb, currentColor 8%, transparent); color: inherit;
  }
  .snd-mute.off { opacity: 0.6; }
  .snd-mute svg { width: 22px; height: 22px; }
  .snd-slider { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .snd-slider input[type='range'] { width: 100%; margin: 0; accent-color: var(--accent); height: 28px; cursor: pointer; }
  .snd-slider input[type='range']:disabled { opacity: 0.45; cursor: default; }
  button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
