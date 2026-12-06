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

/**
 * How long a ring keeps travelling (and fading) after it crosses the hit zone, in beats.
 * 0.45 beats ≈ a third of a second at the default 780 ms beat.
 */
export const FADE_BEATS = 0.45;
/** Hit-zone inset as a fraction of the stage (matches the CSS). */
export const HIT_INSET = 0.12;
/** How far outside the hit zone a ring spawns, as a fraction of the stage. */
export const APPROACH_SPAN = 0.30;

/** Unclamped travel: 0 at the horizon, 1 on the hit zone, >1 past the wok edge. */
export function approachP(now: number, beatAt: number, beatMs: number, beats = APPROACH_BEATS): number {
  const span = beats * beatMs;
  if (span <= 0) return 1;
  return 1 - (beatAt - now) / span;
}

/** How far past the hit zone (in `p` units) a ring travels while fading. */
export const fadePastP = (beats = APPROACH_BEATS, fadeBeats = FADE_BEATS): number => (beats > 0 ? fadeBeats / beats : 0);

/** Opacity of a ring at progress `p`: ramps in toward the hit zone, then fades out past the wok edge. */
export function approachOpacity(p: number, beats = APPROACH_BEATS, fadeBeats = FADE_BEATS): number {
  if (p < 0) return 0;
  if (p <= 1) return 0.28 + p * 0.72;
  const past = fadePastP(beats, fadeBeats);
  if (past <= 0 || p >= 1 + past) return 0;
  return 1 - (p - 1) / past;
}

/** CSS `inset` fraction for a ring at progress `p` (negative = outside the stage). */
export const approachInset = (p: number): number => HIT_INSET - (1 - p) * APPROACH_SPAN;

export type ApproachMark = { id: number; p: number; ingredient: boolean; op: number };

/**
 * Upcoming beat markers plus rings that have just crossed the hit zone and are fading out.
 * `p` is 0 at the horizon, 1 on the hit zone, and up to `1 + fadePastP()` past the wok edge.
 */
export function approachMarks(
  now: number,
  nextBeatAt: number,
  beatMs: number,
  extraDue: number | null,
  beats = APPROACH_BEATS,
  fadeBeats = FADE_BEATS,
): ApproachMark[] {
  const marks: ApproachMark[] = [];
  if (beatMs <= 0) return marks;
  const maxP = 1 + fadePastP(beats, fadeBeats);
  const back = Math.ceil(fadeBeats) + 1;
  for (let i = -back; i <= beats + 2; i++) {
    const at = nextBeatAt + i * beatMs;
    const p = approachP(now, at, beatMs, beats);
    if (p < 0 || p > maxP) continue;
    const ingredient = extraDue !== null && Math.abs(at - extraDue) <= beatMs * 0.5;
    marks.push({ id: Math.round(at), p, ingredient, op: approachOpacity(p, beats, fadeBeats) });
  }
  return marks;
}

/** Default travel of an approach ring, as a fraction of the stage's shorter side (p = 0 → p = 1). */

/** Stroke width of the hit-zone ring (px); the mid-stroke sits on the rim. */
export const HIT_STROKE_PX = 6;
/** Stroke width of an approach ring (px). */
export const APPROACH_STROKE_PX = 3;

/** A hit rim in CSS pixels of the overlay (the stage/lane box). */
export type RimPx = { cx: number; cy: number; r: number; span: number };

/**
 * Map a pack `hitRim` (fractions of the stage image) through an object-fit:cover
 * image into the overlay's local coordinates. `box` is the overlay (lane/wok) size;
 * `img` is the displayed image box in the same local space, plus its natural size.
 * If `rim` is omitted, the hit zone is centred on the box at the default 12% inset.
 */
export function mapHitRim(
  box: { w: number; h: number },
  rim?: { cx: number; cy: number; r: number } | null,
  img?: { x: number; y: number; w: number; h: number; natW: number; natH: number } | null,
): RimPx {
  const span = APPROACH_SPAN * Math.min(box.w, box.h);
  if (!rim) {
    const r = (0.5 - HIT_INSET) * Math.min(box.w, box.h);
    return { cx: box.w / 2, cy: box.h / 2, r, span };
  }
  if (img && img.natW > 0 && img.natH > 0 && img.w > 0 && img.h > 0) {
    const scale = Math.max(img.w / img.natW, img.h / img.natH);
    const dispW = img.natW * scale;
    const dispH = img.natH * scale;
    const ox = img.x + (img.w - dispW) / 2;
    const oy = img.y + (img.h - dispH) / 2;
    return { cx: ox + rim.cx * dispW, cy: oy + rim.cy * dispH, r: rim.r * img.natW * scale, span };
  }
  return { cx: rim.cx * box.w, cy: rim.cy * box.h, r: rim.r * Math.min(box.w, box.h), span };
}

/** Radius of an approach / hit ring at progress `p` (0 at the horizon, 1 on the rim, >1 past it). */
export const ringRadius = (p: number, rim: Pick<RimPx, 'r' | 'span'>): number => rim.r + (1 - p) * rim.span;
