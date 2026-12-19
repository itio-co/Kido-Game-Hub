<script lang="ts">
  import type { PlayMeta } from './host';

  let {
    timer = null,
    showHint = false,
    hintLabel = '',
    onHint,
    showHowto = false,
    howtoLabel = '',
    onHowto,
    meta = null,
  }: {
    timer?: string | null;
    showHint?: boolean;
    hintLabel?: string;
    onHint?: () => void;
    showHowto?: boolean;
    howtoLabel?: string;
    onHowto?: () => void;
    meta?: PlayMeta | null;
  } = $props();

  const hasItems = $derived(!!(showHint && onHint) || !!(showHowto && onHowto) || !!timer || !!meta?.best || !!meta?.practice);

  let root: HTMLElement | undefined = $state();

  $effect(() => {
    const node = root;
    const phone = node?.closest('.phone') as HTMLElement | null | undefined;
    if (!node || !phone) return;
    const apply = () => {
      phone.style.setProperty('--app-play-h', `${node.offsetHeight}px`);
      phone.style.setProperty('--app-play-gap', 'var(--app-status-gap)');
    };
    const ro = new ResizeObserver(apply);
    ro.observe(node);
    apply();
    return () => {
      ro.disconnect();
      phone.style.removeProperty('--app-play-h');
      phone.style.removeProperty('--app-play-gap');
    };
  });
</script>

{#if hasItems}
<header class="play" data-testid="game-play-header" bind:this={root}>
  <div class="lead">
    {#if showHint && onHint}
      <!-- Opt-in for a game whose board is padded below this row. The app hint lives on GameStatusBar. -->
      <button type="button" class="icon hint" data-testid="game-status-hint" aria-label={hintLabel} onclick={onHint}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M9 18h6M10 21h4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
          <path d="M12 3a6 6 0 0 0-3.2 11.1c.4.4.7 1 .8 1.6h4.8c.1-.6.4-1.2.8-1.6A6 6 0 0 0 12 3z" fill="none" stroke="currentColor" stroke-width="1.7" />
        </svg>
      </button>
    {/if}
    {#if showHowto && onHowto}
      <button type="button" class="icon howto" data-testid="game-play-howto" aria-label={howtoLabel} onclick={onHowto}>?</button>
    {/if}
  </div>
  <div class="trail">
    {#if meta?.practice}<span class="prac">{meta.practice}</span>{/if}
    {#if meta?.best}
      <span class="best">🏆 <span data-testid="minigame-hud-best">{meta.best}</span>{#if meta.difficulty} <small>({meta.difficulty})</small>{/if}</span>
    {/if}
    {#if timer}
      <span class="timer" data-testid="game-status-timer" aria-label={timer}>{timer}</span>
    {/if}
  </div>
</header>
{/if}

<style>
  .play {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    min-height: 40px;
    box-sizing: border-box;
  }
  .lead, .trail {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .lead { flex: 1 1 auto; }
  .trail { flex: 0 1 auto; justify-content: flex-end; flex-wrap: wrap; }
  .hint, .howto, .timer, .best, .prac { pointer-events: auto; }
  .howto {
    width: 32px;
    height: 32px;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    font-weight: 800;
    font-size: 16px;
    line-height: 1;
  }
  .timer {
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
  .best {
    font-variant-numeric: tabular-nums;
    font-size: var(--fs-sm);
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 4px 8px;
    white-space: nowrap;
  }
  .prac {
    background: var(--accent);
    color: var(--accent-ink);
    border-radius: 8px;
    padding: 2px 6px;
    font-weight: 800;
    font-size: var(--fs-sm);
    white-space: nowrap;
  }
  /* Keep status toasts below the play header so they never cover the 6x2 tile tray. */
  :global(.phone:has([data-testid="game-play-header"]) .toast:not(.toast-low)) {
    top: calc(var(--app-status-h) + 8px);
  }
</style>
