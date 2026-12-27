/**
 * Device cache of the season fish album (season-fish 0.1.0), appStorage key `nes.season.fish.v1`.
 * The cache is what the UI reads, so the album works offline and in a static preview. Awards are applied locally
 * first and queued in `pending` until the server confirms them; a server snapshot then replaces the synced part.
 * Pure functions over plain data; storage access is injected so tests need no browser.
 */
import { addDrops, awardRandomUnit, drawSeasonFishBatch, dropsFor, fishRewardFor, levelKey, type AlbumCounts } from './domain.ts';
import type { FishSeason } from './catalog.ts';

export const SEASON_CACHE_KEY = 'nes.season.fish.v1';

export type PendingAward = {
  awardId: string; gameId: string; levelId: string; seasonId: string;
  /** Batch draw rights (leftover ปลาทู lives). Absent = legacy award. */
  draws?: number;
  /** Locally drawn species of a batch award, re-applied while the award is still pending. */
  drops?: string[];
};

export type SeasonCache = {
  v: 1;
  seasons: Record<string, {
    /** Counts confirmed by the server (or local-only when never synced). */
    counts: AlbumCounts;
    /** Level keys (game:level) already cleared in this season, for the first-clear bonus. */
    cleared: string[];
    /** Award ids already applied on this device (idempotency), newest last, capped. */
    applied: string[];
  }>;
  pending: PendingAward[];
};

export type KeyValue = { getItem(key: string): string | null; setItem(key: string, value: string): void };

const APPLIED_CAP = 300;

export const emptyCache = (): SeasonCache => ({ v: 1, seasons: {}, pending: [] });

const cleanCounts = (raw: unknown): AlbumCounts => {
  const out: AlbumCounts = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
    if (n > 0) out[k] = n;
  }
  return out;
};

const strings = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);

export function parseCache(raw: unknown): SeasonCache {
  const cache = emptyCache();
  let data: unknown = raw;
  if (typeof raw === 'string') { try { data = JSON.parse(raw); } catch { return cache; } }
  if (!data || typeof data !== 'object') return cache;
  const seasons = (data as Record<string, unknown>).seasons;
  if (seasons && typeof seasons === 'object') {
    for (const [id, s] of Object.entries(seasons as Record<string, unknown>)) {
      if (!s || typeof s !== 'object') continue;
      const o = s as Record<string, unknown>;
      cache.seasons[id] = { counts: cleanCounts(o.counts), cleared: strings(o.cleared), applied: strings(o.applied).slice(-APPLIED_CAP) };
    }
  }
  const pending = (data as Record<string, unknown>).pending;
  if (Array.isArray(pending)) {
    for (const p of pending) {
      if (!p || typeof p !== 'object') continue;
      const o = p as Record<string, unknown>;
      if (typeof o.awardId === 'string' && typeof o.gameId === 'string' && typeof o.levelId === 'string' && typeof o.seasonId === 'string') {
        const p: PendingAward = { awardId: o.awardId, gameId: o.gameId, levelId: o.levelId, seasonId: o.seasonId };
        if (typeof o.draws === 'number' && Number.isFinite(o.draws)) { p.draws = Math.max(0, Math.floor(o.draws)); p.drops = strings(o.drops); }
        cache.pending.push(p);
      }
    }
  }
  return cache;
}

export function readCache(storage: KeyValue | null): SeasonCache {
  try { return parseCache(storage?.getItem(SEASON_CACHE_KEY) ?? null); } catch { return emptyCache(); }
}

export function writeCache(storage: KeyValue | null, cache: SeasonCache): void {
  try { storage?.setItem(SEASON_CACHE_KEY, JSON.stringify(cache)); } catch { /* storage full or blocked: keep going in memory */ }
}

const seasonOf = (cache: SeasonCache, id: string) => cache.seasons[id] ?? { counts: {}, cleared: [], applied: [] };

export type LocalAward = {
  awardId: string;
  seasonId: string;
  drops: string[];
  count: number;
  bonus: number;
  firstClear: boolean;
  newSpecies: string[];
  duplicate: boolean;
};

/**
 * Applies a win to the device cache. First clear of a level = the level is not yet in `cleared`.
 * A repeated awardId changes nothing (idempotent). Returns the new cache and what was earned.
 */
export function applyLocalAward(cache: SeasonCache, season: FishSeason, input: { awardId: string; gameId: string; levelId: string; won: boolean; draws?: number | null }): { cache: SeasonCache; award: LocalAward } {
  const s = seasonOf(cache, season.id);
  const key = levelKey(input.gameId, input.levelId);
  const firstClear = !s.cleared.includes(key);
  const reward = fishRewardFor({ won: input.won, firstClear });
  if (!input.won || s.applied.includes(input.awardId)) {
    return { cache, award: { awardId: input.awardId, seasonId: season.id, drops: [], count: 0, bonus: 0, firstClear: false, newSpecies: [], duplicate: s.applied.includes(input.awardId) } };
  }
  const batch = typeof input.draws === 'number';
  const rights = batch ? Math.max(0, Math.floor(input.draws as number)) : reward.count;
  if (batch && rights === 0) {
    return { cache, award: { awardId: input.awardId, seasonId: season.id, drops: [], count: 0, bonus: 0, firstClear: false, newSpecies: [], duplicate: false } };
  }
  const drops = batch ? drawSeasonFishBatch(season, rights, awardRandomUnit(input.awardId)) : dropsFor(season, input.awardId, reward.count);
  const newSpecies = [...new Set(drops.filter((id) => (s.counts[id] ?? 0) === 0))];
  const next: SeasonCache = {
    v: 1,
    seasons: {
      ...cache.seasons,
      [season.id]: {
        counts: addDrops(s.counts, drops),
        cleared: firstClear ? [...s.cleared, key] : s.cleared,
        applied: [...s.applied, input.awardId].slice(-APPLIED_CAP),
      },
    },
    pending: [...cache.pending, batch
      ? { awardId: input.awardId, gameId: input.gameId, levelId: input.levelId, seasonId: season.id, draws: rights, drops }
      : { awardId: input.awardId, gameId: input.gameId, levelId: input.levelId, seasonId: season.id }],
  };
  return { cache: next, award: { awardId: input.awardId, seasonId: season.id, drops, count: drops.length, bonus: batch ? 0 : reward.bonus, firstClear: batch ? false : firstClear, newSpecies, duplicate: false } };
}

/**
 * Replaces a season with the server snapshot and re-applies awards still pending on this device, so fish earned
 * offline never disappear while they wait to sync. Pending awards the server already knows are dropped from the queue.
 */
export function mergeServerSnapshot(cache: SeasonCache, season: FishSeason, snap: { counts: AlbumCounts; cleared: string[]; awardIds: string[] }): SeasonCache {
  const local = seasonOf(cache, season.id);
  const known = new Set(snap.awardIds);
  const pending = cache.pending.filter((p) => !(p.seasonId === season.id && known.has(p.awardId)));
  let counts = cleanCounts(snap.counts);
  const cleared = [...new Set([...snap.cleared, ...local.cleared])];
  const stillPending = pending.filter((p) => p.seasonId === season.id);
  for (const p of stillPending) {
    const key = levelKey(p.gameId, p.levelId);
    const first = !snap.cleared.includes(key) && !stillPending.slice(0, stillPending.indexOf(p)).some((q) => levelKey(q.gameId, q.levelId) === key);
    counts = addDrops(counts, typeof p.draws === 'number' ? (p.drops ?? []) : dropsFor(season, p.awardId, fishRewardFor({ won: true, firstClear: first }).count));
  }
  return {
    v: 1,
    seasons: { ...cache.seasons, [season.id]: { counts, cleared, applied: [...new Set([...snap.awardIds, ...local.applied])].slice(-APPLIED_CAP) } },
    pending,
  };
}

/** Removes one pending award (confirmed or permanently rejected by the server). */
export function dropPending(cache: SeasonCache, awardId: string): SeasonCache {
  return { ...cache, pending: cache.pending.filter((p) => p.awardId !== awardId) };
}

export function seasonCounts(cache: SeasonCache, seasonId: string): AlbumCounts {
  return seasonOf(cache, seasonId).counts;
}
