<script lang="ts">
  /**
   * Season Fish Album sheet (season-fish 0.1.0): active season, species progress X/N, total fish, milestones and a grid of
   * collected (coloured) and locked (silhouette + ???) species. Reads the device cache and refreshes from the server.
   * The close button is the rightmost control in the header.
   */
  import { onMount } from 'svelte';
  import { getLocale, t } from '../../lib/i18n';
  import { portalToPhone } from './portal.ts';
  import { RARITY_LABEL, currentFishSeason } from './catalog.ts';
  import { onSeasonChange, refreshSeason, seasonAlbum } from './client.ts';
  import FishIcon from './FishIcon.svelte';
  import { GridList, openBagDetail, type GridListItem } from '../item-box';

  /**
   * 0.1.6: embedded in the Item Box Season tab, the species render through the shared grid list control
   * (item-box GridList): same slot size, columns and dashed placeholders as the other bag tabs.
   * Collected = colour art + name + ×N; locked = silhouette + ???. Tapping a fish opens the item detail
   * view inside the box (name, rarity, count or ยังไม่พบ). The standalone album sheet keeps its cards.
   */

  let { onClose = () => {}, embedded = false }: { onClose?: () => void; /** 0.1.5: render inline (Item Box Season tab) without the sheet layer, backdrop, dialog role or close button. */ embedded?: boolean } = $props();
  const season = currentFishSeason();
  let tick = $state(0);
  const album = $derived.by(() => { void tick; return seasonAlbum(season); });
  const lang = $derived(getLocale() === 'en' ? 'en' : 'th');
  const pct = $derived(Math.round((album.progress.unlocked / Math.max(1, album.progress.totalSpecies)) * 100));

  onMount(() => {
    const off = onSeasonChange(() => { tick++; });
    void refreshSeason().then(() => { tick++; });
    return off;
  });
  function onKey(e: KeyboardEvent): void { if (!embedded && e.key === 'Escape') { e.stopPropagation(); onClose(); } }
  /** The sheet is portalled to `.phone`; the embedded tab panel must stay where it is rendered. */
  function portalUnlessEmbedded(node: HTMLElement) { return embedded ? {} : portalToPhone(node); }
  const fishCells = $derived(season.species.map((sp): GridListItem => {
    const n = album.counts[sp.id] ?? 0;
    return {
      id: sp.id,
      label: n > 0 ? sp.name[lang] : '???',
      count: n > 0 ? n : null,
      locked: n === 0,
      testid: 'season-fish-slot-' + sp.id,
      ariaLabel: n > 0 ? `${sp.name[lang]} ${t('seasonFish.caught', { n })}` : t('seasonFish.locked'),
    };
  }));
  let detailFish = $state<string | null>(null);
  function selectFish(id: string): void {
    const sp = season.species.find((x) => x.id === id);
    if (!sp) return;
    const n = album.counts[sp.id] ?? 0;
    detailFish = sp.id;
    openBagDetail({
      title: sp.name[lang],
      description: n > 0 ? t('seasonFish.caught', { n }) : t('seasonFish.locked'),
      lines: [RARITY_LABEL[sp.rarity][lang]],
      art: fishDetailArt,
      testid: 'season-fish-' + sp.id,
    });
  }
  const detailSpecies = $derived(season.species.find((x) => x.id === detailFish) ?? null);

  const day = (d: string) => { const [y, m, dd] = d.split('-'); return `${Number(dd)}/${Number(m)}/${y}`; };
</script>

<svelte:window onkeydown={onKey} />

<div class="ssn-album-layer" class:embedded use:portalUnlessEmbedded>
  {#if !embedded}<div class="ssn-album-bg" role="presentation" onclick={onClose}></div>{/if}
  <div class="ssn-album" class:embedded role={embedded ? 'region' : 'dialog'} aria-modal={embedded ? undefined : 'true'} aria-labelledby="ssn-album-title" data-testid="season-album" data-season={season.id}
    data-unlocked={album.progress.unlocked} data-total-species={album.progress.totalSpecies} data-total-fish={album.progress.totalFish} style="--ssn-accent: {season.accent}">
    <header class="ssn-album-head">
      <div class="ssn-album-titles">
        <h2 id="ssn-album-title" class="ssn-album-title" data-testid="season-album-title">🐟 {t('seasonFish.albumTitle')}</h2>
        <p class="ssn-album-season" data-testid="season-album-season">{season.title[lang]}</p>
        <p class="ssn-album-dates">{t('seasonFish.period', { from: day(season.startsOn), to: day(season.endsOn) })}</p>
      </div>
      {#if !embedded}<button type="button" class="ssn-album-close" data-testid="season-album-close" aria-label={t('seasonFish.close')} onclick={onClose}>✕</button>{/if}
    </header>

    <div class="ssn-album-progress">
      <div class="ssn-album-stats">
        <b data-testid="season-album-species">{t('seasonFish.speciesProgress', { n: album.progress.unlocked, total: album.progress.totalSpecies })}</b>
        <span data-testid="season-album-fish">{t('seasonFish.totalFish', { n: album.progress.totalFish })}</span>
      </div>
      <div class="ssn-album-bar" role="progressbar" aria-valuemin="0" aria-valuemax={album.progress.totalSpecies} aria-valuenow={album.progress.unlocked} aria-label={t('seasonFish.speciesProgress', { n: album.progress.unlocked, total: album.progress.totalSpecies })}>
        <span style="width: {pct}%"></span>
      </div>
      <ul class="ssn-album-milestones" data-testid="season-album-milestones">
        {#each album.progress.milestones as m (m.species)}
          <li class:reached={m.reached} data-reached={m.reached ? 'yes' : 'no'}><span aria-hidden="true">{m.reached ? '🏅' : '○'}</span> {m.species} · {m.label[lang]}</li>
        {/each}
      </ul>
    </div>

    {#if embedded}
      <div class="ssn-album-slots" data-testid="season-album-grid">
        <GridList items={fishCells} onSelect={selectFish} testid="season-fish-grid">
          {#snippet art(cell)}
            {@const sp = season.species.find((x) => x.id === cell.id)}
            {#if sp}<FishIcon species={sp} locked={cell.locked} size={74} />{/if}
          {/snippet}
        </GridList>
      </div>
    {:else}
    <ul class="ssn-album-grid" data-testid="season-album-grid">
      {#each season.species as sp (sp.id)}
        {@const n = album.counts[sp.id] ?? 0}
        <li class="ssn-album-card" class:locked={n === 0} data-testid="season-fish" data-species={sp.id} data-count={n} data-locked={n === 0 ? 'yes' : 'no'} data-rarity={sp.rarity}>
          <div class="ssn-album-art"><FishIcon species={sp} locked={n === 0} size={74} />{#if n === 0}<span class="ssn-album-q" aria-hidden="true">?</span>{/if}</div>
          <b class="ssn-album-name">{n > 0 ? sp.name[lang] : '???'}</b>
          <span class="ssn-album-rarity" data-rarity={sp.rarity}>{RARITY_LABEL[sp.rarity][lang]}</span>
          <span class="ssn-album-count">{n > 0 ? t('seasonFish.caught', { n }) : t('seasonFish.locked')}</span>
        </li>
      {/each}
    </ul>
    {/if}
    <p class="ssn-album-note">{t('seasonFish.howTo')}</p>
  </div>
</div>

{#snippet fishDetailArt()}
  {#if detailSpecies}<FishIcon species={detailSpecies} locked={(album.counts[detailSpecies.id] ?? 0) === 0} size={160} />{/if}
{/snippet}

<style>
  .ssn-album-slots { margin-top: 8px; }
  /* Fish art fills the square slot art area; the slot chrome is the shared grid's. */
  .ssn-album-slots :global(.gl-art svg) { width: 100%; height: 100%; }
  .ssn-album-slots :global(.gl-slot.locked) { background: var(--ssn-locked-bg); border-color: var(--ssn-locked-border); }
  /* Embedded in the Item Box Season tab: plain block inside the box, no sheet chrome. */
  .ssn-album-layer.embedded { position: static; inset: auto; z-index: auto; display: block; }
  .ssn-album.embedded { width: 100%; max-width: none; max-height: none; overflow: visible; border-radius: 0; border-top: 0; padding: 4px 2px 12px; box-shadow: none; background: transparent; }
  .ssn-album-layer { position: absolute; inset: 0; z-index: 1200; display: flex; align-items: flex-end; justify-content: center; }
  .ssn-album-bg { position: absolute; inset: 0; background: var(--ssn-shade); }
  .ssn-album {
    position: relative; width: 100%; max-width: 520px; max-height: 92%; overflow: auto; box-sizing: border-box;
    background: var(--surface); color: var(--text); border-radius: 24px 24px 0 0;
    padding: 14px 14px 20px; box-shadow: 0 -8px 28px var(--ssn-shadow);
    border-top: 4px solid var(--ssn-accent);
  }
  .ssn-album-head { display: flex; align-items: flex-start; gap: 10px; }
  .ssn-album-titles { flex: 1; min-width: 0; }
  .ssn-album-title { margin: 0; font-size: 20px; font-weight: 900; }
  .ssn-album-season { margin: 2px 0 0; font-weight: 800; color: var(--ssn-accent); }
  .ssn-album-dates { margin: 0; font-size: 12px; color: var(--text-muted); }
  .ssn-album-close {
    flex: none; width: 40px; height: 40px; border-radius: 50%; border: 2px solid var(--border);
    background: var(--chip); color: inherit; font-size: 18px; font-weight: 900; cursor: pointer;
  }
  .ssn-album-progress { margin-top: 10px; padding: 10px 12px; border-radius: 16px; background: color-mix(in srgb, var(--ssn-accent) 12%, var(--surface)); }
  .ssn-album-stats { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: 14px; }
  .ssn-album-stats b { font-size: 17px; }
  .ssn-album-bar { margin-top: 6px; height: 10px; border-radius: 6px; background: color-mix(in srgb, var(--ssn-accent) 20%, var(--ssn-white)); overflow: hidden; }
  .ssn-album-bar span { display: block; height: 100%; background: var(--ssn-accent); border-radius: 6px; }
  .ssn-album-milestones { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
  .ssn-album-milestones li { font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 10px; background: var(--chip); color: var(--text-muted); border: 1px solid var(--border); }
  .ssn-album-milestones li.reached { color: var(--ssn-medal-ink); background: var(--ssn-medal-bg); border-color: var(--ssn-medal-border); }
  .ssn-album-grid { list-style: none; margin: 12px 0 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .ssn-album-card {
    display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 10px 6px; border-radius: 16px; text-align: center;
    background: linear-gradient(180deg, var(--ssn-water-1), var(--ssn-water-2)); border: 2px solid color-mix(in srgb, var(--ssn-accent) 35%, var(--ssn-white));
  }
  .ssn-album-card.locked { background: var(--ssn-locked-bg); border-color: var(--ssn-locked-border); }
  .ssn-album-art { position: relative; height: 76px; display: flex; align-items: center; justify-content: center; }
  .ssn-album-q { position: absolute; font-size: 22px; font-weight: 900; color: var(--ssn-white); text-shadow: 0 1px 2px var(--ssn-shadow-soft); }
  /* Cards are always light water / locked grey, so their text uses the fixed dark season ink instead of the theme text colour (pale in dark themes). */
  .ssn-album-name { font-size: 14px; color: var(--ssn-ink); }
  .ssn-album-card .ssn-album-count { color: color-mix(in srgb, var(--ssn-ink) 70%, var(--ssn-locked-bg)); }
  .ssn-album-rarity { font-size: 11px; font-weight: 800; padding: 1px 7px; border-radius: 8px; background: var(--ssn-rarity-common-bg); color: var(--ssn-rarity-common-ink); }
  .ssn-album-rarity[data-rarity='uncommon'] { background: var(--ssn-rarity-uncommon-bg); color: var(--ssn-rarity-uncommon-ink); }
  .ssn-album-rarity[data-rarity='rare'] { background: var(--ssn-rarity-rare-bg); color: var(--ssn-rarity-rare-ink); }
  .ssn-album-rarity[data-rarity='legendary'] { background: var(--ssn-rarity-legendary-bg); color: var(--ssn-rarity-legendary-ink); }
  .ssn-album-count { font-size: 12px; color: var(--text-muted); font-weight: 700; }
  .ssn-album-note { margin: 12px 0 0; font-size: 12px; text-align: center; color: var(--text-muted); }
</style>
