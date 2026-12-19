<script lang="ts">
  import { t } from '../../lib/i18n';
  import { formatScore, formatTime, type WinResult } from './result';
  import { getContext, type Snippet } from 'svelte';
  import { HOST_KEY, type MinigameHostApi } from './host';
  import FirstClearPage from './FirstClearPage.svelte';
  import { peekFirstClearPage, takeFirstClearPage } from './firstClear';
  import { getWinShareHandler, shareEveryGameEnabled, shouldAutoShare } from './shareHook';

  let {
    result,
    onContinue,
    onReplay,
    onClose,
    onEndSession,
    extraFirst = false,
    onShare,
    children,
  }: {
    result: WinResult;
    onContinue?: () => void;
    /** Used only outside a MinigameHost; inside one, "play again" always boots a fresh session. */
    onReplay?: () => void;
    onClose?: () => void;
    /** Clears the module's saved in-progress run when this session ends (session data only). */
    onEndSession?: () => void;
    /**
     * The game's own buttons (children) are the default action: shown above play again / close,
     * and the child marked `data-win-default` gets focus, so Enter or Space presses it.
     */
    extraFirst?: boolean;
    /** Share this verified session (share module). */
    onShare?: () => void | Promise<void>;
    children?: Snippet;
  } = $props();

  const host = getContext<MinigameHostApi | undefined>(HOST_KEY);
  let replaying = $state(false);
  let sharing = $state(false);
  const autoShare = $derived(shouldAutoShare(!!onShare, $shareEveryGameEnabled));
  const canShare = $derived(!!onShare || autoShare);
  async function share(): Promise<void> {
    if (sharing || !canShare) return;
    sharing = true;
    try {
      if (onShare) await onShare();
      else {
        const handler = getWinShareHandler();
        if (handler) {
          await handler({
            module: result.game,
            gameLabel: result.gameLabel,
            stars: result.stars,
            score: result.score,
            timeMs: result.timeMs,
            difficulty: result.difficulty,
          });
        }
      }
    } finally { sharing = false; }
  }
  function replayNow(): void {
    if (replaying) return;
    replaying = true;
    if (host) host.replay(onEndSession);
    else onReplay?.();
  }

  /** After a first clear, show the achievement page, then run the button the player just pressed. */
  let clearPage = $state(false);
  let afterClear = $state<(() => void) | null>(null);
  function afterWin(action: () => void): void {
    if (!peekFirstClearPage()) {
      action();
      return;
    }
    afterClear = action;
    clearPage = true;
  }
  function finishClear(): void {
    takeFirstClearPage();
    const action = afterClear;
    afterClear = null;
    action?.();
    clearPage = false;
  }
  function replay(): void {
    afterWin(replayNow);
  }

  let scrim = $state<HTMLDivElement | undefined>(undefined);
  let continueBtn = $state<HTMLButtonElement | undefined>(undefined);
  let extraEl = $state<HTMLDivElement | undefined>(undefined);
  const scoreMetric = $derived(result.metric === 'score');
  const subtitle = $derived(result.subtitle ?? t('minigame.winSubtitle'));
  const hasActions = $derived(!!onReplay || !!onClose);
  const bestScoreText = $derived(result.bestScore != null ? formatScore(result.bestScore) : '—');

  /**
   * Render on `.phone`, outside any translated event view, matching LeaveEventHost.
   * The scrim is MOVED out of its parent, so it must stay this component's ONLY root node: Svelte tears a
   * component down by walking `nextSibling` from its first root to its last, and with an earlier sibling root
   * (the old top-level `{#if clearPage}` block) the walk never met the moved end node and deleted every later
   * sibling in the parent, blanking the event scene after Crossword → Continue. FirstClearPage portals itself.
   */
  $effect(() => {
    const node = scrim;
    if (!node) return;
    const host = document.querySelector('.phone');
    if (host && node.parentElement !== host) host.appendChild(node);
    if (!clearPage) {
      const preferred = extraFirst ? extraEl?.querySelector<HTMLElement>('[data-win-default]') : null;
      (preferred ?? continueBtn)?.focus({ preventScroll: true });
    }
    return () => {
      node.remove();
    };
  });
</script>

<div
  bind:this={scrim}
  class="win-scrim"
  class:hidden={clearPage}
  data-testid="minigame-win-dialog"
  role="presentation"
  aria-hidden={clearPage ? 'true' : undefined}
>
  {#if clearPage}
    <FirstClearPage gameLabel={result.gameLabel} onContinue={finishClear} />
  {/if}

  <div
    class="win-card"
    role="dialog"
    aria-modal="true"
    aria-labelledby="minigame-win-title"
    aria-describedby="minigame-win-subtitle"
    tabindex="-1"
  >
    <p class="game" data-testid="minigame-win-game">{result.gameLabel}</p>
    <h2 id="minigame-win-title" data-testid="minigame-win-title">{t('minigame.winTitle')}</h2>
    <p id="minigame-win-subtitle" class="sub" data-testid="minigame-win-subtitle">{subtitle}</p>
    <p class="diff" data-testid="minigame-win-difficulty">{result.difficulty}</p>

    <p
      class="stars"
      data-testid="minigame-win-stars"
      data-stars={String(result.stars)}
      aria-label={t('minigame.winStars', { n: result.stars })}
    >
      {#each [1, 2, 3] as n (n)}
        <span class="star" class:on={n <= result.stars} style="--d: {(n - 1) * 120}ms">{n <= result.stars ? '⭐' : '☆'}</span>
      {/each}
    </p>

    <dl class="stats">
      {#if scoreMetric}
        <div>
          <dt>{t('minigame.winScoreLabel')}</dt>
          <dd data-testid="minigame-win-score">{formatScore(result.score ?? 0)}</dd>
        </div>
        <div>
          <dt>{t('minigame.winBestLabel')}</dt>
          <dd data-testid="minigame-win-best">{bestScoreText}</dd>
        </div>
      {:else}
        <div>
          <dt>{t('minigame.winTimeLabel')}</dt>
          <dd data-testid="minigame-win-time">{formatTime(result.timeMs)}</dd>
        </div>
        <div>
          <dt>{t('minigame.winBestLabel')}</dt>
          <dd data-testid="minigame-win-best">{result.bestMs != null ? formatTime(result.bestMs) : '—'}</dd>
        </div>
      {/if}
    </dl>

    {#if scoreMetric}
      <p class="time-line" data-testid="minigame-win-time">{t('minigame.winTimeLabel')} {formatTime(result.timeMs)}</p>
    {/if}

    {#if result.isNewRecord}
      <p class="record" data-testid="minigame-win-record">{t('minigame.winNewRecord')}</p>
    {/if}

    {#if result.hints != null}
      <p class="hints" data-testid="minigame-win-hints">
        {result.hints > 0 ? t('minigame.winHints', { n: result.hints }) : t('minigame.winHintsNone')}
      </p>
    {/if}

    {#if result.detail}
      <p class="hints" data-testid="minigame-win-detail">{result.detail}</p>
    {/if}

    {#if children && extraFirst}
      <div class="extra first" bind:this={extraEl}>
        {@render children()}
      </div>
    {/if}


    {#if canShare}
      <button type="button" class="share" data-testid="win-share" disabled={sharing} onclick={() => void share()}>{sharing ? t('share.busy') : t('share.cta')}</button>
    {/if}

    {#if hasActions}
      <div class="actions">
        {#if onReplay}
          <button
            bind:this={continueBtn}
            type="button"
            class={extraFirst ? 'ghost' : 'go'}
            data-testid="minigame-win-replay"
            disabled={replaying}
            onclick={replay}
          >
            {t('minigame.winReplay')}
          </button>
        {/if}
        {#if onClose}
          <button
            type="button"
            class="ghost"
            data-testid="minigame-win-close"
            onclick={() => afterWin(() => onClose?.())}
          >
            {t('minigame.winClose')}
          </button>
        {/if}
      </div>
    {:else if onContinue}
      <button
        bind:this={continueBtn}
        type="button"
        class="go"
        data-testid="minigame-win-continue"
        onclick={() => afterWin(() => onContinue())}
      >
        {t('minigame.winContinue')}
      </button>
    {/if}

    {#if children && !extraFirst}
      <div class="extra">
        {@render children()}
      </div>
    {/if}
  </div>
</div>

<style>
  .win-scrim.hidden {
    display: none;
  }
  .win-scrim {
    position: absolute;
    inset: 0;
    z-index: 36;
    background: var(--scrim);
    display: flex;
    justify-content: center;
    padding: 24px 16px;
    box-sizing: border-box;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .win-card {
    position: relative;
    width: 100%;
    max-width: 320px;
    /* auto margins centre the card, and let it scroll from the top when the screen is short */
    margin: auto 0;
    background: var(--surface);
    border: 2px solid var(--border);
    border-radius: 16px;
    padding: 20px 16px 18px;
    color: var(--text);
    box-shadow: 0 12px 32px color-mix(in srgb, var(--scrim) 80%, transparent);
    outline: none;
    text-align: center;
  }
  .game {
    margin: 0 0 4px;
    font-size: var(--fs-sm);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .win-card h2 {
    margin: 0;
    font-size: calc(var(--fs) + 10px);
    line-height: 1.2;
  }
  .sub { margin: 6px 0 10px; line-height: 1.45; }
  .diff {
    display: inline-block;
    margin: 0 0 12px;
    background: var(--chip);
    border: 1px solid var(--border);
    border-radius: 999px;
    padding: 3px 10px;
    font-size: var(--fs-sm);
    font-weight: 700;
  }
  .stars {
    display: flex;
    justify-content: center;
    gap: 8px;
    margin: 0 0 14px;
    font-size: 32px;
    letter-spacing: 2px;
    line-height: 1;
  }
  .star {
    display: inline-block;
    opacity: 0.35;
    transform: scale(0.6);
  }
  .star.on {
    opacity: 1;
    animation: star-pop 0.45s ease-out both;
    animation-delay: var(--d, 0ms);
  }
  @keyframes star-pop {
    0% { transform: scale(0.4); opacity: 0; }
    70% { transform: scale(1.18); opacity: 1; }
    100% { transform: scale(1); opacity: 1; }
  }
  .stats {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin: 0 0 10px;
    text-align: center;
  }
  .stats dt {
    margin: 0;
    font-size: var(--fs-sm);
    color: var(--text-muted);
  }
  .stats dd {
    margin: 2px 0 0;
    font-variant-numeric: tabular-nums;
    font-weight: 800;
    font-size: calc(var(--fs) + 4px);
  }
  .time-line {
    margin: 0 0 10px;
    font-size: var(--fs-sm);
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }
  .record {
    display: inline-block;
    margin: 0 0 10px;
    background: var(--accent);
    color: var(--accent-ink);
    border-radius: 999px;
    padding: 3px 10px;
    font-weight: 800;
    font-size: var(--fs-sm);
    animation: badge-pop 0.45s ease-out both;
  }
  @keyframes badge-pop {
    0% { transform: scale(0.7); opacity: 0; }
    70% { transform: scale(1.08); }
    100% { transform: scale(1); opacity: 1; }
  }
  .hints { margin: 0 0 14px; font-size: var(--fs-sm); color: var(--text-muted); }
  .actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .actions:has(button:only-child) { grid-template-columns: 1fr; }
  .go, .ghost {
    min-height: 44px;
    width: 100%;
    border-radius: 10px;
    font-weight: 700;
    padding: 8px 14px;
  }
  .go {
    border: 1px solid var(--border);
    background: var(--chip);
    color: var(--text);
  }
  .ghost {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--text);
  }
  .extra { margin-top: 10px; }
  .extra.first { margin: 0 0 10px; }
  .extra.first :global(button:first-child) { margin-top: 0; }
  .extra :global(button.win-extra-primary:focus-visible) { outline: 3px solid var(--border); outline-offset: 2px; }
  .extra :global(.win-extra-note) {
    margin: 0 0 8px;
    font-size: var(--fs-sm);
    opacity: 0.85;
  }
  .extra :global(.win-nick) {
    display: grid;
    gap: 6px;
    text-align: left;
    margin: 0 0 8px;
  }
  .extra :global(.win-nick input) {
    height: 44px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: var(--surface-2);
    color: var(--text);
    padding: 8px 10px;
  }
  .extra :global(button) {
    min-height: 44px;
    width: 100%;
    margin-top: 8px;
    border-radius: 10px;
    font-weight: 700;
    padding: 8px 14px;
  }
  .extra :global(button.win-extra-primary) {
    border: 0;
    background: var(--accent);
    color: var(--accent-ink);
  }
  .extra :global(.win-vs) {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px;
    border-radius: 14px;
    width: 100%;
    box-sizing: border-box;
    margin: 0 0 8px;
    text-align: center;
  }
  .extra :global(.win-vs.win) { background: var(--success); }
  .extra :global(.win-vs.lose) { background: var(--danger); }
  .extra :global(.win-vs.tie) { background: var(--surface-2); }
  .extra :global(button.win-extra-ghost) {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--text);
  }
  @media (prefers-reduced-motion: reduce) {
    .star.on, .record { animation: none; transform: none; opacity: 1; }
  }
  /* Landscape phones: keep the whole result on one screen. */
  @media (max-height: 480px) {
    .win-scrim { padding: 6px 12px; }
    .win-card { max-width: 440px; padding: 8px 14px 10px; }
    .game { margin: 0; }
    .win-card h2 { font-size: calc(var(--fs) + 4px); }
    .sub { margin: 2px 0 4px; line-height: 1.25; }
    .diff { margin: 0 0 4px; }
    .stars { margin: 0 0 4px; font-size: 24px; }
    .stats { margin: 0 0 4px; gap: 4px; }
    .stats dd { font-size: var(--fs); }
    .time-line, .hints { margin: 0 0 4px; }
    .record { margin: 0 0 4px; }
    .go, .ghost { min-height: 38px; padding: 4px 12px; }
  }
  button.share {
    width: 100%;
    min-height: 44px;
    margin: 0 0 8px;
    border: 0;
    border-radius: 999px;
    background: var(--accent);
    color: var(--accent-ink);
    font: inherit;
    font-weight: 800;
  }
  button.share:disabled { opacity: 0.6; }
</style>
