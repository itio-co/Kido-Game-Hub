<script lang="ts">
  import { t } from '../../lib/i18n';
  import OfflineBadge from '../../components/OfflineBadge.svelte';
  import { isHudBlocker, placeHintClear, type Box } from './hintPlace';
  import type { Snippet } from 'svelte';

  let {
    title,
    onBack,
    backLabel,
    onSettings,
    settingsLabel,
    afterTitle,
    showHint = false,
    hintLabel = '',
    onHint,
  }: {
    title: string;
    onBack?: () => void;
    backLabel?: string;
    onSettings?: () => void;
    settingsLabel?: string;
    afterTitle?: Snippet;
    /** Lightbulb. Sits in the left cluster, beside Back when Back is shown. */
    showHint?: boolean;
    hintLabel?: string;
    onHint?: () => void;
  } = $props();

  const backText = $derived(backLabel || t('minigame.bar.back'));
  const settingsText = $derived(settingsLabel || t('minigame.bar.settings'));
  const hintText = $derived(hintLabel || t('minigame.bar.hint'));

  let hintEl: HTMLButtonElement | undefined = $state();

  function toBox(rect: DOMRect): Box {
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  }

  // The lightbulb's home is the left of this bar. If that spot covers another
  // button (a scene hotspot under a notched safe area, for example), slide it
  // right inside the bar until it is clear.
  $effect(() => {
    const hint = hintEl;
    const phone = hint?.closest('.phone') as HTMLElement | null;
    const bar = hint?.closest('[data-testid="game-status-bar"]') as HTMLElement | null;
    if (!hint || !phone || !bar) return;
    let frame = 0;
    let applied = 0;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!hint.isConnected) return;
        const hintRect = hint.getBoundingClientRect();
        const barRect = bar.getBoundingClientRect();
        const view = phone.getBoundingClientRect();
        if (hintRect.width < 1 || barRect.width < 1 || view.width < 1) return;
        const flow = toBox(hintRect);
        flow.x -= applied;
        const viewport = toBox(view);
        const blockers: Box[] = [];
        for (const node of phone.querySelectorAll('button, [role="button"], [data-testid="game-status-title"]')) {
          if (node === hint || hint.contains(node)) continue;
          const isTitle = node.getAttribute('data-testid') === 'game-status-title';
          const style = getComputedStyle(node);
          if (!isTitle && (style.pointerEvents === 'none' || style.visibility === 'hidden')) continue;
          const box = toBox(node.getBoundingClientRect());
          if (!isHudBlocker(box, viewport)) continue;
          blockers.push(box);
        }
        const next = placeHintClear(flow, blockers, toBox(barRect));
        applied = Math.max(0, Math.round(next.x - flow.x));
        const want = applied > 0 ? `translateX(${applied}px)` : '';
        if (hint.style.transform !== want) hint.style.transform = want;
      });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(phone);
    const mo = new MutationObserver(place);
    mo.observe(phone, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      mo.disconnect();
      hint.style.transform = '';
    };
  });
</script>

<header class="hud" data-testid="game-status-bar">
  <div class="side left">
    {#if onBack}
      <button type="button" class="icon bar-back" data-testid="game-status-back" aria-label={backText} onclick={onBack}>←</button>
    {/if}
    {#if showHint && onHint}
      <button type="button" class="icon hint" data-testid="game-status-hint" aria-label={hintText} onclick={onHint} bind:this={hintEl}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M9 18h6M10 21h4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
          <path d="M12 3a6 6 0 0 0-3.2 11.1c.4.4.7 1 .8 1.6h4.8c.1-.6.4-1.2.8-1.6A6 6 0 0 0 12 3z" fill="none" stroke="currentColor" stroke-width="1.7" />
        </svg>
      </button>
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
  .icon.hint { position: relative; z-index: 2; }
</style>
