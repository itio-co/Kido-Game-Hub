<script lang="ts">
  import { t } from '../../lib/i18n';
  import OfflineBadge from '../../components/OfflineBadge.svelte';
  import type { Snippet } from 'svelte';

  let {
    title,
    onBack,
    backLabel,
    onSettings,
    settingsLabel,
    afterTitle,
  }: {
    title: string;
    onBack?: () => void;
    backLabel?: string;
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
  </div>
  {#if title}
    <span class="rule"></span>
    <h1 class="place" data-testid="game-status-title">{title}</h1>
    <span class="rule"></span>
  {/if}
  <div class="side right">
    <OfflineBadge inline />
    {#if afterTitle}{@render afterTitle()}{/if}
    {#if onSettings}
      <button type="button" class="icon" data-testid="hud-settings" aria-label={settingsText} onclick={onSettings}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.7" />
          <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M18 6l-1.6 1.6M7.6 16.4 6 18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        </svg>
      </button>
    {/if}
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
  .icon.bar-back { font-size: 20px; line-height: 1; overflow: hidden; }
</style>
