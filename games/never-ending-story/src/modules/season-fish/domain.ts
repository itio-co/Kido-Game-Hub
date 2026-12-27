/**
 * Pure season domain logic (season-fish 0.1.0): fish reward calculation, deterministic species drops, album progress.
 * Positive-only: every win adds fish; nothing ever subtracts fish.
 */
import { currentFishSeason, type FishSeason, type LocaleText } from './catalog.ts';
import { pickWeightedIndex, type WheelSlice } from '../star-spin/engine.ts';

/** Games whose wins drop seasonal fish. Other minigames join by adding their id here and calling the shared helper. */
export const SEASON_FISH_GAMES: readonly string[] = ['meawdoku'];

export const FISH_PER_WIN = 1;
/** Positive bonus for the first clear of a level / board in the season. */
export const FISH_FIRST_CLEAR_BONUS = 1;

export const RATE_LIMIT_PER_MINUTE = 20;

/** Highest ปลาทู lives setting in Meawdoku (1, 3 or 5), so one win can draw at most 5 seasonal fish. */
export const MAX_SEASON_FISH_DRAWS = 5;

/**
 * Draw rights from leftover ปลาทู lives on a Meawdoku win (season-fish 0.1.1).
 * Clamped to 0..maxLives (maxLives itself capped at 5). null / non-finite = lives are off or unknown = 0 rights.
 */
export function drawRightsFromLives(livesLeft: unknown, maxLives?: unknown): number {
  if (typeof livesLeft !== 'number' || !Number.isFinite(livesLeft)) return 0;
  let cap = MAX_SEASON_FISH_DRAWS;
  if (typeof maxLives === 'number' && Number.isFinite(maxLives)) cap = Math.min(cap, Math.max(0, Math.floor(maxLives)));
  return Math.min(cap, Math.max(0, Math.floor(livesLeft)));
}

/** The season's species as weighted slices for the star-spin weighted pick (no wheel is drawn). */
export function seasonFishSlices(season: FishSeason): WheelSlice[] {
  return season.species.map((s, i) => ({
    id: s.id,
    ordinal: i + 1,
    label: s.name.th,
    color: '',
    icon: '',
    outcomeType: 'item',
    outcomeValue: s.id,
    weight: Math.max(0, Math.floor(s.weight)),
    stock: null,
    stockRemaining: null,
  }));
}

/**
 * Unit stream in [0, 1) derived from the award id, fed to the star-spin weighted pick so the device preview and the
 * server draw the same fish for the same win (offline play, retries and later sync stay consistent).
 */
export function awardRandomUnit(awardId: string): () => number {
  let i = 0;
  // season-fish 0.1.3: FNV-1a alone barely mixes a change in the last character, so `${awardId}#draw#0`, `#draw#1`, …
  // produced almost the same unit and consecutive draws in one batch were nearly always the same fish.
  // The MurmurHash3 32-bit finalizer (fmix32) avalanches those bits. Still a pure function of the award id.
  return () => fmix32(hash32(`${awardId}#draw#${i++}`)) / 0x100000000;
}

/** MurmurHash3 32-bit finalizer: spreads every input bit across the whole word. */
export function fmix32(h: number): number {
  h = h >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * One headless batch: `count` weighted picks with the star-spin engine (`pickWeightedIndex`), no Wheel UI.
 * count 0 returns [] (no draw).
 */
export function drawSeasonFishBatch(season: FishSeason, count: number, randomUnit: () => number): string[] {
  const n = Math.max(0, Math.floor(count));
  if (n === 0) return [];
  const slices = seasonFishSlices(season);
  const out: string[] = [];
  for (let k = 0; k < n; k++) {
    const idx = pickWeightedIndex(slices, randomUnit);
    if (idx < 0) break;
    out.push(slices[idx]!.id);
  }
  return out;
}

export type FishReward = { base: number; bonus: number; count: number; firstClear: boolean };

/** Fish for one win: 1 for any clear, +1 bonus on the first clear of that level / board. A loss gives 0, never less. */
export function fishRewardFor(input: { won: boolean; firstClear: boolean }): FishReward {
  if (!input.won) return { base: 0, bonus: 0, count: 0, firstClear: false };
  const bonus = input.firstClear ? FISH_FIRST_CLEAR_BONUS : 0;
  return { base: FISH_PER_WIN, bonus, count: FISH_PER_WIN + bonus, firstClear: input.firstClear };
}

/** FNV-1a 32-bit hash, stable across client and server. */
export function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Deterministic weighted species pick from a seed (the award id), so a retried award shows the same fish. */
export function pickSpecies(season: FishSeason, seed: string) {
  const total = season.species.reduce((sum, s) => sum + Math.max(0, s.weight), 0);
  let roll = hash32(seed) % Math.max(1, total);
  for (const s of season.species) {
    const w = Math.max(0, s.weight);
    if (roll < w) return s;
    roll -= w;
  }
  return season.species[season.species.length - 1]!;
}

/** Species dropped by one award: one per fish (base drop, then the bonus drop). */
export function dropsFor(season: FishSeason, awardId: string, count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < Math.max(0, Math.floor(count)); i++) out.push(pickSpecies(season, i === 0 ? awardId : awardId + '#' + i).id);
  return out;
}

export type AlbumCounts = Record<string, number>;

export type AlbumProgress = {
  unlocked: number;
  totalSpecies: number;
  totalFish: number;
  /** Next milestone not yet reached, or null when every milestone is reached. */
  nextMilestone: { species: number; label: LocaleText } | null;
  milestones: { species: number; label: LocaleText; reached: boolean }[];
  complete: boolean;
};

export function albumProgress(season: FishSeason, counts: AlbumCounts): AlbumProgress {
  const unlocked = season.species.filter((s) => (counts[s.id] ?? 0) > 0).length;
  const totalFish = season.species.reduce((sum, s) => sum + Math.max(0, Math.floor(counts[s.id] ?? 0)), 0);
  const milestones = season.milestones.map((m) => ({ species: m.species, label: m.label, reached: unlocked >= m.species }));
  return {
    unlocked,
    totalSpecies: season.species.length,
    totalFish,
    nextMilestone: milestones.find((m) => !m.reached) ?? null,
    milestones,
    complete: unlocked >= season.species.length,
  };
}

/** Adds drops to counts. Counts only grow. */
export function addDrops(counts: AlbumCounts, drops: readonly string[]): AlbumCounts {
  const next = { ...counts };
  for (const id of drops) next[id] = Math.max(0, Math.floor(next[id] ?? 0)) + 1;
  return next;
}

export const levelKey = (gameId: string, levelId: string) => gameId + ':' + levelId;

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_.-]{0,119}$/;

export type AwardRequest = { awardId: string; gameId: string; levelId: string; seasonId: string; draws: number | null };

/** Validates an award request against the server catalog. Returns an error code or the clean request. */
export function validateAwardRequest(body: unknown, nowMs: number = Date.now()): { ok: true; value: AwardRequest } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'bad-body' };
  const b = body as Record<string, unknown>;
  const awardId = typeof b.awardId === 'string' ? b.awardId : '';
  const gameId = typeof b.gameId === 'string' ? b.gameId : '';
  const levelId = typeof b.levelId === 'string' ? b.levelId : '';
  if (!ID_RE.test(awardId) || awardId.length < 8) return { ok: false, error: 'bad-award-id' };
  if (!SEASON_FISH_GAMES.includes(gameId)) return { ok: false, error: 'game-not-eligible' };
  if (!ID_RE.test(levelId) || levelId.length > 80) return { ok: false, error: 'bad-level-id' };
  const season = currentFishSeason(nowMs);
  const seasonId = typeof b.seasonId === 'string' && b.seasonId ? b.seasonId : season.id;
  if (seasonId !== season.id) return { ok: false, error: 'season-not-active' };
  // `livesLeft` present = Revision 2 batch draw from leftover ปลาทู lives. Absent = legacy 1 (+1 first clear) award.
  const draws = 'livesLeft' in b ? drawRightsFromLives(b.livesLeft, b.maxLives) : null;
  return { ok: true, value: { awardId, gameId, levelId, seasonId, draws } };
}
