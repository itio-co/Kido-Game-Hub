/**
 * Pure season domain logic (season-fish 0.1.0): fish reward calculation, deterministic species drops, album progress.
 * Positive-only: every win adds fish; nothing ever subtracts fish.
 */
import { currentFishSeason, type FishSeason, type LocaleText } from './catalog.ts';

/** Games whose wins drop seasonal fish. Other minigames join by adding their id here and calling the shared helper. */
export const SEASON_FISH_GAMES: readonly string[] = ['meawdoku'];

export const FISH_PER_WIN = 1;
/** Positive bonus for the first clear of a level / board in the season. */
export const FISH_FIRST_CLEAR_BONUS = 1;

export const RATE_LIMIT_PER_MINUTE = 20;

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

export type AwardRequest = { awardId: string; gameId: string; levelId: string; seasonId: string };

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
  return { ok: true, value: { awardId, gameId, levelId, seasonId } };
}
