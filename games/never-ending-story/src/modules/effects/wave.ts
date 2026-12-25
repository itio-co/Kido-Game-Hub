/**
 * wave: staggered spring hop for a list of elements (e.g. Meawdoku cats cheering on a win).
 * Order: `dom` (as given), `diagonal` (top-left to bottom-right by row + column) or `reading`.
 */
import { animate, stagger } from 'motion';
import { NOOP_HANDLE, groupHandle, motionAllowed, resolveTargets, type EffectHandle, type Targets } from './motionPref.ts';

export type WaveOrder = 'dom' | 'diagonal' | 'reading';

export interface WaveOptions {
  root?: ParentNode | null;
  disabled?: boolean;
  /** Seconds between neighbours. Default 0.07. */
  each?: number;
  /** Hop height in px. Default 14. */
  hop?: number;
  order?: WaveOrder;
  /** Grid width, needed for `diagonal` / `reading` when elements carry a `data-cell` (or sit in one). */
  size?: number;
  /** Repeat the wave this many times. Default 1. */
  repeat?: number;
}

function cellIndexOf(el: Element): number | null {
  const host = el.hasAttribute('data-cell') ? el : el.closest('[data-cell]');
  const n = host ? Number(host.getAttribute('data-cell')) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Sort indices (into `cells`) into wave order. Pure, so tests can check the ordering. */
export function waveOrder(cells: (number | null)[], size: number, order: WaveOrder): number[] {
  const idx = cells.map((_, i) => i);
  if (order === 'dom' || size <= 0) return idx;
  const key = (i: number): [number, number] => {
    const c = cells[i];
    if (c === null) return [Number.POSITIVE_INFINITY, i];
    const row = Math.floor(c / size);
    const col = c % size;
    return order === 'diagonal' ? [row + col, row] : [row, col];
  };
  return idx.sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    return ka[0] - kb[0] || ka[1] - kb[1] || a - b;
  });
}

export function wave(targets: Targets, options: WaveOptions = {}): EffectHandle {
  const els = resolveTargets(targets, options.root);
  if (!els.length || !motionAllowed(options.disabled)) return NOOP_HANDLE;
  const order = waveOrder(els.map(cellIndexOf), options.size ?? 0, options.order ?? 'dom');
  const sorted = order.map((i) => els[i]);
  const hop = options.hop ?? 14;
  const each = options.each ?? 0.07;
  const repeat = Math.max(1, options.repeat ?? 1);
  const controls = [animate(
    sorted,
    { y: [0, -hop, 0, -hop * 0.35, 0], scale: [1, 1.12, 0.96, 1.04, 1], rotate: [0, -6, 5, -2, 0] },
    {
      duration: 0.62,
      ease: 'easeOut',
      delay: stagger(each),
      repeat: repeat - 1,
      repeatDelay: 0.08,
    },
  )];
  // A springy squash on landing reads better with the keyframes above; keep transforms clean afterwards.
  return groupHandle(controls, () => {
    for (const el of els) {
      el.style.removeProperty('transform');
      el.style.removeProperty('translate');
      el.style.removeProperty('scale');
      el.style.removeProperty('rotate');
    }
  });
}
