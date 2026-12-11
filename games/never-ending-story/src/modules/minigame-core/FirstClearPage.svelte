<script lang="ts">
  import { tick } from 'svelte';
  import { t } from '../../lib/i18n';
  import { portalToPhone } from './portalToPhone';

  let { gameLabel, onContinue }: { gameLabel: string; onContinue: () => void } = $props();

  let goBtn = $state<HTMLButtonElement | undefined>(undefined);

  /** Portals onto `.phone` at z-index 230, above LabDialog (220) and the GOD bubble (200). */
  $effect(() => {
    const btn = goBtn;
    if (!btn) return;
    void tick().then(() => btn.focus({ preventScroll: true }));
  });
</script>

<div
  class="clear-page"
  data-testid="first-clear-page"
  use:portalToPhone
  role="dialog"
  aria-modal="true"
  aria-labelledby="first-clear-title"
  aria-describedby="first-clear-body"
>
  <p class="medal" aria-hidden="true">🏅</p>
  <h2 id="first-clear-title" data-testid="first-clear-title">{t('minigame.firstClear.title')}</h2>
  <p class="game" data-testid="first-clear-game">{gameLabel}</p>
  <p id="first-clear-body" class="body" data-testid="first-clear-body">{t('minigame.firstClear.body')}</p>
  <button bind:this={goBtn} type="button" class="go" data-testid="first-clear-continue" onclick={onContinue}>
    {t('minigame.firstClear.continue')}
  </button>
</div>

<style>
  .clear-page {
    position: absolute;
    inset: 0;
    z-index: 230;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 24px 20px;
    box-sizing: border-box;
    background: var(--surface);
    color: var(--text);
    text-align: center;
    overscroll-behavior-y: none;
  }
  .medal {
    margin: 0;
    font-size: 72px;
    line-height: 1;
  }
  h2 {
    margin: 0;
    font-size: calc(var(--fs) + 10px);
    line-height: 1.2;
  }
  .game {
    margin: 0;
    font-size: calc(var(--fs) + 2px);
    font-weight: 800;
    color: var(--accent);
  }
  .body {
    margin: 0 0 8px;
    max-width: 280px;
    line-height: 1.45;
    color: var(--text);
  }
  .go {
    min-height: 48px;
    min-width: 180px;
    padding: 0 20px;
    border: 0;
    border-radius: 12px;
    background: var(--accent);
    color: var(--accent-ink);
    font: inherit;
    font-weight: 800;
  }
</style>
