<script lang="ts">
  import { t } from '../../lib/i18n';
  import OfflineBadge from '../../components/OfflineBadge.svelte';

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
  } = $props();

  const backText = $derived(backLabel || t('minigame.bar.back'));
  const settingsText = $derived(settingsLabel || t('minigame.bar.settings'));
</script>

<header class="bar" data-testid="game-status-bar">
  {#if onBack}
    <button type="button" class="icon bar-back" data-testid="game-status-back" aria-label={backText} onclick={onBack}>←</button>
  {:else}
    <span class="icon ghost" aria-hidden="true"></span>
  {/if}
  <h1 class="title">{title}</h1>
  {#if timer}
    <span class="timer" data-testid="game-status-timer" aria-label={timer}>{timer}</span>
  {/if}
  <OfflineBadge inline />
  {#if showHint && onHint}
    <button type="button" class="icon" data-testid="game-status-hint" aria-label={hintLabel} onclick={onHint}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path d="M9 18h6M10 21h4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        <path d="M12 3a6 6 0 0 0-3.2 11.1c.4.4.7 1 .8 1.6h4.8c.1-.6.4-1.2.8-1.6A6 6 0 0 0 12 3z" fill="none" stroke="currentColor" stroke-width="1.7" />
      </svg>
    </button>
  {/if}
  {#if onSettings}
    <button type="button" class="icon" data-testid="hud-settings" aria-label={settingsText} onclick={onSettings}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.7" />
        <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M18 6l-1.6 1.6M7.6 16.4 6 18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
      </svg>
    </button>
  {/if}
</header>

<style>
  .bar {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: none;
    height: calc(48px + env(safe-area-inset-top));
    padding: env(safe-area-inset-top) 8px 0;
    box-sizing: border-box;
    overflow: hidden;
    background: var(--surface);
    color: var(--text);
    border-bottom: 1px solid var(--border);
    z-index: 12;
  }
  .title {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-size: calc(var(--fs) + 1px);
    font-weight: 800;
    line-height: 1.15;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    text-align: left;
  }
  .timer {
    flex: none;
    min-width: 44px;
    height: 32px;
    padding: 0 8px;
    display: grid;
    place-items: center;
    font-variant-numeric: tabular-nums;
    font-weight: 800;
    font-size: var(--fs-sm, 12px);
    background: color-mix(in srgb, var(--scrim) 80%, transparent);
    color: var(--text);
    border-radius: 10px;
  }
  .icon {
    width: 36px;
    height: 36px;
    flex: none;
    border-radius: 50%;
    border: 2px solid var(--border);
    background: var(--chip);
    color: var(--text);
    display: grid;
    place-items: center;
    padding: 0;
    font-weight: 700;
    font-size: 18px;
    line-height: 1;
  }
  .icon.bar-back { font-size: 20px; line-height: 1; overflow: hidden; }
  .icon.ghost { visibility: hidden; border-color: transparent; background: transparent; }
</style>
