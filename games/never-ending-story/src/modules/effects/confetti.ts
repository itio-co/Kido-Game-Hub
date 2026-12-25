/**
 * confetti: soft pastel confetti burst on a canvas scoped to a host element.
 * Mixes a custom 4-point star with circles and small rectangles.
 * Colours are CSS custom property names, read from the host at runtime (theme owns the values).
 */
import confetti from 'canvas-confetti';
import { DEFAULT_CONFETTI_TOKENS, tokenColors } from './colors.ts';
import { NOOP_HANDLE, motionAllowed, type EffectHandle } from './motionPref.ts';

export interface ConfettiOptions {
  disabled?: boolean;
  /** CSS custom property names for the palette, e.g. ['--mwd-c0', '--mwd-spark']. */
  tokens?: readonly string[];
  particleCount?: number;
  /** Burst origin inside the host, 0..1. Default centre, slightly above middle. */
  origin?: { x: number; y: number };
  /** How far past the host edges the canvas extends, as a fraction of host size. Default 0.25. */
  bleed?: number;
  scalar?: number;
  spread?: number;
  startVelocity?: number;
  /** Second, smaller puff after this many ms (0 = none). Default 260. */
  secondBurstMs?: number;
}

/** Four-point star path in a 20×20 box. */
export const STAR4_PATH = 'M10 0 L12.6 7.4 L20 10 L12.6 12.6 L10 20 L7.4 12.6 L0 10 L7.4 7.4 Z';

type ConfettiFn = ReturnType<typeof confetti.create>;

export function confettiBurst(host: HTMLElement | null | undefined, options: ConfettiOptions = {}): EffectHandle {
  if (!host || typeof document === 'undefined' || !motionAllowed(options.disabled)) return NOOP_HANDLE;
  const colors = tokenColors(host, options.tokens ?? DEFAULT_CONFETTI_TOKENS);
  if (!colors.length) return NOOP_HANDLE;

  const bleed = options.bleed ?? 0.25;
  const canvas = document.createElement('canvas');
  canvas.className = 'fx-confetti';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.testid = 'fx-confetti';
  Object.assign(canvas.style, {
    position: 'absolute',
    left: `${-bleed * 100}%`,
    top: `${-bleed * 100}%`,
    width: `${(1 + bleed * 2) * 100}%`,
    height: `${(1 + bleed * 2) * 100}%`,
    pointerEvents: 'none',
    zIndex: '6',
  });
  const pos = getComputedStyle(host).position;
  const prevPosition = host.style.position;
  if (pos === 'static') host.style.position = 'relative';
  host.appendChild(canvas);

  let fire: ConfettiFn | null = null;
  try {
    fire = confetti.create(canvas, { resize: true, useWorker: false });
  } catch {
    canvas.remove();
    return NOOP_HANDLE;
  }
  let star: confetti.Shape | null = null;
  try { star = confetti.shapeFromPath({ path: STAR4_PATH }); } catch { star = null; }
  const shapes: confetti.Shape[] = star ? [star, 'circle', 'circle', 'square'] : ['circle', 'circle', 'square'];

  const origin = options.origin ?? { x: 0.5, y: 0.55 };
  // Origin is relative to the canvas, which bleeds past the host.
  const o = { x: (bleed + origin.x) / (1 + bleed * 2), y: (bleed + origin.y) / (1 + bleed * 2) };
  const count = options.particleCount ?? 46;
  const base = {
    colors,
    shapes,
    origin: o,
    scalar: options.scalar ?? 1.05,
    gravity: 0.75,
    decay: 0.9,
    ticks: 170,
    disableForReducedMotion: true,
  };
  void fire({ ...base, particleCount: count, spread: options.spread ?? 100, startVelocity: options.startVelocity ?? 26 });
  void fire({ ...base, particleCount: Math.round(count * 0.5), spread: 150, startVelocity: 16, scalar: (options.scalar ?? 0.9) * 0.8 });
  const timers: number[] = [];
  const second = options.secondBurstMs ?? 260;
  if (second > 0) {
    timers.push(window.setTimeout(() => {
      void fire?.({ ...base, particleCount: Math.round(count * 0.45), spread: 70, startVelocity: 20, origin: { x: o.x - 0.18, y: o.y } });
      void fire?.({ ...base, particleCount: Math.round(count * 0.45), spread: 70, startVelocity: 20, origin: { x: o.x + 0.18, y: o.y } });
    }, second));
  }
  let stopped = false;
  return {
    skipped: false,
    stop() {
      if (stopped) return;
      stopped = true;
      for (const t of timers) window.clearTimeout(t);
      try { fire?.reset(); } catch { /* canvas already gone */ }
      canvas.remove();
      if (pos === 'static') host.style.position = prevPosition;
    },
  };
}
