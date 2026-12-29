<script lang="ts">
  /**
   * Shared grid list control: equal-size slots in auto-fill columns, a name under each art,
   * an optional ×N count badge, dashed empty placeholders filling at least `minRows` rows.
   * Self-contained: only Svelte itself is imported, data comes in through plain props, colours use
   * CSS custom properties with fallbacks. Built so it can be ported to Kido UI with minimal changes.
   */
  import type { Snippet } from 'svelte';
  import { emptySlotCount, type GridListItem } from './gridList';

  let {
    items,
    minRows = 3,
    minSlots = 0,
    onSelect,
    art,
    minColumnWidth = 56,
    gap = 6,
    testid = 'grid-list',
    emptyTestid = 'item-slot-empty',
  }: {
    items: readonly GridListItem[];
    /** Empty dashed placeholders fill at least this many full rows. */
    minRows?: number;
    /** Extra floor on the total number of cells. */
    minSlots?: number;
    onSelect?: (id: string) => void;
    /** Optional custom art for a slot (e.g. an inline SVG). Falls back to `item.icon`. */
    art?: Snippet<[GridListItem]>;
    /** Minimum slot width in px; the column count follows from the available width. */
    minColumnWidth?: number;
    gap?: number;
    testid?: string;
    emptyTestid?: string;
  } = $props();

  let columns = $state(1);
  let gridEl = $state<HTMLElement | null>(null);

  $effect(() => {
    const el = gridEl;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const n = getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length;
      if (n > 0 && n !== columns) columns = n;
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  });

  const empties = $derived(emptySlotCount(items.length, columns, minRows, minSlots));

  function name(item: GridListItem): string {
    if (item.ariaLabel) return item.ariaLabel;
    return item.count === null || item.count === undefined ? item.label : `${item.label} ×${item.count}`;
  }
</script>

<div
  class="gl"
  data-testid={testid}
  data-columns={columns}
  bind:this={gridEl}
  style="--gl-min: {minColumnWidth}px; --gl-gap: {gap}px"
>
  {#each items as item (item.id)}
    <button
      type="button"
      class="gl-slot"
      class:locked={item.locked}
      class:fresh={item.fresh}
      data-testid={item.testid ?? 'item-slot-' + item.id}
      data-item={item.id}
      data-locked={item.locked ? 'yes' : undefined}
      aria-label={name(item)}
      onclick={() => onSelect?.(item.id)}
    >
      <span class="gl-art">
        {#if art}
          {@render art(item)}
        {:else if item.icon}
          <img src={item.icon} alt="" />
        {:else}
          <span class="gl-fallback" aria-hidden="true">{item.label.slice(0, 1)}</span>
        {/if}
      </span>
      {#if item.badge}<span class="gl-badge">{item.badge}</span>{/if}
      <span class="gl-name">{item.label}</span>
      {#if item.count !== null && item.count !== undefined}
        <span class="gl-count" data-testid={item.countTestid ?? "item-count"} aria-hidden="true">×{item.count}</span>
      {/if}
    </button>
  {/each}
  {#each Array.from({ length: empties }, (_, index) => index) as index (index)}
    <div class="gl-empty" data-testid={emptyTestid} aria-hidden="true"></div>
  {/each}
</div>

<style>
  .gl {
    --gl-label-size: calc(var(--fs-sm, 0.85rem) * 0.85);
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(var(--gl-min, 56px), 1fr));
    align-items: start;
    gap: var(--gl-gap, 6px);
    padding: 4px 2px 8px;
  }
  /* One cell box for filled, locked and empty slots: a square art area plus two label lines. */
  .gl-slot,
  .gl-empty {
    position: relative;
    width: 100%;
    min-width: 0;
    max-width: 100%;
    min-height: 0;
    margin: 0;
    box-sizing: border-box;
    padding: 4px 3px 3px;
    border-radius: 8px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto;
    gap: 2px;
  }
  .gl-slot::before,
  .gl-empty::before {
    content: '';
    grid-area: 1 / 1;
    width: 100%;
    aspect-ratio: 1;
    visibility: hidden;
    pointer-events: none;
  }
  .gl-slot::after,
  .gl-empty::after {
    content: '';
    grid-area: 2 / 1;
    height: calc(var(--gl-label-size) * 2.6);
    visibility: hidden;
    pointer-events: none;
  }
  .gl-slot {
    border: 2px solid var(--cyan);
    background: var(--hud);
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }
  .gl-art {
    grid-area: 1 / 1;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    position: relative;
    overflow: hidden;
    display: grid;
    place-items: center;
  }
  .gl-art img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    object-position: center;
    pointer-events: none;
  }
  .gl-art > :global(svg) {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    object-position: center;
    pointer-events: none;
  }
  .gl-fallback {
    font-size: 0.95rem;
    font-weight: 800;
  }
  .gl-name {
    grid-area: 2 / 1;
    flex: none;
    width: 100%;
    height: 2.6em;
    font-size: var(--gl-label-size);
    font-weight: 700;
    line-height: 1.3;
    color: inherit;
    text-align: center;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .gl-badge {
    position: absolute;
    top: 2px;
    left: 2px;
    max-width: calc(100% - 4px);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: calc(var(--fs-sm, 0.85rem) * 0.7);
    font-weight: 600;
    line-height: 1.3;
    padding: 0 5px;
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--text);
  }
  .gl-count {
    position: absolute;
    top: 0;
    right: 0;
    min-width: 18px;
    padding: 0 4px;
    border-radius: 999px;
    background: var(--coin, var(--accent));
    color: var(--coin-ink, var(--accent-ink));
    border: 2px solid var(--border);
    font-weight: 800;
    font-size: calc(var(--fs-sm, 15px) * 0.75);
    line-height: 1.35;
    text-align: center;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
    box-sizing: border-box;
  }
  .gl-slot.locked .gl-art {
    opacity: 0.75;
  }
  .gl-slot.fresh {
    animation: gl-fresh 0.7s ease;
  }
  @keyframes gl-fresh {
    0% { transform: scale(0.86); box-shadow: 0 0 0 0 var(--cyan); }
    45% { transform: scale(1.08); box-shadow: 0 0 0 6px transparent; }
    100% { transform: scale(1); }
  }
  @media (prefers-reduced-motion: reduce) {
    .gl-slot.fresh { animation: none; }
  }
  .gl-empty {
    border: 2px dashed color-mix(in srgb, var(--line, var(--border)) 55%, transparent);
    background: color-mix(in srgb, var(--paper, var(--surface)) 40%, transparent);
  }
</style>
