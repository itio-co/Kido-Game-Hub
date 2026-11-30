<script lang="ts">
  import { onMount } from 'svelte';
  import type { PlayerRoom } from '../lib/types';
  import { t, getLocale } from '../lib/i18n';
  import { localizedField } from '../lib/localized';
  import { imageUrl } from '../lib/imageUrl.ts';
  import { containBox } from '../lib/roomFit.ts';
  import { KEEPSAKE_SHELF_ID, PHOTO_OVERLAY, isGrandpaPhoto, photoOnShelf as onShelf, type GrandpaPhotoState } from '../lib/decor';
  import { calendarLayers, type CalendarState } from '../lib/calendarDecor';
  import { SHELF_BAY, SHELF_LABEL, SHELF_SPINE_MAX, SHELF_SPINE_WIDTH, shelfSpines, type BookEntry } from '../modules/bookmark';

  let {
    room,
    selectedId = null,
    hintId = null,
    decor = {},
    calendar = 'original',
    grandpaPhoto = 'shelf',
    bookCount = 0,
    readingCount = 0,
    shelfBooks = [],
    onTap = () => {},
    onMiss = () => {},
    showMarkers = true,
  }: {
    room: PlayerRoom;
    selectedId?: string | null;
    hintId?: string | null;
    decor?: Record<string, string | null>;
    calendar?: CalendarState;
    grandpaPhoto?: GrandpaPhotoState;
    bookCount?: number;
    readingCount?: number;
    shelfBooks?: readonly BookEntry[];
    onTap?: (id: string) => void;
    onMiss?: () => void;
    showMarkers?: boolean;
  } = $props();

  const backdropSrc = $derived(imageUrl(room.backdrop));
  const photoOverlaySrc = $derived(imageUrl(`decor/${PHOTO_OVERLAY}`));
  const photoOnShelf = $derived(onShelf(decor, grandpaPhoto));
  const spines = $derived(photoOnShelf ? [] : shelfSpines(shelfBooks));
  const shelfExtra = $derived(Math.max(0, bookCount - SHELF_SPINE_MAX));
  const bookmarkSelected = $derived(room.hotspots.some((h) => h.action === 'bookmark' && h.id === selectedId));
  const bookmarkLabel = $derived(localizedField(room.hotspots.find((h) => h.action === 'bookmark') ?? { title: '', titleEn: '' }, 'title', getLocale()));
  const calendarLayer = $derived(calendarLayers(calendar));
  const decorSrc = (file: string) => imageUrl(`decor/${file}`);

  let frameEl = $state<HTMLDivElement | null>(null);
  let frame = $state({ w: 390, h: 693 });
  const box = $derived(containBox(frame.w, frame.h));

  onMount(() => {
    const el = frameEl;
    if (!el) return;
    const read = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) frame = { w, h };
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  });

  function center(hotspot: (typeof room.hotspots)[number]) {
    const { left, top, width, height } = hotspot.screen;
    return { x: left + width / 2, y: top + height / 2 };
  }

  function slotLabel(hotspot: (typeof room.hotspots)[number], filled: boolean): string {
    if (!filled) return localizedField(hotspot, 'title', getLocale());
    const value = decor[hotspot.id];
    return isGrandpaPhoto(value) ? t('decor.photo') : (value ?? localizedField(hotspot, 'title', getLocale()));
  }
</script>

<div class="room" bind:this={frameEl}>
  <img class="room-bleed" src={backdropSrc} alt="" aria-hidden="true" draggable="false" />
  <div class="room-art" style="left:{box.left}%;top:{box.top}%;width:{box.width}%;height:{box.height}%">
    <img class="backdrop" src={backdropSrc} alt={localizedField(room, 'title', getLocale())} draggable="false" />
    {#if calendarLayer.patch}
      <img class="backdrop decor-overlay" data-layer="calendar-patch" src={decorSrc(calendarLayer.patch)} alt="" draggable="false" />
    {/if}
    {#if calendarLayer.design}
      <img class="backdrop decor-overlay" data-layer="calendar-design" src={decorSrc(calendarLayer.design)} alt="" draggable="false" />
    {/if}
    {#if photoOnShelf}
      <img class="backdrop decor-overlay" data-layer="grandpa-photo" src={photoOverlaySrc} alt="" draggable="false" />
    {/if}
    {#if spines.length}
      <div
        class="shelf-books"
        data-testid="bookmark-shelf-spines"
        style="left:{SHELF_BAY.left}%;top:{SHELF_BAY.top}%;width:{SHELF_BAY.width}%;height:{SHELF_BAY.height}%"
        aria-hidden="true"
      >
        {#each spines as spine (spine.id)}
          <span
            class={`spine spine-${spine.status}`}
            style="width:{SHELF_SPINE_WIDTH * 100}%;height:{spine.height * 100}%"
          ></span>
        {/each}
      </div>
    {/if}
    {#if shelfExtra > 0 && !photoOnShelf}
      <span
        class="shelf-more"
        data-testid="bookmark-shelf-badge"
        style="left:{SHELF_BAY.left + SHELF_BAY.width}%;top:{SHELF_BAY.top + SHELF_BAY.height}%"
      >+{shelfExtra}</span>
    {/if}
    {#if bookmarkSelected}
      <span
        class="shelf-label"
        data-testid="bookmark-shelf-pill"
        style="left:{SHELF_LABEL.left}%;top:{SHELF_LABEL.top}%"
      >{bookmarkLabel}</span>
    {/if}
    {#if showMarkers}
      <button type="button" class="miss" aria-label={t('room.floor')} onclick={() => onMiss()}></button>
    {/if}
    <div class="spots">
      {#if showMarkers}
        {#each room.hotspots as hotspot (hotspot.id)}
          {@const at = center(hotspot)}
          {@const filled = hotspot.kind === 'decor-slot' && !!decor[hotspot.id] && !(hotspot.id === KEEPSAKE_SHELF_ID && !photoOnShelf)}
          <button
            type="button"
            class="spot"
            class:decor={hotspot.kind === 'decor-slot' && !filled}
            class:hint={hintId === hotspot.id}
            class:below={at.y < 12}
            style="left:{at.x}%;top:{at.y}%"
            data-testid={hotspot.kind === 'hotspot' && hotspot.action === 'bookmark' ? 'hotspot-bookmark' : undefined}
            aria-label={hotspot.kind === 'hotspot' && hotspot.action === 'bookmark' && bookCount > 0
              ? (readingCount > 0
                  ? t('bookmark.shelfAriaReading', { total: bookCount, reading: readingCount })
                  : t('bookmark.shelfAria', { total: bookCount }))
              : localizedField(hotspot, 'title', getLocale())}
            aria-pressed={selectedId === hotspot.id}
            onclick={(event) => {
              event.stopPropagation();
              onTap(hotspot.id);
            }}
          >
            <span class="mark">{#if hotspot.kind === 'decor-slot' && !filled}<span>+</span>{/if}</span>
            {#if selectedId === hotspot.id && hotspot.action !== 'bookmark'}
              <span class="pill">{slotLabel(hotspot, filled)}</span>
            {/if}
          </button>
        {/each}
      {/if}
    </div>
  </div>
</div>
