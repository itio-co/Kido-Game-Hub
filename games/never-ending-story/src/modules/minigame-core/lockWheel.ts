/**
 * Pure math for LockWheel: a wrapping detent drum (suitcase combination lock).
 * No DOM, no audio, no i18n — the Svelte control owns those.
 *
 * Position is a fractional detent index. Integer positions are at rest.
 * Value = origin + index * step (index wrapped into 0..detents-1).
 * Finger moving down decreases the index (the neighbour above the window enters it).
 */

/** Default visual height of one detent, in px. The control may use another size. */
export const DEFAULT_DETENT_PX = 28;

/** Default coast friction, in detents/ms². */
export const DEFAULT_FRICTION = 0.005;

/** Cap on how many extra detents a flick may coast. */
export const DEFAULT_MAX_COAST = 8;

export function wrapIndex(index: number, detents: number): number {
  if (!(detents > 0) || !Number.isFinite(index)) return 0;
  const n = Math.trunc(detents);
  return ((Math.round(index) % n) + n) % n;
}

/** Wrap a fractional position onto [0, detents). */
export function wrapPosition(position: number, detents: number): number {
  if (!(detents > 0) || !Number.isFinite(position)) return 0;
  const n = Math.trunc(detents);
  return ((position % n) + n) % n;
}

export function nearestIndex(value: number, detents: number, step = 1, origin = 0): number {
  if (!(detents > 0) || !step) return 0;
  return wrapIndex((value - origin) / step, detents);
}

export function indexToValue(index: number, detents: number, step = 1, origin = 0): number {
  return origin + wrapIndex(index, detents) * step;
}

/** dir +1 increases the value (the next detent, visually below the window). */
export function stepIndex(index: number, dir: 1 | -1, detents: number): number {
  return wrapIndex(index + dir, detents);
}

/**
 * Fractional position while dragging.
 * Positive offsetPx is a finger moving down, which lowers the index.
 */
export function dragPosition(startIndex: number, offsetPx: number, detentPx: number): number {
  const h = detentPx || DEFAULT_DETENT_PX;
  return startIndex - offsetPx / h;
}

export function snapIndex(position: number, detents: number): number {
  return wrapIndex(Math.round(position), detents);
}

export type SettleOpts = {
  reducedMotion?: boolean;
  friction?: number;
  maxCoastDetents?: number;
};

/**
 * After release: `position` is the fractional index, `velocity` is detents/ms
 * (positive = index increasing, i.e. the finger was moving up).
 * Coasts with constant friction then snaps. Reduced motion ignores velocity.
 */
export function settleFromFlick(position: number, velocity: number, detents: number, opts?: SettleOpts): number {
  if (!detents) return 0;
  if (opts?.reducedMotion || !Number.isFinite(velocity) || velocity === 0) return snapIndex(position, detents);
  const friction = opts?.friction ?? DEFAULT_FRICTION;
  const maxCoast = opts?.maxCoastDetents ?? DEFAULT_MAX_COAST;
  if (!(friction > 0)) return snapIndex(position, detents);
  const coast = (velocity * velocity) / (2 * friction);
  const signed = Math.sign(velocity) * Math.min(coast, maxCoast);
  return snapIndex(position + signed, detents);
}

/** Shortest signed index delta from `from` to `to` on a wrapping wheel (in (-detents/2, detents/2]). */
export function shortestDelta(from: number, to: number, detents: number): number {
  if (!(detents > 0)) return 0;
  const n = Math.trunc(detents);
  let d = wrapIndex(to, n) - wrapPosition(from, n);
  if (d > n / 2) d -= n;
  if (d <= -n / 2) d += n;
  return d;
}
