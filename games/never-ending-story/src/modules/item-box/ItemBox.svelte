<script lang="ts">
  import { onMount } from 'svelte';
  import { setBagDetailOpen, setBagPopHandler } from './bagHistory';
  import { ItemDetail, ItemIcon, allCollections, allItems, collectionTitle, itemCopy, itemForBagId, itemIconFile, itemImageFile, kindBySlug } from '../item';
  import { ListView, groupBy } from '../list-view';
  import { getLocale, t } from '../../lib/i18n';
  import { imageUrl } from '../../lib/imageUrl';
  import type { Snippet } from 'svelte';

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
    albumKind = null,
    helperTab = null,
    seasonTab = null,
  }: {
    title: string;
    ownedIds: readonly string[];
    freshId?: string | null;
    emptyText: string;
    closeLabel: string;
    /** Minimum cell count. The grid also always fills at least 3 rows of the current column count. */
    slots?: number;
    testid?: string;
    onClose?: () => void;
    embedded?: boolean;
    /** 1.2.0: stack sizes by id (e.g. coins from the server wallet). An id with a count shows one slot with ×N. */
    counts?: Readonly<Record<string, number>>;
    /** Accessible name of a count badge, e.g. (n) => `${n} coins`. */
    countLabel?: (n: number) => string;
    /** 1.3.0: items of this kind (e.g. 'sticker') leave the grid and go into one album slot, grouped by collection. Null = old grid. */
    albumKind?: string | null;
    /** 1.4.0: adds two category tabs, ของเรื่องราว (the usual grid) and ตัวช่วย (this snippet, e.g. item-bag HelperBagTab). Null = old bag without tabs. */
    helperTab?: Snippet | null;
    /** 1.5.0: adds a third tab "Season" (season-fish collection, story nes-season-home-icon) rendered from this snippet. */
    seasonTab?: Snippet | null;
  } = $props();

  let selectedId = $state<string | null>(null);
  let albumOpen = $state(false);
  /** 1.4.0: selected category tab. */
  let tab = $state<'story' | 'helpers' | 'season'>('story');
  /** Measured auto-fill column count; 3-row floor uses this (6×3 on a 473px phone, 5×3 on 390px). */
  let columns = $state(6);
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

  /** Tabs show when the bag has a helpers tab (as before) — a season tab alone does not add a tab bar. */
  const tabsOn = $derived(helperTab !== null);
  const OTHER = 'other';
  const views = $derived(ownedIds.map((id) => {
    const item = itemForBagId(id);
    const copy = item ? itemCopy(item, getLocale()) : { title: id, description: '' };
    const icon = item ? itemIconFile(item) : undefined;
    const file = item ? itemImageFile(item) : undefined;
    return {
      id,
      kind: item?.kind ?? '',
      collection: item?.collection ?? OTHER,
      title: copy.title,
      description: copy.description,
      iconUrl: icon ? imageUrl(icon) : '',
      imageUrl: file ? imageUrl(file) : '',
      fresh: freshId === id,
      count: Object.prototype.hasOwnProperty.call(counts, id) ? Math.max(0, Math.floor(counts[id] ?? 0)) : null,
    };
  }));

  const selected = $derived(views.find((item) => item.id === selectedId) ?? null);
  const inAlbum = (v: { kind: string }) => albumKind !== null && v.kind === albumKind;
  const gridViews = $derived(views.filter((v) => !inAlbum(v)));
  const albumViews = $derived(views.filter(inAlbum));
  const albumIcon = $derived.by(() => {
    const file = albumKind ? kindBySlug(albumKind)?.icon : undefined;
    return file ? imageUrl(file) : '';
  });
  /** Album pages: one group per collection (registration order, "other" last), with owned/total of that kind. */
  const albumGroups = $derived.by(() => {
    const locale = getLocale();
    const all = allItems().filter((row) => row.kind === albumKind);
    const order = [...allCollections().map((c) => c.slug), OTHER];
    return groupBy(albumViews, (v) => v.collection, (key) => (key === OTHER ? t('storage.album.other') : collectionTitle(key, locale)), order).map((g) => ({
      ...g,
      total: Math.max(g.items.length, all.filter((row) => (row.collection ?? OTHER) === g.id).length),
    }));
  });
  /** Cells taken in the bag grid: plain items plus one album slot. */
  const filledCells = $derived(gridViews.length + (albumViews.length ? 1 : 0));
  // At least 3 full rows of slots, then whole extra rows if the bag holds more. `slots` is a floor on the cell count.
  const empties = $derived.by(() => {
    const cols = Math.max(1, columns);
    const floor = Math.max(slots, cols * 3);
    const filled = Math.ceil(filledCells / cols) * cols;
    return Math.max(0, Math.max(floor, filled) - filledCells);
  });

  /** History entries this box pushed (album, then detail): Android back closes one level at a time. */
  let pushed = 0;

  function push(state: Record<string, unknown>): void {
    try {
      history.pushState(state, '', location.href);
      pushed += 1;
      setBagDetailOpen(true);
    } catch { /* no history */ }
  }

  /** Close the top level: detail first, then the album. */
  function popLevel(): void {
    if (selectedId) selectedId = null;
    else albumOpen = false;
  }

  function openDetail(id: string): void {
    if (selectedId === id) return;
    const wasOpen = selectedId !== null;
    selectedId = id;
    if (!wasOpen) push({ nesBagDetail: id });
  }

  function openAlbum(): void {
    if (albumOpen) return;
    albumOpen = true;
    push({ nesBagAlbum: true });
  }

  function back(): void {
    // history.back() fires popstate; the capture handler pops one level and swallows the event
    // so the case leave-guard does not open.
    if (pushed) {
      history.back();
      return;
    }
    popLevel();
  }

  onMount(() => {
    const onPop = (event: PopStateEvent) => {
      if (!pushed) return;
      pushed -= 1;
      popLevel();
      // back-stack: the bag still owns the next pop while album or detail entries remain.
      setBagDetailOpen(pushed > 0);
      event.stopImmediatePropagation();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || (!selectedId && !albumOpen)) return;
      event.preventDefault();
      back();
    };
    setBagPopHandler(onPop);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (pushed) {
        try { history.go(-pushed); } catch { /* closing the bag; onPop still attached */ }
      }
      setBagPopHandler(null);
      setBagDetailOpen(false);
    };
  });

</script>

<div class="time-sheet" class:embedded data-testid={testid}>
  {#if !embedded}
  <button type="button" class="calx" data-testid="item-box-close" aria-label={closeLabel} onclick={onClose}>✕</button>
  {/if}
  <div class="calc">
    <div class="calh"><span>{title}</span></div>
    {#if tabsOn && !selected && !albumOpen}
      <div class="ib-tabs" role="tablist" aria-label={t('itemBag.tabs')} data-testid="item-box-tabs">
        <button type="button" role="tab" class="ib-tab" class:on={tab === 'story'} aria-selected={tab === 'story'} data-testid="item-box-tab-story" onclick={() => (tab = 'story')}>{t('itemBag.tab.story')}</button>
        {#if helperTab}<button type="button" role="tab" class="ib-tab" class:on={tab === 'helpers'} aria-selected={tab === 'helpers'} data-testid="item-box-tab-helpers" onclick={() => (tab = 'helpers')}>{t('itemBag.tab.helpers')}</button>{/if}
        {#if seasonTab}<button type="button" role="tab" class="ib-tab" class:on={tab === 'season'} aria-selected={tab === 'season'} data-testid="item-box-tab-season" onclick={() => (tab = 'season')}>Season</button>{/if}
      </div>
    {/if}
    {#if selected}
      <ItemDetail
        title={selected.count === null ? selected.title : `${selected.title} ×${selected.count}`}
        description={selected.description}
        imageUrl={selected.imageUrl}
        {closeLabel}
        onClose={back}
      />
    {:else if albumOpen}
      <div class="album" data-testid="sticker-album-page">
        <div class="album-head">
          <button type="button" class="album-back" data-testid="sticker-album-back" aria-label={t('storage.album.back')} onclick={back}>‹</button>
          <span>{t('storage.album.title')}</span>
        </div>
        <ListView id="sticker-album" groups={albumGroups} key={(v) => v.id} testid="sticker-album">
          {#snippet item(v, mode)}
            {#if mode === 'list'}
              <button type="button" class="album-row" data-testid={'album-row-' + v.id} onclick={() => openDetail(v.id)}>
                {#if v.imageUrl}<img src={v.imageUrl} alt="" />{/if}
                <span class="album-row-text"><strong>{v.title}</strong><small>{v.description}</small></span>
              </button>
            {:else}
              <ItemIcon title={v.title} iconUrl={v.imageUrl || v.iconUrl} fresh={v.fresh} slug={v.id} onclick={() => openDetail(v.id)} />
            {/if}
          {/snippet}
        </ListView>
      </div>
    {:else if seasonTab && helperTab && tab === 'season'}
      <div role="tabpanel" data-testid="item-box-season-panel">{@render seasonTab()}</div>
    {:else if helperTab && tab === 'helpers'}
      <div role="tabpanel" data-testid="item-box-helpers-panel">{@render helperTab()}</div>
    {:else}
      {#if ownedIds.length === 0}
        <p class="empty">{emptyText}</p>
      {/if}
      <div class="grid" data-testid="item-box-grid" bind:this={gridEl}>
        {#if albumViews.length}
          <div class="stack">
            <ItemIcon title={t('storage.album.slot')} iconUrl={albumIcon} slug="sticker-album" onclick={openAlbum} />
            <span class="count" data-testid="sticker-album-count">×{albumViews.length}</span>
          </div>
        {/if}
        {#each gridViews as item (item.id)}
          {#if item.count === null}
            <ItemIcon
              title={item.title}
              iconUrl={item.iconUrl}
              fresh={item.fresh}
              slug={item.id}
              onclick={() => openDetail(item.id)}
            />
          {:else}
            <div
              class="stack"
              data-testid="item-stack"
              data-item={item.id}
              onclick={() => openDetail(item.id)}
            >
              <ItemIcon
                title={item.title}
                iconUrl={item.iconUrl}
                fresh={item.fresh}
                slug={item.id}
                onclick={() => openDetail(item.id)}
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
    padding: var(--app-status-h, 72px) 14px 96px;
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
    top: calc(var(--app-status-h, 72px) + 6px);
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
  .calc :global(.item-detail) {
    gap: 16px;
    padding: 16px 8px 12px;
  }
  .calc :global(.item-detail img) {
    width: min(100%, 280px);
  }
  .calc :global(.item-detail h2) {
    font-size: calc(var(--fs) + 6px);
  }
  .calc :global(.item-detail p) {
    font-size: var(--fs);
    line-height: 1.5;
  }
  .calc :global(.item-detail .close) {
    width: 44px;
    height: 44px;
  }
  /* 1.2.0: about half the previous 3-across slot (~126px on a 473px phone → 5–6 across). */
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(56px, 1fr));
    gap: 6px;
    padding: 4px 2px 8px;
  }
  .stack {
    position: relative;
    min-width: 0;
    cursor: pointer;
  }
  .stack > :global(*:first-child) {
    width: 100%;
  }
  .grid :global(.item-icon),
  .album :global(.item-icon) {
    min-width: 0;
    padding: 4px 3px 3px;
    border-radius: 8px;
    border-width: 2px;
    gap: 2px;
  }
  .grid :global(.item-icon .name),
  .album :global(.item-icon .name) {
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
  .album-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 2px 8px;
    font-weight: 800;
    font-size: calc(var(--fs, 1rem) + 2px);
  }
  .album-back {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    border: 0;
    background: var(--surface-2);
    color: var(--text);
    font-size: 26px;
    line-height: 1;
  }
  .album-row {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 56px;
    padding: 6px 10px;
    border-radius: 10px;
    border: 2px solid var(--border);
    background: var(--surface);
    color: var(--text);
    text-align: left;
  }
  .album-row img {
    width: 44px;
    height: 44px;
    object-fit: contain;
    flex: none;
  }
  .album-row-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .album-row-text strong,
  .album-row-text small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .album-row-text small {
    color: var(--text-muted, var(--text));
    font-size: var(--fs-sm, 0.85rem);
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
  /* 1.4.0: category tabs (ของเรื่องราว / ตัวช่วย). */
  .ib-tabs {
    display: flex;
    gap: 6px;
    margin: 0 2px 10px;
  }
  .ib-tab {
    /* 1.5.0: size each tab from its label (equal thirds made ของเรื่องราว spill out of its pill on narrow phones). */
    flex: 1 1 auto;
    min-width: max-content;
    min-height: 44px;
    padding: 4px 6px;
    box-sizing: border-box;
    line-height: 1.25;
    white-space: nowrap;
    border-radius: var(--radius-pill, 999px);
    border: 2px solid var(--border);
    background: var(--surface);
    color: var(--text);
    font-weight: 800;
    font-size: var(--fs, 1rem);
  }
  .ib-tab.on {
    background: var(--accent);
    color: var(--accent-ink, var(--text));
  }
</style>
