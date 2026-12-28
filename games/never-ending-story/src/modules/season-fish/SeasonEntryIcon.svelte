<script lang="ts">
  /**
   * Season entry icon for the home page (ห้องของฉัน, season-fish 0.1.5, story nes-season-home-icon).
   * Replaces the full-width SeasonEntryCard there, which covered the keepsake-shelf hotspot on 360x640.
   * Same HUD circle as the room bag, the season fish art inside, and a small species-progress badge (0/8).
   * Tapping opens the same Season Fish Album. The Meawdoku Lobby keeps its own season card.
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

<button type="button" class="hud-icon ssn-icon" data-testid="season-entry-icon" data-season={season.id}
  aria-label={t('seasonFish.entryLabel', { season: season.title[lang], n: album.progress.unlocked, total: album.progress.totalSpecies })}
  aria-haspopup="dialog" onclick={() => (open = true)}>
  <FishIcon species={showcase} locked={album.progress.totalFish === 0} size={44} />
  <span class="ssn-icon-badge" data-testid="season-entry-icon-progress" aria-hidden="true">{album.progress.unlocked}/{album.progress.totalSpecies}</span>
</button>
{#if open}<SeasonFishAlbum onClose={() => (open = false)} />{/if}

<style>
  /* Uses the .hud-icon class, so size, border width, border colour, radius and fill come from the same HUD rules
     and theme overrides as the room bag button (rounded square with the thick frame in every theme). */
  .ssn-icon { position: relative; cursor: pointer; }
  .ssn-icon :global(.ssn-fish) { width: 34px; height: 34px; display: block; }
  .ssn-icon:active { transform: translateY(1px); }
  .ssn-icon:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
  /* Progress badge at the lower right, like the HUD lock badge; numbers only, so it stays compact. */
  .ssn-icon-badge {
    position: absolute;
    right: -8px;
    bottom: -6px;
    min-width: 26px;
    height: 20px;
    padding: 0 5px;
    box-sizing: border-box;
    border-radius: 10px;
    border: 2px solid var(--line, var(--cyan));
    background: var(--hud);
    color: var(--ink);
    font-size: 12px;
    font-weight: 800;
    line-height: 16px;
    text-align: center;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
</style>
