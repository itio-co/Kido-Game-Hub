<script lang="ts">
  import { t } from '../../lib/i18n';

  let { gameLabel, onContinue }: { gameLabel: string; onContinue: () => void } = $props();

  let root = $state<HTMLDivElement | undefined>(undefined);
  let goBtn = $state<HTMLButtonElement | undefined>(undefined);

  /**
   * Render on `.phone`, outside any translated event view, matching WinResultDialog.
   * Inside an overlay that marks itself `data-overlay-host` (the GOD Lab layer sits above `.phone` content),
   * stay in that overlay instead, or the page would open underneath it.
   */
  $effect(() => {
    const node = root;
    if (!node) return;
    const host = node.parentElement?.closest('[data-overlay-host]') ?? document.querySelector('.phone');
    if (host && node.parentElement !== host) host.appendChild(node);
    goBtn?.focus();
    return () => {
      node.remove();
    };
  });
</script>

<div
  bind:this={root}
  class="clear-page"
  data-testid="first-clear-page"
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
    z-index: 40;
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
