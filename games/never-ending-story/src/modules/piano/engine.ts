/** Song-mode rules: chart, judging, combo, score, stars. Pure and time-driven (ms since the song clock started). */
import { degreeSemitones, type Song } from './songs.ts';
import type { PianoScoring, PianoTiming } from './ruleset.ts';

export type Judge = 'perfect' | 'good' | 'miss';
export type ChartNote = {
  id: number;
  at: number;
  midi: number;
  beats: number;
  durationMs: number;
  releaseAt: number;
  hold: boolean;
};
export type Chart = { notes: ChartNote[]; endMs: number };

/** Fraction of the lane height the hit line sits above the keys. */
export const HIT_LINE_FROM_BOTTOM = 0.18;
/** Notes longer than one beat judge both the press (head) and the release (tail). */
export const HOLD_MIN_BEATS = 1;
/**
 * Portrait falling-note lane shows this many times more beats than the ruleset fallMs window.
 * Visual travel time is `fallMs * PORTRAIT_LOOKAHEAD`; judging still uses fallMs / perfectMs / goodMs.
 */
export const PORTRAIT_LOOKAHEAD = 2.25;
/** Minimum visible height for a short (non-hold) note, so a 0.5-beat label still fits. */
export const MIN_NOTE_PX = 30;
export const PORTRAIT_MIN_NOTE_PX = 36;

/** Visual travel time from the top of the lane to the hit line. */
export function visualFallMs(fallMs: number, lookahead = 1): number {
  return fallMs * lookahead;
}

/** Y of the note head (bottom edge), in px from the top of a lane `laneH` px tall. At t === note.at this is the hit line.
 *  Pass `visualFallMs(fallMs, lookahead)` as `fallMs` to use a longer lookahead without changing judging. */
export function noteHeadY(t: number, noteAt: number, fallMs: number, laneH: number, fromBottom = HIT_LINE_FROM_BOTTOM): number {
  const hitY = laneH * (1 - fromBottom);
  return ((t - (noteAt - fallMs)) / fallMs) * hitY;
}

/** Pixel height of a falling note. Hold notes match their duration so the tail hits the line at releaseAt. */
export function noteHeight(durationMs: number, fallMs: number, laneH: number, hold: boolean, fromBottom = HIT_LINE_FROM_BOTTOM, minPx = MIN_NOTE_PX): number {
  const hitY = laneH * (1 - fromBottom);
  const h = (durationMs / fallMs) * hitY;
  return hold ? h : Math.max(minPx, h);
}

function normalizeNote(note: ChartNote, id: number): ChartNote {
  const durationMs = note.durationMs ?? 0;
  const hold = note.hold ?? false;
  return {
    id: note.id ?? id,
    at: note.at,
    midi: note.midi,
    beats: note.beats,
    durationMs,
    hold,
    releaseAt: note.releaseAt ?? note.at + durationMs,
  };
}

/** Notes of `song` placed on the clock. `baseMidi` is the C the song's scale starts on. */
export function buildChart(song: Song, timing: Pick<PianoTiming, 'beatMs'>, leadInBeats: number, baseMidi: number): Chart {
  let beat = leadInBeats;
  const notes: ChartNote[] = song.notes.map(([degree, beats], id) => {
    const at = Math.round(beat * timing.beatMs);
    const durationMs = Math.round(beats * timing.beatMs);
    const hold = beats > HOLD_MIN_BEATS;
    const note: ChartNote = {
      id,
      at,
      midi: baseMidi + degreeSemitones(degree),
      beats,
      durationMs,
      releaseAt: at + durationMs,
      hold,
    };
    beat += beats;
    return note;
  });
  return { notes, endMs: Math.round(beat * timing.beatMs) };
}

export type Run = {
  chart: Chart;
  status: (Judge | null)[];
  releaseStatus: (Judge | null)[];
  combo: number;
  maxCombo: number;
  score: number;
  perfect: number;
  good: number;
  miss: number;
  wrong: number;
};

export function createRun(chart: Chart): Run {
  const notes = chart.notes.map((note, id) => normalizeNote(note, id));
  return {
    chart: { ...chart, notes },
    status: notes.map(() => null),
    releaseStatus: notes.map(() => null),
    combo: 0,
    maxCombo: 0,
    score: 0,
    perfect: 0,
    good: 0,
    miss: 0,
    wrong: 0,
  };
}

export type PressResult = { kind: 'perfect' | 'good' | 'wrong' | 'stray'; index: number };
export type ReleaseResult = { kind: 'perfect' | 'good' | 'miss' | 'stray'; index: number };

const comboBonus = (combo: number, sc: PianoScoring): number => Math.min(combo, sc.comboCap) * sc.comboBonus;

export function judgementCount(chart: Chart): number {
  return chart.notes.reduce((n, note) => n + (note.hold ? 2 : 1), 0);
}

function award(run: Run, kind: 'perfect' | 'good', sc: PianoScoring): void {
  run[kind] += 1;
  run.score += (kind === 'perfect' ? sc.perfect : sc.good) + comboBonus(run.combo, sc);
  run.combo += 1;
  run.maxCombo = Math.max(run.maxCombo, run.combo);
}

function missOne(run: Run): void {
  run.miss += 1;
  run.combo = 0;
}

/**
 * A key went down at time `t`. It hits the nearest waiting note of that pitch inside the good window.
 * A different waiting note in the window makes it a wrong key (combo resets). Anything else is a free stray press.
 */
export function press(run: Run, midi: number, t: number, timing: Pick<PianoTiming, 'perfectMs' | 'goodMs'>, sc: PianoScoring): PressResult {
  let best = -1;
  let bestDelta = Infinity;
  let anyNear = false;
  run.chart.notes.forEach((note, i) => {
    if (run.status[i] !== null) return;
    const delta = Math.abs(note.at - t);
    if (delta > timing.goodMs) return;
    anyNear = true;
    if (note.midi === midi && delta < bestDelta) {
      best = i;
      bestDelta = delta;
    }
  });
  if (best < 0) {
    if (!anyNear) return { kind: 'stray', index: -1 };
    run.combo = 0;
    run.wrong += 1;
    return { kind: 'wrong', index: -1 };
  }
  const kind = bestDelta <= timing.perfectMs ? 'perfect' : 'good';
  run.status[best] = kind;
  award(run, kind, sc);
  return { kind, index: best };
}

/**
 * A key went up at time `t` for hold note `index`. The release is judged when the tail reaches the hit line.
 * An early or late release is a miss and breaks combo. Short notes (no hold) are ignored.
 */
export function release(run: Run, index: number, t: number, timing: Pick<PianoTiming, 'perfectMs' | 'goodMs'>, sc: PianoScoring): ReleaseResult {
  const note = run.chart.notes[index];
  if (!note?.hold || run.releaseStatus[index] !== null) return { kind: 'stray', index: -1 };
  const pressKind = run.status[index];
  if (pressKind !== 'perfect' && pressKind !== 'good') return { kind: 'stray', index: -1 };
  const delta = t - note.releaseAt;
  if (delta < -timing.goodMs || delta > timing.goodMs) {
    run.releaseStatus[index] = 'miss';
    missOne(run);
    return { kind: 'miss', index };
  }
  const kind = Math.abs(delta) <= timing.perfectMs ? 'perfect' : 'good';
  run.releaseStatus[index] = kind;
  award(run, kind, sc);
  return { kind, index };
}

/** Mark notes that slid past the good window as missed. Returns how many were newly missed (press and release). */
export function sweep(run: Run, t: number, timing: Pick<PianoTiming, 'goodMs'>): number {
  let count = 0;
  run.chart.notes.forEach((note, i) => {
    if (run.status[i] === null && t - note.at > timing.goodMs) {
      run.status[i] = 'miss';
      missOne(run);
      count += 1;
      if (note.hold && run.releaseStatus[i] === null) {
        run.releaseStatus[i] = 'miss';
        missOne(run);
        count += 1;
      }
    }
    if (
      note.hold &&
      run.releaseStatus[i] === null &&
      (run.status[i] === 'perfect' || run.status[i] === 'good') &&
      t - note.releaseAt > timing.goodMs
    ) {
      run.releaseStatus[i] = 'miss';
      missOne(run);
      count += 1;
    }
  });
  return count;
}

export const isFinished = (run: Run): boolean =>
  run.status.every((s) => s !== null) && run.chart.notes.every((note, i) => !note.hold || run.releaseStatus[i] !== null);

/** Best possible score if every judgement is perfect in a row. */
export function maxScore(count: number, sc: PianoScoring): number {
  let total = 0;
  for (let i = 0; i < count; i++) total += sc.perfect + comboBonus(i, sc);
  return total;
}

/** 0..1 share of judgements, a good hit counting `goodWeight`. */
export function accuracy(run: Run, sc: Pick<PianoScoring, 'goodWeight'>): number {
  const n = judgementCount(run.chart);
  return n === 0 ? 0 : (run.perfect + run.good * sc.goodWeight) / n;
}

export function starsFor(acc: number, thresholds: readonly number[]): number {
  return thresholds.reduce((stars, need) => (acc >= need ? stars + 1 : stars), 0);
}
