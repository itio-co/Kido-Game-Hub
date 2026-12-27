<script lang="ts">
  /**
   * Game-wide Season entry (season-fish 0.1.0) for the NES home page (ห้องของฉัน, season-fish 0.1.4; was on the practice hub มุมฝึกเล่น): season name, species progress and total
   * fish. Tapping opens the same Season Fish Album as the Meawdoku Lobby widget.
   */
  import { onMount } from 'svelte';
  import { getLocale, t } from '../../lib/i18n';
  import { currentFishSeason } from './catalog.ts';
  import { onSeasonChange, refreshSeason, seasonAlbum } from './client.ts';
  import SeasonFishAlbum from './SeasonFishAlbum.svelte';
  import FishIcon from './FishIcon.svelte';

  const season = currentFishSeason();
  let tick = $state(0);
  let open = $state(false);
  const album = $derived.by(() => { void tick; return seasonAlbum(season); });
  const lang = $derived(getLocale() === 'en' ? 'en' : 'th');
  const showcase = $derived(season.species.find((s) => (album.counts[s.id] ?? 0) > 0) ?? season.species[0]!);
  onMount(() => {
    const off = onSeasonChange(() => { tick++; });
    void refreshSeason().then(() => { tick++; });
    return off;
  });
</script>

<button type="button" class="ssn-entry" data-testid="season-entry" data-season={season.id} style="--ssn-accent: {season.accent}"
  aria-label={t('seasonFish.entryLabel', { season: season.title[lang], n: album.progress.unlocked, total: album.progress.totalSpecies })}
  aria-haspopup="dialog" onclick={() => (open = true)}>
  <span class="ssn-entry-art"><FishIcon species={showcase} locked={album.progress.totalFish === 0} size={46} /></span>
  <span class="ssn-entry-text">
    <b>🐟 {t('seasonFish.entryTitle')}</b>
    <small>{season.title[lang]}</small>
  </span>
  <span class="ssn-entry-progress">
    <b data-testid="season-entry-species">{t('seasonFish.speciesProgress', { n: album.progress.unlocked, total: album.progress.totalSpecies })}</b>
    <small data-testid="season-entry-fish">{t('seasonFish.totalFish', { n: album.progress.totalFish })}</small>
  </span>
</button>
{#if open}<SeasonFishAlbum onClose={() => (open = false)} />{/if}

<style>
  .ssn-entry {
    display: flex; align-items: center; gap: 10px; width: 100%; box-sizing: border-box; margin: 0 0 10px; padding: 8px 12px;
    border-radius: 16px; border: 2px solid color-mix(in srgb, var(--ssn-accent) 55%, var(--border));
    background: linear-gradient(90deg, color-mix(in srgb, var(--ssn-accent) 16%, var(--surface)), var(--surface));
    color: var(--text); font: inherit; text-align: left; cursor: pointer; min-height: 56px;
  }
  .ssn-entry:active { transform: translateY(1px); }
  .ssn-entry-art { flex: none; }
  .ssn-entry-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .ssn-entry-text b { font-size: 15px; font-weight: 900; }
  .ssn-entry-text small { font-size: 12px; color: var(--text-muted); font-weight: 500; }
  .ssn-entry-progress { flex: none; display: flex; flex-direction: column; align-items: flex-end; }
  .ssn-entry-progress b { font-size: 14px; color: var(--ssn-accent); }
  .ssn-entry-progress small { font-size: 11px; color: var(--text-muted); font-weight: 500; }
</style>
