/**
 * Discovers seasonal-reset items: every module may declare them in its own `seasonItems.ts` (glob), which calls
 * registerSeasonalResetItem. Adding a seasonal item needs no change in the season module.
 */
import { listSeasonalResetItems, type SeasonalResetItem } from './resetItems.ts';

let loaded = false;
export function discoverSeasonalResetItems(): SeasonalResetItem[] {
  if (!loaded) {
    loaded = true;
    // import.meta.glob exists only in the Vite client bundle; in the Worker each seasonal module's server.ts imports its
    // own seasonItems.ts instead (season-fish/server.ts does), so the registry is filled either way.
    const glob = (import.meta as unknown as { glob?: (p: string, o: object) => unknown }).glob;
    if (typeof glob === 'function') glob('../*/seasonItems.ts', { eager: true });
  }
  return listSeasonalResetItems();
}
