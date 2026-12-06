/**
 * Story-mode "mash" ingredient beat (rhythm 1.4.0): a host replaces the ingredient button with a timed ring.
 * While the ring is open every tap adds the ingredient and scores on the host's curve; outside it a tap stirs.
 * Everything here is pure so the phase switch and the gain per tap are unit-tested without a browser.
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

/** 1 when the ring opens, 0 when it closes (what the draining band shows). */
export function ringLeft(now: number, mashUntil: number, durationMs: number): number {
  if (durationMs <= 0) return 0;
  return Math.max(0, Math.min(1, (mashUntil - now) / durationMs));
}

/** Points and dish progress (0..1 share) one more tap adds, given the taps already counted. */
export function tapGain(mash: Pick<RhythmMash, 'score' | 'progress'>, tapsBefore: number): { score: number; progress: number } {
  const n = Math.max(0, Math.floor(tapsBefore));
  return {
    score: Math.max(0, mash.score(n + 1) - mash.score(n)),
    progress: Math.max(0, mash.progress(n + 1) - mash.progress(n)),
  };
}
