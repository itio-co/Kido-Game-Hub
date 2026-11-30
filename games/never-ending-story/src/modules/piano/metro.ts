/** Beat-clock helpers for the easy-mode metronome. The first song note (after the lead-in) is beat 1 of the bar. */
export const DEFAULT_BEATS_PER_BAR = 4;
/** Schedule clicks this far ahead of the song clock, in ms. */
export const METRO_LOOKAHEAD_MS = 120;

/** True when `beatIndex` (0 at t = 0) is a downbeat of the song, not of the lead-in. */
export function metroAccent(beatIndex: number, leadInBeats: number, beatsPerBar = DEFAULT_BEATS_PER_BAR): boolean {
  const songBeat = beatIndex - leadInBeats;
  return songBeat >= 0 && songBeat % beatsPerBar === 0;
}

/** Next beat index to schedule at song time `t` (ms), never in the past. */
export function nextMetroBeat(t: number, beatMs: number): number {
  if (t <= 0) return 0;
  return Math.ceil(t / beatMs - 1e-9);
}
