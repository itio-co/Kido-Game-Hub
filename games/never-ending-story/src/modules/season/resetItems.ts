/**
 * Seasonal-reset item registry (season 0.1.0): the contract for items / collections whose state is scoped to a
 * seasonId and starts fresh when a new season begins (e.g. the season fish collection in `season-fish`).
 * A module registers its item in its own `seasonItems.ts`; the season module discovers those files by glob, so a new
 * seasonal item needs no edit here. The season module never reads or writes the item's data.
 */
import { currentSeason, seasonById, seasonResetMs, type LocaleText, type SeasonDef } from './calendar.ts';

export type SeasonalResetItem = {
  /** Unique item id, e.g. 'season-fish'. */
  id: string;
  /** Module that owns the item's data, e.g. 'season-fish'. */
  owner: string;
  label: LocaleText;
  /** Where the scoped state lives (documentation for operators). */
  storage?: { d1Tables?: string[]; localKey?: string };
};

const registry = new Map<string, SeasonalResetItem>();

export function registerSeasonalResetItem(item: SeasonalResetItem): void {
  if (!item || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(item.id) || !item.owner) return;
  registry.set(item.id, { ...item });
}

export function listSeasonalResetItems(): SeasonalResetItem[] {
  return [...registry.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
}

export function clearSeasonalResetItems(): void {
  registry.clear();
}

/** Storage scope key of an item in a season: `<itemId>:<seasonId>`. A new season means a new key, so state starts fresh. */
export function seasonScopeKey(itemId: string, seasonId: string = currentSeason().id): string {
  return `${itemId}:${seasonId}`;
}

/** True when state stored under `storedSeasonId` belongs to a season that is no longer current (it has reset). */
export function isSeasonScopeStale(storedSeasonId: string, nowMs: number = Date.now()): boolean {
  return storedSeasonId !== currentSeason(nowMs).id;
}

/** When the current season's scoped items reset (ms), and which season follows. */
export function resetBoundary(nowMs: number = Date.now()): { seasonId: string; resetsAt: number } {
  const def = seasonById(currentSeason(nowMs).id) as SeasonDef;
  return { seasonId: def.id, resetsAt: seasonResetMs(def) };
}
