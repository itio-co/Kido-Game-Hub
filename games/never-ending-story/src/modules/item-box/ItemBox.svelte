<script lang="ts">
  import { ItemDetail, ItemIcon, itemCopy, itemForBagId, itemIconFile, itemImageFile } from '../item';
  import { getLocale } from '../../lib/i18n';
  import { imageUrl } from '../../lib/imageUrl';

  let {
    title,
    ownedIds,
    freshId = null,
    emptyText,
    closeLabel,
    slots = 6,
    testid = 'item-box',
    onClose,
    embedded = false,
    counts = {},
    countLabel,
  }: {
    title: string;
    ownedIds: readonly string[];
    freshId?: string | null;
    emptyText: string;
    closeLabel: string;
    slots?: number;
    testid?: string;
    onClose?: () => void;
    embedded?: boolean;
    /** 1.2.0: stack sizes by id (e.g. coins from the server wallet). An id with a count shows one slot with ×N. */
    counts?: Readonly<Record<string, number>>;
    /** Accessible name of a count badge, e.g. (n) => `${n} coins`. */
    countLabel?: (n: number) => string;
  } = $props();

  let selectedId = $state<string | null>(null);

  const views = $derived(ownedIds.map((id) => {
    const item = itemForBagId(id);
    const copy = item ? itemCopy(item, getLocale()) : { title: id, description: '' };
    const icon = item ? itemIconFile(item) : undefined;
    const file = item ? itemImageFile(item) : undefined;
    return {
      id,
      title: copy.title,
      description: copy.description,
      iconUrl: icon ? imageUrl(icon) : '',
      imageUrl: file ? imageUrl(file) : '',
      fresh: freshId === id,
      count: Object.prototype.hasOwnProperty.call(counts, id) ? Math.max(0, Math.floor(counts[id] ?? 0)) : null,
    };
  }));

  const selected = $derived(views.find((item) => item.id === selectedId) ?? null);
  const empties = $derived(Math.max(0, slots - ownedIds.length));

  function closeDetail(): void {
    selectedId = null;
  }
</script>

<div class="time-sheet" class:embedded data-testid={testid}>
  {#if !embedded}
  <button type="button" class="calx" data-testid="item-box-close" aria-label={closeLabel} onclick={onClose}>✕</button>
  {/if}
  <div class="calc">
    <div class="calh"><span>{title}</span></div>
    {#if selected}
      <ItemDetail
        title={selected.count === null ? selected.title : `${selected.title} ×${selected.count}`}
        description={selected.description}
        imageUrl={selected.imageUrl}
        {closeLabel}
        onClose={closeDetail}
      />
    {:else if ownedIds.length === 0}
      <p class="empty">{emptyText}</p>
    {:else}
      <div class="grid" data-testid="item-box-grid">
        {#each views as item (item.id)}
          {#if item.count === null}
            <ItemIcon
              title={item.title}
              iconUrl={item.iconUrl}
              fresh={item.fresh}
              slug={item.id}
              onclick={() => { selectedId = item.id; }}
            />
          {:else}
            <div class="stack" data-testid="item-stack" data-item={item.id}>
              <ItemIcon
                title={item.title}
                iconUrl={item.iconUrl}
                fresh={item.fresh}
                slug={item.id}
                onclick={() => { selectedId = item.id; }}
              />
              <span class="count" data-testid="item-count" aria-label={countLabel ? countLabel(item.count) : String(item.count)}>×{item.count}</span>
            </div>
          {/if}
        {/each}
        {#each Array.from({ length: empties }, (_, index) => index) as index (index)}
          <div class="empty-slot" data-testid="item-slot-empty" aria-hidden="true"></div>
        {/each}
      </div>
    {/if}
  </div>
</div>

<style>
  .time-sheet.embedded {
    position: relative;
    inset: auto;
    z-index: auto;
    background: transparent;
    padding: 0;
    overflow: visible;
  }
  .time-sheet {
    position: absolute;
    inset: 0;
    z-index: 6;
    background: var(--scrim);
    padding: 72px 14px 96px;
    overflow: auto;
    overscroll-behavior-y: contain;
  }
  .calc {
    background: repeating-linear-gradient(0deg, var(--surface) 0 6px, var(--surface-2) 6px 7px);
    color: var(--text);
    border: 8px solid var(--border);
    border-radius: 14px;
    padding: 12px;
  }
  .calh {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: linear-gradient(90deg, var(--border), var(--border));
    color: var(--text);
    border-radius: 10px;
    padding: 10px 12px;
    font-weight: 800;
    font-size: 1.15rem;
    margin-bottom: 12px;
  }
  .calx {
    position: absolute;
    right: 22px;
    top: 78px;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    border: 0;
    background: var(--surface-2);
    color: var(--text);
    font-size: 18px;
  }
  .empty {
    margin: 16px 8px;
    font-size: var(--fs);
    line-height: 1.45;
    text-align: center;
  }
  /* 1.2.1: about half the previous 3-across slot (~126px on a 473px phone → 5–6 across). */
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(56px, 1fr));
    gap: 6px;
    padding: 4px 2px 8px;
  }
  .stack {
    position: relative;
    min-width: 0;
  }
  .stack > :global(*:first-child) {
    width: 100%;
  }
  .grid :global(.item-icon) {
    min-width: 0;
    padding: 4px 3px 3px;
    border-radius: 8px;
    border-width: 2px;
    gap: 2px;
  }
  .grid :global(.item-icon .name) {
    min-height: 2.2em;
    font-size: calc(var(--fs-sm, 0.85rem) * 0.85);
    line-height: 1.2;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .grid :global(.item-icon .fallback) {
    font-size: 0.95rem;
  }
  .count {
    position: absolute;
    top: 0;
    right: 0;
    min-width: 18px;
    padding: 0 4px;
    border-radius: var(--radius-pill, 999px);
    background: var(--coin, var(--accent));
    color: var(--coin-ink, var(--accent-ink));
    border: 2px solid var(--border);
    font-weight: 800;
    font-size: calc(var(--fs-sm, 15px) * 0.75);
    line-height: 1.35;
    text-align: center;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
  .empty-slot {
    width: 100%;
    min-width: 0;
    display: flex;
    flex-direction: column;
    padding: 4px 3px 3px;
    box-sizing: border-box;
  }
  .empty-slot::before {
    content: '';
    width: 100%;
    aspect-ratio: 1;
    min-height: 0;
    border-radius: 8px;
    border: 2px dashed color-mix(in srgb, var(--line, var(--border)) 55%, transparent);
    background: color-mix(in srgb, var(--paper, var(--surface)) 40%, transparent);
    box-sizing: border-box;
  }
  .empty-slot::after {
    content: '';
    min-height: 2.2em;
    margin-top: 2px;
  }
</style>
