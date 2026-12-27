/** Public entry of the season-fish module (season-fish 0.1.0): seasonal fish collection, a seasonal-reset item of `season`. */
import './seasonItems.ts';
export {
  SEASON_FISH_CATALOGS, RARITY_LABEL, currentFishSeason, fishCatalogFor, fishSeason, fishSeasonById, fishSeasonPublic, speciesOf,
  type FishRarity, type FishSeason, type FishShape, type FishSpecies, type SeasonFishCatalog, type SeasonMilestone,
} from './catalog.ts';
export {
  FISH_FIRST_CLEAR_BONUS, FISH_PER_WIN, RATE_LIMIT_PER_MINUTE, SEASON_FISH_GAMES, addDrops, albumProgress, dropsFor,
  fishRewardFor, hash32, levelKey, pickSpecies, validateAwardRequest,
  type AlbumCounts, type AlbumProgress, type AwardRequest, type FishReward,
} from './domain.ts';
export { awardSeasonFish, onSeasonChange, refreshSeason, seasonAlbum, syncPendingAwards, type SeasonFishAward } from './client.ts';
export { SEASON_CACHE_KEY } from './store.ts';
export { SEASON_FISH_ITEM_ID } from './seasonItems.ts';
export { default as SeasonFishAlbum } from './SeasonFishAlbum.svelte';
export { default as SeasonFishReward } from './SeasonFishReward.svelte';
export { default as SeasonEntryCard } from './SeasonEntryCard.svelte';
export { default as FishIcon } from './FishIcon.svelte';
