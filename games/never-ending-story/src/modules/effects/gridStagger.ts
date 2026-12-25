/**
 * gridStagger: center-out entrance for the cells of an N×N grid.
 * Each cell fades and springs in, delayed by its radial distance from the grid centre
 * ((size - 1) / 2, (size - 1) / 2). Only transform and opacity change, so taps are never blocked.
 */
import { animate } from 'motion';
import { NOOP_HANDLE, groupHandle, motionAllowed, resolveTargets, type EffectHandle, type Targets } from './motionPref.ts';

export interface GridStaggerOptions {
  root?: ParentNode | null;
  disabled?: boolean;
  /** Grid width N. Inferred from the cell count when omitted. */
  size?: number;
  /** Whole entrance length in ms (last cell finished). Default 420, kept within ~350–450. */
  total?: number;
  /** Starting scale. Default 0.35. */
  from?: number;
}

/** Radial distance of cell `index` from the centre of an N×N grid. */
export function radialDistance(index: number, size: number): number {
  const c = (size - 1) / 2;
  const row = Math.floor(index / size);
  const col = index % size;
  return Math.hypot(row - c, col - c);
}

/** Delay in ms for each cell: 0 at the centre, `spread` at the farthest corner. */
export function centerOutDelays(count: number, size: number, spread: number): number[] {
  const c = (size - 1) / 2;
  const max = Math.hypot(c, c) || 1;
  return Array.from({ length: count }, (_, i) => (radialDistance(i, size) / max) * spread);
}

export function gridStagger(targets: Targets, options: GridStaggerOptions = {}): EffectHandle {
  const els = resolveTargets(targets, options.root);
  if (!els.length || !motionAllowed(options.disabled)) return NOOP_HANDLE;
  const size = options.size && options.size > 0 ? options.size : Math.max(1, Math.round(Math.sqrt(els.length)));
  const total = Math.max(200, options.total ?? 420);
  const each = Math.round(total * 0.55);
  const spread = total - each;
  const delays = centerOutDelays(els.length, size, spread);
  const from = options.from ?? 0.35;
  const controls = els.map((el, i) => animate(
    el,
    { opacity: [0, 1], scale: [from, 1] },
    { delay: delays[i] / 1000, type: 'spring', duration: each / 1000, bounce: 0.32 },
  ));
  return groupHandle(controls, () => {
    for (const el of els) {
      el.style.removeProperty('opacity');
      el.style.removeProperty('transform');
      el.style.removeProperty('scale');
    }
  });
}
