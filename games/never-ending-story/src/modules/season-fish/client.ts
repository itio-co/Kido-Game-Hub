/**
import './seasonItems.ts';
 * Client side of the season fish collection (season-fish 0.1.0).
 * - `awardSeasonFish` is the shared helper any compatible minigame calls on a win. It updates the device cache at once
 *   (so the win screen can show the fish immediately, offline too) and then syncs with POST /api/season/fish/award.
 * - `refreshSeason` pulls GET /api/season/fish and merges the server snapshot into the cache.
 * The server decides first-clear and species; the local result is the optimistic view until it answers.
 */
import { apiCall, ensureToken } from '../../lib/cloudSync';
import { appStorage } from '../../lib/deployment';
import { currentFishSeason, speciesOf, type FishSpecies, type FishSeason } from './catalog.ts';
import { SEASON_FISH_GAMES, albumProgress, drawRightsFromLives, type AlbumCounts, type AlbumProgress } from './domain.ts';
import {
  applyLocalAward, dropPending, mergeServerSnapshot, readCache, seasonCounts, writeCache, type PendingAward, type SeasonCache,
} from './store.ts';

export type SeasonFishAward = {
  awardId: string;
  season: FishSeason;
  /** Species of each fish earned, in drop order. */
  fish: FishSpecies[];
  count: number;
  bonus: number;
  firstClear: boolean;
  newSpecies: string[];
  /** Leftover ปลาทู lives that were drawn in this batch (Revision 2). Absent for a legacy award. */
  rights?: number;
};

/**
 * One client cache per page, even when a standalone module chunk (dist/modules/<id>/*.js, e.g. Meawdoku) bundles its own
 * copy of this file: the state lives on globalThis, so fish drawn inside the Meawdoku chunk reach the host's
 * Season entry card and album listeners, and a later save never writes a stale copy back over the saved cache.
 */
type ClientState = { listeners: Set<() => void>; memory: SeasonCache | null };
const STATE_KEY = Symbol.for('nes.season-fish.client');
const holder = globalThis as typeof globalThis & { [STATE_KEY]?: ClientState };
const state: ClientState = (holder[STATE_KEY] ??= { listeners: new Set<() => void>(), memory: null });
const listeners = state.listeners;

const storage = () => (typeof localStorage === 'undefined' ? null : appStorage);

function cache(): SeasonCache {
  if (!state.memory) state.memory = readCache(storage());
  return state.memory;
}

function save(next: SeasonCache): void {
  state.memory = next;
  writeCache(storage(), next);
  for (const l of listeners) l();
}

/** Subscribe to album changes (returns unsubscribe). */
export function onSeasonChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function seasonAlbum(season: FishSeason = currentFishSeason()): { counts: AlbumCounts; progress: AlbumProgress } {
  const counts = seasonCounts(cache(), season.id);
  return { counts, progress: albumProgress(season, counts) };
}

function newAwardId(gameId: string): string {
  const rand = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `${gameId}:${rand}`.replace(/[^A-Za-z0-9:_.-]/g, '').slice(0, 120);
}

type ServerAward = { ok: boolean; duplicate?: boolean; drops?: string[]; count?: number; bonus?: number; firstClear?: boolean; collection?: ServerSnapshot; error?: string };
type ServerSnapshot = { counts: AlbumCounts; cleared: string[]; awardIds: string[] };

async function post(path: string, body: unknown): Promise<{ status: number; body: ServerAward } | null> {
  try {
    const res = await apiCall(path, { method: 'POST', body: JSON.stringify(body) });
    if (!res) return null;
    const data = (await res.json().catch(() => ({}))) as ServerAward;
    return { status: res.status, body: data };
  } catch { return null; }
}

/** Request body of a queued award. A batch award sends its draw rights as `livesLeft` (already clamped on this device). */
function pendingBody(p: PendingAward) {
  const base = { awardId: p.awardId, gameId: p.gameId, levelId: p.levelId, seasonId: p.seasonId };
  return typeof p.draws === 'number' ? { ...base, livesLeft: p.draws } : base;
}

let syncing: Promise<void> | null = null;

/** Sends queued awards in order. Stops at the first network failure and keeps the rest queued. */
export function syncPendingAwards(): Promise<void> {
  if (syncing) return syncing;
  syncing = (async () => {
    const token = await ensureToken().catch(() => null);
    if (!token) return;
    for (const p of [...cache().pending]) {
      const res = await post('season/fish/award', pendingBody(p));
      if (!res) break;
      if (res.status === 429) break;
      if (res.status >= 500) break;
      if (res.status === 401) break;
      if (res.body?.collection) save(mergeServerSnapshot(dropPending(cache(), p.awardId), currentFishSeason(), res.body.collection));
      else save(dropPending(cache(), p.awardId));
    }
  })().finally(() => { syncing = null; });
  return syncing;
}

/** Pulls the current season and the player's collection from the server into the device cache. */
export async function refreshSeason(): Promise<void> {
  await syncPendingAwards();
  try {
    const res = await apiCall('season/fish', { method: 'GET' });
    if (!res || !res.ok) return;
    const data = (await res.json()) as { ok?: boolean; collection?: ServerSnapshot | null };
    if (data?.ok && data.collection) save(mergeServerSnapshot(cache(), currentFishSeason(), data.collection));
  } catch { /* offline: the device cache stays */ }
}

/**
 * Shared helper: call when a compatible minigame board / level is won.
 * Returns what was earned (for the win summary), or null when nothing was awarded (loss, unknown game is still
 * awarded locally only if eligible — ineligible games return null).
 */
export async function awardSeasonFish(input: {
  gameId: string;
  levelId: string;
  won?: boolean;
  awardId?: string;
  /**
   * Revision 2 (Meawdoku): leftover ปลาทู lives on the win. When given, the win draws that many seasonal fish in one
   * headless batch (one request, one D1 transaction). null = lives off = 0 rights. Omit for the legacy award.
   */
  livesLeft?: number | null;
  maxLives?: number | null;
}): Promise<SeasonFishAward | null> {
  const won = input.won !== false;
  if (!SEASON_FISH_GAMES.includes(input.gameId)) return null;
  if (!won) return null;
  const batch = 'livesLeft' in input;
  const rights = batch ? drawRightsFromLives(input.livesLeft, input.maxLives ?? undefined) : null;
  if (batch && rights === 0) return null;
  const season = currentFishSeason();
  const awardId = input.awardId ?? newAwardId(input.gameId);
  const { cache: next, award } = applyLocalAward(cache(), season, { awardId, gameId: input.gameId, levelId: input.levelId, won, draws: rights });
  if (award.duplicate || award.count === 0) return null;
  save(next);
  const local: SeasonFishAward = {
    awardId,
    season,
    fish: award.drops.map((id) => speciesOf(season, id)).filter((s): s is FishSpecies => !!s),
    count: award.count,
    bonus: award.bonus,
    firstClear: award.firstClear,
    newSpecies: award.newSpecies,
    ...(batch ? { rights: rights ?? 0 } : {}),
  };
  // Sync in the background; the win screen already shows the local result.
  void syncPendingAwards();
  return local;
}
