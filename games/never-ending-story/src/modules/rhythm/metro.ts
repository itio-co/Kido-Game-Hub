/** Beat-clock helpers for the rhythm metronome and approach cues. Beat 0 is t = 0 (start). */
export const DEFAULT_BEATS_PER_BAR = 4;
/** Schedule clicks this far ahead of the play clock, in ms. */
export const METRO_LOOKAHEAD_MS = 120;
/** How many upcoming beats travel into the hit zone. */
export const APPROACH_BEATS = 3;

/** True when `beatIndex` (0 at t = 0) is a downbeat of the song, not of the lead-in. */
export function metroAccent(beatIndex: number, leadInBeats = 0, beatsPerBar = DEFAULT_BEATS_PER_BAR): boolean {
  const songBeat = beatIndex - leadInBeats;
  return songBeat >= 0 && songBeat % beatsPerBar === 0;
}

/** Next beat index to schedule at play time `t` (ms), never in the past. */
export function nextMetroBeat(t: number, beatMs: number): number {
  if (t <= 0) return 0;
  return Math.ceil(t / beatMs - 1e-9);
}

/** 0 just spawned (`beats` out), 1 on the hit zone. */
export function approachProgress(now: number, beatAt: number, beatMs: number, beats = APPROACH_BEATS): number {
  const span = beats * beatMs;
  if (span <= 0) return 0;
  return Math.min(1, Math.max(0, 1 - (beatAt - now) / span));
}

export type ApproachMark = { id: number; p: number; ingredient: boolean };

/** Upcoming beat markers in (now, now + beats·beatMs], plus a mark at the horizon (p = 0). */
export function approachMarks(
  now: number,
  nextBeatAt: number,
  beatMs: number,
  extraDue: number | null,
  beats = APPROACH_BEATS,
): ApproachMark[] {
  const marks: ApproachMark[] = [];
  if (beatMs <= 0) return marks;
  const horizon = now + beats * beatMs;
  for (let i = 0; i <= beats + 2; i++) {
    const at = nextBeatAt + i * beatMs;
    if (at > horizon + 1e-6) break;
    const p = approachProgress(now, at, beatMs, beats);
    if (at < now - 1e-6 || p < 0 || p > 1) continue;
    const ingredient = extraDue !== null && Math.abs(at - extraDue) <= beatMs * 0.5;
    marks.push({ id: Math.round(at), p, ingredient });
  }
  return marks;
}
