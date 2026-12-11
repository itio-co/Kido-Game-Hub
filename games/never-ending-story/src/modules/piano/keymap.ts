/**
 * Musical Typing layout (the de-facto map used by GarageBand, Ableton, and FL Studio).
 * Home-row white keys starting at C: A S D F G H J K L ; '
 * Upper-row black keys: W E T Y U O P (R and I have no note: no black key between E–F or B–C).
 * V / N shift the keyboard octave down / up (`KeyV`, `KeyN`). Z and X are not bound.
 * Uses `KeyboardEvent.code`, so the layout is the same on any keyboard language.
 */
import { MIN_OCTAVE, noteName, octaveStart } from './notes.ts';

/** Inclusive semitone span of the map: C through the F an octave and a fourth above. */
export const KEYBOARD_SPAN = 17;
export const MIN_KEYBOARD_OCTAVE = MIN_OCTAVE;
/** Highest start C that still leaves more than one mapped key on the C2–C6 instrument (C5–F6). */
export const MAX_KEYBOARD_OCTAVE = 5;

export const WHITE_CODES = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'] as const;
export const WHITE_LABELS = ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'"] as const;
export const WHITE_OFFSETS = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17] as const;

export const BLACK_CODES = ['KeyW', 'KeyE', 'KeyT', 'KeyY', 'KeyU', 'KeyO', 'KeyP'] as const;
export const BLACK_LABELS = ['W', 'E', 'T', 'Y', 'U', 'O', 'P'] as const;
export const BLACK_OFFSETS = [1, 3, 6, 8, 10, 13, 15] as const;

export const SHIFT_DOWN_CODES: readonly string[] = ['KeyV'];
export const SHIFT_UP_CODES: readonly string[] = ['KeyN'];

const OFFSETS = new Map<string, number>();
const LABELS = new Map<number, string>();
WHITE_CODES.forEach((code, i) => {
  OFFSETS.set(code, WHITE_OFFSETS[i]);
  LABELS.set(WHITE_OFFSETS[i], WHITE_LABELS[i]);
});
BLACK_CODES.forEach((code, i) => {
  OFFSETS.set(code, BLACK_OFFSETS[i]);
  LABELS.set(BLACK_OFFSETS[i], BLACK_LABELS[i]);
});

export const clampKeyboardOctave = (octave: number): number =>
  Math.max(MIN_KEYBOARD_OCTAVE, Math.min(MAX_KEYBOARD_OCTAVE, Math.round(octave)));

/** Visible label for the mapped range, e.g. C4–F5. */
export function keyboardRangeLabel(octave: number): string {
  const start = octaveStart(clampKeyboardOctave(octave));
  return `${noteName(start)}–${noteName(start + KEYBOARD_SPAN)}`;
}

/**
 * Start octave (the C that A plays) so `midis` fall inside the mapped C..F range.
 * If several octaves cover every note, pick the C at or just below the lowest note.
 * If none covers every note, pick the octave that covers the most, preferring the lowest notes.
 */
export function autoKeyboardOctave(midis: readonly number[]): number {
  const unique = [...new Set(midis.filter((m) => Number.isFinite(m)))];
  if (!unique.length) return clampKeyboardOctave(4);
  const lo = Math.min(...unique);
  const candidates: { oct: number; start: number; covered: number }[] = [];
  for (let oct = MIN_KEYBOARD_OCTAVE; oct <= MAX_KEYBOARD_OCTAVE; oct++) {
    const start = octaveStart(oct);
    const end = start + KEYBOARD_SPAN;
    candidates.push({ oct, start, covered: unique.filter((m) => m >= start && m <= end).length });
  }
  const bestCover = Math.max(...candidates.map((c) => c.covered));
  const full = candidates.filter((c) => c.covered === unique.length);
  const pool = full.length ? full : candidates.filter((c) => c.covered === bestCover);
  const below = pool.filter((c) => c.start <= lo);
  const pickFrom = below.length ? below : pool;
  return pickFrom.reduce((best, c) => (below.length ? (c.start > best.start ? c : best) : c.start < best.start ? c : best)).oct;
}

/** True for keys the piano owns (so the page must not scroll or type with them). */
export const isPianoCode = (code: string): boolean =>
  OFFSETS.has(code) || SHIFT_UP_CODES.includes(code) || SHIFT_DOWN_CODES.includes(code);

/** MIDI note for a key, given the C that the A key starts at. */
export function midiForCode(code: string, baseMidi: number): number | null {
  const offset = OFFSETS.get(code);
  return offset === undefined ? null : baseMidi + offset;
}

/** Letter printed on the key that plays `midi`, or null when no computer key does. */
export function labelForMidi(midi: number, baseMidi: number): string | null {
  return LABELS.get(midi - baseMidi) ?? null;
}
