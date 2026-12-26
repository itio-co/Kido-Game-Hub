/**
 * Random-interval idle animations for cats already placed on the Meawdoku board.
 * Pure pickers (injectable rng) so the schedule is easy to unit test; MeawdokuStage owns the timers.
 * Motions are short transform-only CSS keyframes on the inner cat <img>, so cell hit targets never move.
 */
export type CatIdleMotion = 'wiggle' | 'hop' | 'squish' | 'peek';

export const CAT_IDLE_MOTIONS: readonly CatIdleMotion[] = ['wiggle', 'hop', 'squish', 'peek'];

/** Quiet gap between two idle moments (ms). */
export const IDLE_DELAY_MIN_MS = 2200;
export const IDLE_DELAY_MAX_MS = 5800;

/** How long each motion plays (ms), matching its CSS animation duration. */
export const CAT_IDLE_MOTION_MS: Record<CatIdleMotion, number> = {
  wiggle: 800,
  hop: 760,
  squish: 720,
  peek: 840,
};

/** A cat placed less than this long ago keeps its placement pop; it is skipped for idle motion. */
export const IDLE_FRESH_MS = 800;

const unit = (rng: () => number): number => {
  const v = rng();
  return Number.isFinite(v) ? Math.min(0.999999, Math.max(0, v)) : 0;
};

/** Random wait before the next idle moment, between IDLE_DELAY_MIN_MS and IDLE_DELAY_MAX_MS. */
export function pickIdleDelayMs(rng: () => number = Math.random): number {
  return Math.round(IDLE_DELAY_MIN_MS + unit(rng) * (IDLE_DELAY_MAX_MS - IDLE_DELAY_MIN_MS));
}

/**
 * Picks a random placed cat cell key, or null when no cat is placed.
 * With 2+ candidates it avoids the cat that moved last time.
 */
export function pickRandomPlacedCat(placedCellKeys: readonly string[], lastKey: string | null, rng: () => number = Math.random): string | null {
  if (placedCellKeys.length === 0) return null;
  const others = placedCellKeys.length >= 2 && lastKey !== null ? placedCellKeys.filter((k) => k !== lastKey) : [];
  const pool = others.length ? others : placedCellKeys;
  return pool[Math.floor(unit(rng) * pool.length)] ?? null;
}

/** Picks one cute idle motion, avoiding the motion played last time so it stays varied. */
export function pickRandomIdleMotion(lastMotion: CatIdleMotion | null, rng: () => number = Math.random): CatIdleMotion {
  const others = lastMotion ? CAT_IDLE_MOTIONS.filter((m) => m !== lastMotion) : [];
  const pool = others.length ? others : CAT_IDLE_MOTIONS;
  return pool[Math.floor(unit(rng) * pool.length)] ?? 'wiggle';
}

/** True when a cat placed at `placedAt` (performance.now ms) is still inside its placement pop. */
export function isFreshPlacement(placedAt: number | undefined, now: number, freshMs = IDLE_FRESH_MS): boolean {
  return placedAt !== undefined && now - placedAt < freshMs;
}
