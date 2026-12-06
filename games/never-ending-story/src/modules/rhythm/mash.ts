/**
 * Story-mode "mash" ingredient beat (rhythm 1.4.0): a host replaces the ingredient button with a timed window.
 * Approach rings keep shrinking in as usual; the window is a translucent band between the rings, about `durationMs`
 * long, travelling inward. Taps mash only while that band is over the hit zone (the wok edge). Outside it a tap stirs.
 * Everything here is pure so the phase switch, the band geometry and the gain per tap are unit-tested without a browser.
 */

/** What the host supplies in `RhythmStory.mash`. Curves are the host's (the engine knows no formula). */
export type RhythmMash = {
  /** How long one ring stays open, in ms. */
  durationMs: number;
  /** Quiet time after a ring before the next chart cue may open one, in ms. */
  restMs: number;
  /** How early the "get ready" cue shows before a ring opens, in ms. */
  soonMs: number;
  /** Total points for `taps` taps in one ring. Must be 0 at 0 and non-decreasing. */
  score: (taps: number) => number;
  /** Share of the ingredient's dish progress (0..1) earned by `taps` taps. Non-decreasing. */
  progress: (taps: number) => number;
  /** Heat removed by one tap (the pan is not being stirred meanwhile). */
  coolPerTap: number;
  /** Texts for the play helper and the ring (already translated by the host). */
  labels: { stir: string; mash: string; soon: string; cue: string };
  /** Sound / feedback hooks. The engine calls them only when the host supplies them. */
  hooks?: {
    onSoon?: () => void;
    onStart?: () => void;
    onTap?: (taps: number) => void;
    onEnd?: (taps: number) => void;
  };
};

/** What the next tap does: `soon` is still a stir (the ring has not opened yet). */
export type MashPhase = 'stir' | 'soon' | 'mash';

/** `mashUntil` is the ring's end time while a ring is open, else null; `cueAt` is when the next ring opens. */
export function mashPhase(now: number, cueAt: number, mashUntil: number | null, soonMs: number): MashPhase {
  if (mashUntil !== null) return 'mash';
  return cueAt - now <= soonMs ? 'soon' : 'stir';
}

/** The single input: one tap target runs whichever action the current moment needs. */
export const tapAction = (phase: MashPhase): 'stir' | 'mash' => (phase === 'mash' ? 'mash' : 'stir');

/** 1 when the window opens, 0 when it closes (kept for hosts that still want a linear clock). */
export function ringLeft(now: number, mashUntil: number, durationMs: number): number {
  if (durationMs <= 0) return 0;
  return Math.max(0, Math.min(1, (mashUntil - now) / durationMs));
}

/** The inward-travelling ingredient band: leading edge at `startAt`, trailing edge `durationMs` later. */
export type MashBand = {
  /** Inner edge progress (leading, larger `p`, closer to the wok). */
  innerP: number;
  /** Outer edge progress (trailing, smaller `p`, farther out). */
  outerP: number;
  /** True while the band covers the hit zone, which is when mash taps count. */
  overHit: boolean;
};

/**
 * Geometry of the translucent band between the approach rings, in the same `p` units as the rings
 * (0 at the horizon, 1 on the hit zone). The band is clipped to the visible approach area and does
 * not paint inside the wok: once the leading edge crosses the hit zone the inner edge stays there
 * until the trailing edge arrives and the band vanishes. `null` if it is fully off-screen.
 */
export function mashBand(
  now: number,
  startAt: number,
  durationMs: number,
  beatMs: number,
  beats = 3,
  fadeBeats = 0.45,
): MashBand | null {
  if (!Number.isFinite(startAt) || durationMs <= 0 || beatMs <= 0) return null;
  const span = beats * beatMs;
  const pOf = (at: number): number => (span <= 0 ? 1 : 1 - (at - now) / span);
  const leadP = pOf(startAt);
  const trailP = pOf(startAt + durationMs);
  const maxP = 1; // do not fill inside the wok; rings themselves fade past the edge
  const fadeP = beats > 0 ? fadeBeats / beats : 0;
  if (leadP < 0 || trailP > maxP + fadeP) return null;
  const innerP = Math.max(0, Math.min(maxP, leadP));
  const outerP = Math.max(0, Math.min(maxP, trailP));
  if (innerP - outerP < 1e-6) return null;
  return { innerP, outerP, overHit: now >= startAt && now <= startAt + durationMs };
}

/** CSS inset fraction for a ring/band edge at progress `p` (re-exported so the view and tests share the formula). */

/** Points and dish progress (0..1 share) one more tap adds, given the taps already counted. */
export function tapGain(mash: Pick<RhythmMash, 'score' | 'progress'>, tapsBefore: number): { score: number; progress: number } {
  const n = Math.max(0, Math.floor(tapsBefore));
  return {
    score: Math.max(0, mash.score(n + 1) - mash.score(n)),
    progress: Math.max(0, mash.progress(n + 1) - mash.progress(n)),
  };
}
