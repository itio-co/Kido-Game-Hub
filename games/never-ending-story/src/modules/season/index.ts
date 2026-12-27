/** Public entry of the core season module (season 0.1.0): season lifecycle, calendar and the seasonal-reset registry. */
export {
  SEASONS, bangkokDay, bangkokMidnightMs, currentSeason, nextSeason, seasonById, seasonEndMs, seasonPublic, seasonResetMs,
  seasonStartMs, type LocaleText, type SeasonDef, type SeasonPhase,
} from './calendar.ts';
export {
  clearSeasonalResetItems, isSeasonScopeStale, listSeasonalResetItems, registerSeasonalResetItem, resetBoundary,
  seasonScopeKey, type SeasonalResetItem,
} from './resetItems.ts';
export { discoverSeasonalResetItems } from './discover.ts';
