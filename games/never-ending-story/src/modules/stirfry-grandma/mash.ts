/**
 * Stir-Fry with Grandma: the ingredient beat is a timed mash ring (GDP-0006 owner note, 6 Dec 2026).
 * Tap as fast as you can while the ring drains; points grow exponentially with the tap count.
 * The curve and every tuning constant live here, named, so the owner can adjust them later.
 */
import type { RhythmMash } from '../rhythm';

/** Length of one ingredient ring, in ms ("about 3 seconds"). */
export const MASH_DURATION_MS = 3000;
/** Quiet stirring time after a ring before the next chart cue may open one, in ms. */
export const MASH_REST_MS = 4500;
/** How early the "get ready" cue shows before a ring opens, in ms. */
export const MASH_SOON_MS = 1200;

/** Points scale: score(taps) = MASH_BASE * (MASH_FACTOR ** taps - 1). Raise it to pay every tap more. */
export const MASH_BASE = 8;
/** Growth per tap (> 1). 1.2 doubles the per-tap payout about every 4 taps. Tune this first. */
export const MASH_FACTOR = 1.2;
/** Taps beyond this add nothing, so the curve cannot run away (24 taps = 8 per second for 3 s). */
export const MASH_TAP_CAP = 24;
/** Taps that fill the ingredient's whole dish-progress share (fewer taps earn a proportional part). */
export const MASH_FULL_TAPS = 15;
/** Heat one tap removes (the pan is not stirred while the ring is open, so mashing keeps it from burning). */
export const MASH_COOL_PER_TAP = 1.2;

const clampTaps = (taps: number): number => Math.min(MASH_TAP_CAP, Math.max(0, Math.floor(Number.isFinite(taps) ? taps : 0)));

/** Total points for `taps` taps in one ring: exponential, 0 at 0 taps, flat past the cap. */
export const mashScore = (taps: number): number => Math.round(MASH_BASE * (MASH_FACTOR ** clampTaps(taps) - 1));

/** Share (0..1) of the ingredient's dish progress `taps` taps earn. */
export const mashProgress = (taps: number): number => Math.min(1, clampTaps(taps) / MASH_FULL_TAPS);

/** Pop pitch for the n-th tap of a ring: 300 Hz up one semitone per tap, ending near 1.2 kHz at the cap (a rising scale). */
export const tapFreq = (n: number): number => 300 * 2 ** (clampTaps(Math.max(n, 1)) / 12);

/** Everything the rhythm engine needs for the mash mode; `labels` and `hooks` come from the stage. */
export function mashConfig(labels: RhythmMash['labels'], hooks?: RhythmMash['hooks']): RhythmMash {
  return {
    durationMs: MASH_DURATION_MS,
    restMs: MASH_REST_MS,
    soonMs: MASH_SOON_MS,
    score: mashScore,
    progress: mashProgress,
    coolPerTap: MASH_COOL_PER_TAP,
    labels,
    hooks,
  };
}
