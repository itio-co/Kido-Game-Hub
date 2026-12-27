/** Registers the season fish collection as a seasonal-reset item of the core season module (season-fish 0.1.0). */
import { registerSeasonalResetItem } from '../season/resetItems.ts';

export const SEASON_FISH_ITEM_ID = 'season-fish';

registerSeasonalResetItem({
  id: SEASON_FISH_ITEM_ID,
  owner: 'season-fish',
  label: { th: 'ปลาสะสมประจำซีซัน', en: 'Season fish collection' },
  storage: { d1Tables: ['season_fish_collection', 'season_fish_ledger'], localKey: 'nes.season.fish.v1' },
});
