<script lang="ts">
  /**
   * ดาวดวงเล็กๆ วิ๊งๆ — tiny twinkling mini stars around the host.
   * Place inside a `position: relative` parent. Colours come only from CSS tokens.
   */
  import { onDestroy } from 'svelte';
  import { animate } from 'motion';
  import { motionAllowed } from './motionPref.ts';
  import { sparkleLayout, STAR4_POINTS, STAR5_POINTS } from './sparkles.ts';

  let {
    active = true,
    disabled = false,
    count = 12,
    seed = 7,
    minSize = 11,
    maxSize = 22,
    margin = 4,
    testid = 'fx-sparkles',
  }: {
    active?: boolean;
    disabled?: boolean;
    count?: number;
    seed?: number;
    minSize?: number;
    maxSize?: number;
    margin?: number;
    testid?: string;
  } = $props();

  const specs = $derived(sparkleLayout({ count, seed, minSize, maxSize, margin }));
  const show = $derived(active && motionAllowed(disabled));
  let layer = $state<HTMLDivElement | null>(null);
  let controls: { stop(): void }[] = [];

  function clear(): void {
    for (const c of controls) { try { c.stop(); } catch { /* finished */ } }
    controls = [];
  }

  $effect(() => {
    const el = layer;
    void specs;
    if (!show || !el) return;
    clear();
    const stars = Array.from(el.querySelectorAll<SVGElement>('.fx-star'));
    stars.forEach((star, i) => {
      const s = specs[i];
      if (!s) return;
      controls.push(animate(
        star,
        { scale: [0, 1.25, 0.85, 1], opacity: [0, 1, 0.75, 1], rotate: [s.rotate - 30, s.rotate] },
        { delay: s.delay, duration: 0.45, ease: 'easeOut' },
      ));
      controls.push(animate(
        star,
        { scale: [1, 0.55, 1.1, 0.7, 1], opacity: [1, 0.45, 1, 0.55, 1], y: [0, -3, 0, 2, 0] },
        { delay: s.delay + 0.45, duration: s.period * 2, repeat: Infinity, ease: 'easeInOut' },
      ));
    });
    return clear;
  });

  onDestroy(clear);
</script>

{#if show}
  <div class="fx-sparkles" bind:this={layer} aria-hidden="true" data-testid={testid}>
    {#each specs as s, i (i)}
      <svg
        class="fx-star tone{s.tone}"
        viewBox="0 0 100 100"
        style="left: {s.x}%; top: {s.y}%; width: {s.size}px; height: {s.size}px;"
      >
        <polygon points={s.points === 5 ? STAR5_POINTS : STAR4_POINTS} />
      </svg>
    {/each}
  </div>
{/if}

<style>
  .fx-sparkles { position: absolute; inset: 0; pointer-events: none; overflow: visible; z-index: 5; }
  .fx-star {
    position: absolute; translate: -50% -50%; overflow: visible; opacity: 0;
    filter: drop-shadow(0 0 1.5px color-mix(in srgb, var(--mwd-ink, var(--text)) 45%, transparent)) drop-shadow(0 0 3px color-mix(in srgb, currentColor 70%, transparent));
  }
  .fx-star polygon { fill: currentColor; stroke: color-mix(in srgb, var(--mwd-ink, var(--text)) 38%, transparent); stroke-width: 5; stroke-linejoin: round; }
  .tone0 { color: var(--fx-spark, var(--mwd-spark, var(--accent))); }
  .tone1 { color: var(--fx-spark-light, var(--foam, var(--text))); }
  .tone2 { color: var(--fx-spark-warm, var(--mwd-apply, var(--accent))); }
</style>
