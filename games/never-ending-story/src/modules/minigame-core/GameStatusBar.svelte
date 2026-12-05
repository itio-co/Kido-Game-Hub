<script lang="ts">
  import { t } from '../../lib/i18n';
  import OfflineBadge from '../../components/OfflineBadge.svelte';
  import type { Snippet } from 'svelte';

  let {
    title,
    onBack,
    backLabel,
    timer = null,
    showHint = false,
    hintLabel = '',
    onHint,
    onSettings,
    settingsLabel,
    afterTitle,
  }: {
    title: string;
    onBack?: () => void;
    backLabel?: string;
    timer?: string | null;
    showHint?: boolean;
    hintLabel?: string;
    onHint?: () => void;
    onSettings?: () => void;
    settingsLabel?: string;
    afterTitle?: Snippet;
  } = $props();

  const backText = $derived(backLabel || t('minigame.bar.back'));
  const settingsText = $derived(settingsLabel || t('minigame.bar.settings'));
</script>

<header class="hud" data-testid="game-status-bar">
  <div class="side left">
    {#if onBack}
      <button type="button" class="icon bar-back" data-testid="game-status-back" aria-label={backText} onclick={onBack}>←</button>
    {/if}
    {#if showHint && onHint}
      <button type="button" class="icon" data-testid="game-status-hint" aria-label={hintLabel} onclick={onHint}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M9 18h6M10 21h4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
          <path d="M12 3a6 6 0 0 0-3.2 11.1c.4.4.7 1 .8 1.6h4.8c.1-.6.4-1.2.8-1.6A6 6 0 0 0 12 3z" fill="none" stroke="currentColor" stroke-width="1.7" />
        </svg>
      </button>
    {/if}
  </div>
  <span class="rule"></span>
  <h1 class="place">{title}</h1>
  <span class="rule"></span>
  <div class="side right">
    {#if timer}
      <span class="timer" data-testid="game-status-timer" aria-label={timer}>{timer}</span>
    {/if}
    <OfflineBadge inline />
    {#if onSettings}
      <button type="button" class="icon" data-testid="hud-settings" aria-label={settingsText} onclick={onSettings}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.7" />
          <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M18 6l-1.6 1.6M7.6 16.4 6 18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        </svg>
      </button>
    {/if}
    {#if afterTitle}{@render afterTitle()}{/if}
  </div>
</header>

<style>
  /* Layout only. Visual skin lives on the shared .hud / .place / .rule / .icon tokens in app.css. */
  .side {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 0 0 auto;
    min-width: 0;
  }
  .left { justify-content: flex-start; }
  .right { justify-content: flex-end; }
  .timer {
    pointer-events: auto;
    flex: none;
    min-width: 40px;
    height: 28px;
    padding: 0 6px;
    display: grid;
    place-items: center;
    font-variant-numeric: tabular-nums;
    font-weight: 800;
    font-size: var(--fs-sm, 12px);
    background: color-mix(in srgb, var(--scrim) 80%, transparent);
    color: var(--typist-on-photo-glow, var(--pill-ink));
    border-radius: 10px;
  }
  .icon.bar-back { font-size: 20px; line-height: 1; overflow: hidden; }
</style>
