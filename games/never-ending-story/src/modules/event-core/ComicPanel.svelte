<script lang="ts">
  import type { Snippet } from 'svelte';
  import { imageUrl } from '../../lib/imageUrl';
  import { artPctToPx, layoutBubbles, type FaceMask, type Rect } from './bubbleLayout';
  import { swipeDirection } from './swipe';

  export type ComicLine = { id: string; who: string; text: string; x: number; y: number; w: number };
  export type { FaceMask };

  let {
    image,
    lines,
    caption,
    tapLabel,
    count,
    index,
    onNext,
    onPrev = undefined,
    actions = undefined,
    faces = [],
  }: {
    image: string;
    lines: ComicLine[];
    caption: string;
    tapLabel: string;
    count: number;
    index: number;
    onNext: () => void;
    /** Swipe right (finger moves left→right) goes back a page; no button for it. */
    onPrev?: () => void;
    /** Controls shown at the right end of the bottom bar (e.g. the single skip button). */
    actions?: Snippet;
    /** Face/head masks in % of the source art. Authored bubble coords are only a preference. */
    faces?: FaceMask[];
  } = $props();

  let start: { x: number; y: number; id: number } | null = null;
  let swallowClick = false;
  let linesBox: HTMLDivElement | undefined;
  let artBox: HTMLDivElement | undefined;
  const debugFaces = typeof location !== 'undefined' && new URLSearchParams(location.search).has('debugFaces');

  const FONT_SCALES = [1, 0.92, 0.84, 0.76, 0.68, 0.6, 0.52];

  function resetBubble(el: HTMLElement, scale: number): void {
    el.style.setProperty('--bub-scale', String(scale));
    el.style.left = '';
    el.style.top = '';
    el.style.width = '';
    el.style.maxWidth = '';
  }

  function applyBubbles(els: HTMLElement[], placed: Rect[], bounds: Rect): void {
    els.forEach((el, index) => {
      const box = placed[index];
      el.style.width = `${box.w}px`;
      el.style.maxWidth = `${box.w}px`;
      el.style.left = `${box.x - bounds.x}px`;
      el.style.top = `${box.y - bounds.y}px`;
    });
  }

  /**
   * Keep every bubble inside the padded art frame, off face masks, and off
   * the other bubbles. Long English lines grow wider or the font steps down
   * until the whole line fits — the tap target covers the comic, so a bubble
   * cannot scroll.
   */
  function clampBubbles(): void {
    const node = linesBox;
    const art = artBox;
    if (!node || !art) return;
    const els = [...node.querySelectorAll<HTMLElement>('.bub')];
    if (!els.length) return;
    const artR = art.getBoundingClientRect();
    const boundR = node.getBoundingClientRect();
    if (boundR.width < 8 || boundR.height < 8) return;
    const bounds = { x: boundR.x - artR.x, y: boundR.y - artR.y, w: boundR.width, h: boundR.height };
    const masks = faces.map((face) => artPctToPx(face, artR.width, artR.height));
    const minW = Math.max(72, bounds.w * 0.22);

    for (const scale of FONT_SCALES) {
      for (const el of els) resetBubble(el, scale);
      const preferred = els.map((el) => {
        const b = el.getBoundingClientRect();
        return { x: b.x - artR.x, y: b.y - artR.y, w: b.width, h: b.height };
      });
      const cache = new Map<string, number>();
      const placed = layoutBubbles({
        preferred,
        bounds,
        masks,
        minW: Math.min(minW, bounds.w),
        heightAt: (index, width) => {
          const key = `${index}:${Math.round(width)}`;
          const hit = cache.get(key);
          if (hit != null) return hit;
          const el = els[index];
          el.style.width = `${width}px`;
          el.style.maxWidth = `${width}px`;
          const h = el.getBoundingClientRect().height;
          cache.set(key, h);
          return h;
        },
      });
      if (placed) {
        applyBubbles(els, placed, bounds);
        return;
      }
    }

    for (const el of els) resetBubble(el, FONT_SCALES[FONT_SCALES.length - 1]);
    let y = bounds.y;
    const width = bounds.w;
    for (const el of els) {
      el.style.width = `${width}px`;
      el.style.maxWidth = `${width}px`;
      const h = el.getBoundingClientRect().height;
      el.style.left = '0px';
      el.style.top = `${y - bounds.y}px`;
      y += h + 4;
    }
  }

  $effect(() => {
    void image;
    void lines;
    void index;
    void faces;
    const node = linesBox;
    if (!node) return;
    const ro = new ResizeObserver(() => clampBubbles());
    ro.observe(node);
    const id = requestAnimationFrame(() => clampBubbles());
    let cancelled = false;
    void document.fonts?.ready.then(() => {
      if (!cancelled) clampBubbles();
    });
    return () => { cancelled = true; cancelAnimationFrame(id); ro.disconnect(); };
  });

  function down(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    start = { x: event.clientX, y: event.clientY, id: event.pointerId };
  }

  function up(event: PointerEvent): void {
    if (!start || start.id !== event.pointerId) return;
    const dir = swipeDirection(event.clientX - start.x, event.clientY - start.y);
    start = null;
    if (!dir) return;
    swallowClick = true; // the click that follows a swipe must not also advance
    setTimeout(() => (swallowClick = false), 400);
    if (dir === 'next') onNext();
    else onPrev?.();
  }

  function tap(): void {
    if (swallowClick) { swallowClick = false; return; }
    onNext();
  }
</script>

<div
  class="cs"
  data-testid="comic-panel"
  role="presentation"
  onpointerdown={down}
  onpointerup={up}
  onpointercancel={() => (start = null)}
>
  <button type="button" class="tap" data-testid="comic-tap" aria-label={tapLabel} onclick={tap}></button>
  <div class="head">
    <p class="cap" data-testid="comic-caption">{caption}</p>
  </div>
  <div class="stage">
    <div class="art" data-testid="comic-art" bind:this={artBox}>
      <img src={imageUrl(image)} alt="" draggable="false" />
      {#if debugFaces}
        {#each faces as face (face.name)}
          <i
            class="face-mask"
            data-testid="comic-face-mask"
            style="left:{face.x}%;top:{face.y}%;width:{face.w}%;height:{face.h}%"
            title={face.name}
          ></i>
        {/each}
      {/if}
      <div class="lines" data-testid="comic-bubbles" bind:this={linesBox}>
        {#each lines as line (line.id)}
          <span
            class="bub"
            data-testid="comic-bubble"
            style="--x:{line.x}%;--y:{line.y}%;--w:{line.w}%"
          ><b>{line.who}</b><span class="txt">{line.text}</span></span>
        {/each}
      </div>
    </div>
  </div>
  <div class="foot">
    <div class="bar">
      <span class="dots" data-testid="comic-dots" aria-label="{index + 1}/{count}">{#each { length: count } as _, i (i)}<i class:on={i === index}></i>{/each}</span>
      <span class="tapnext" data-testid="comic-tapnext">{tapLabel}</span>
      {#if actions}<span class="actions">{@render actions()}</span>{/if}
    </div>
  </div>
</div>

<style>
  .cs {
    position: absolute;
    inset: 0;
    background: var(--surface);
    overflow: hidden;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    display: flex;
    flex-direction: column;
  }
  .tap { position: absolute; inset: 0; z-index: 1; border: 0; padding: 0; background: transparent; }
  /* Reserved band under the app status bar and the per-game header. */
  .head {
    flex: 0 0 auto;
    z-index: 3;
    padding: var(--app-status-h, calc(82px + env(safe-area-inset-top))) 4% 8px;
    box-sizing: border-box;
    pointer-events: none;
  }
  .cap {
    box-sizing: border-box;
    margin: 0;
    background: var(--surface);
    color: var(--text);
    border-radius: 10px;
    /* Same inner padding as the speech bubbles (10×12 at the design size). */
    padding: 10px 12px;
    font-size: var(--fs);
    line-height: 1.45;
    text-align: left;
    box-shadow: 0 2px 6px color-mix(in srgb, var(--scrim) 64%, transparent);
  }
  .stage {
    flex: 1 1 auto;
    min-height: 0;
    position: relative;
    container-type: size;
    display: grid;
    place-items: center;
  }
  /* Fit the whole 9:16 page in the remaining area so the caption never covers the art. */
  .art {
    position: relative;
    container-type: inline-size;
    aspect-ratio: 720 / 1280;
    width: min(100%, calc(100cqh * 720 / 1280));
    height: min(100%, calc(100cqw * 1280 / 720));
    max-width: 100%;
    max-height: 100%;
  }
  .art img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: fill; pointer-events: none; }
  .face-mask {
    position: absolute;
    z-index: 3;
    box-sizing: border-box;
    pointer-events: none;
    border: 2px solid var(--border);
    background: var(--surface);
  }
  /* Inset the bubble layer from the art frame (>= 10px, a little more on a wider art box). */
  .lines { position: absolute; inset: max(10px, 3cqw); z-index: 2; pointer-events: none; }
  /* Bubble type tracks the art width (design size ~390px) so a long line cannot spill into the next strip. */
  .bub {
    position: absolute;
    box-sizing: border-box;
    z-index: 2;
    pointer-events: none;
    left: min(var(--x), calc(100% - var(--w)));
    top: var(--y);
    /* Authored width is the box, for both languages. Long lines may still grow in layoutBubbles. */
    width: min(var(--w), 100%);
    max-width: 100%;
    background: var(--surface-2);
    color: var(--text);
    border-radius: 16px;
    /* Same 10×12 rhythm as the caption, with a floor so small art never jams the text against the border.
       Use a unitless coefficient times cqw — `10px * 100cqw` is an invalid length×length product and
       the declaration was being dropped (computed padding 0). */
    padding: 10px 12px;
    padding: clamp(8px, calc(10 * 100cqw / 390), 10px) clamp(10px, calc(12 * 100cqw / 390), 12px);
    --bub-scale: 1;
    font-size: calc(clamp(12px, var(--fs) * (100cqw / 390px), var(--fs)) * var(--bub-scale));
    line-height: 1.35;
    text-align: left;
    min-width: 0;
    overflow-wrap: break-word;
    box-shadow: 0 2px 6px color-mix(in srgb, var(--scrim) 64%, transparent);
  }
  .bub b { display: block; font-size: calc(clamp(10px, var(--fs-sm) * (100cqw / 390px), var(--fs-sm)) * var(--bub-scale, 1)); color: var(--text); }
  .bub .txt { display: block; }
  /* Bottom bar: the dots, the tap hint and the actions; keeps clear of the event's round back button
     at the bottom-right (12px + 64px). */
  .foot { flex: 0 0 auto; z-index: 3; padding: 0 4% calc(14px + env(safe-area-inset-bottom)); pointer-events: none; }
  .bar { min-height: 64px; display: flex; align-items: center; gap: 10px; padding-right: 76px; }
  .dots { display: flex; gap: 8px; flex: 0 0 auto; }
  .dots i { width: 9px; height: 9px; border-radius: 50%; background: color-mix(in srgb, var(--foam) 40%, transparent); }
  .dots i.on { background: var(--surface-2); }
  .tapnext { flex: 1 1 auto; min-width: 0; color: var(--text); font-size: var(--fs-sm); text-shadow: 0 1px 3px var(--scrim); text-align: right; }
  .actions { flex: 0 0 auto; pointer-events: auto; }
</style>
