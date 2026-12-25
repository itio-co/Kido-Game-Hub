/**
 * Shared motion gate for the effects module.
 * An effect is a no-op when the caller turns it off (`disabled`, e.g. the game's "still" setting)
 * or when the device asks for reduced motion.
 */
export function prefersReducedMotion(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function motionAllowed(disabled = false): boolean {
  return !disabled && !prefersReducedMotion();
}

/** Handle returned by every effect: `stop()` cancels it and restores the elements it touched. */
export interface EffectHandle {
  stop(): void;
  /** True when the effect did nothing (motion off, or nothing to animate). */
  readonly skipped: boolean;
}

export const NOOP_HANDLE: EffectHandle = { stop() {}, skipped: true };

export type Targets = ArrayLike<Element> | string | Element | null | undefined;

/** Resolve a selector (inside `root`), one element, or a list into an array of HTML or SVG elements (Meawdoku cats are SVG). */
export function resolveTargets(targets: Targets, root?: ParentNode | null): FxElement[] {
  if (!targets) return [];
  if (typeof targets === 'string') {
    const scope: ParentNode | null = root ?? (typeof document !== 'undefined' ? document : null);
    if (!scope) return [];
    return Array.from(scope.querySelectorAll(targets)).filter(isFx);
  }
  if (typeof Element !== 'undefined' && targets instanceof Element) return isFx(targets) ? [targets] : [];
  return Array.from(targets as ArrayLike<Element>).filter(isFx);
}

export type FxElement = HTMLElement | SVGElement;

function isFx(el: Element): el is FxElement {
  return (typeof HTMLElement !== 'undefined' && el instanceof HTMLElement) || (typeof SVGElement !== 'undefined' && el instanceof SVGElement);
}

/** Minimal shape of a motion animation control, so handles can stop a group. */
export interface Stoppable { stop(): void }

export function groupHandle(controls: Stoppable[], restore: () => void): EffectHandle {
  let stopped = false;
  return {
    skipped: false,
    stop() {
      if (stopped) return;
      stopped = true;
      for (const c of controls) { try { c.stop(); } catch { /* already finished */ } }
      restore();
    },
  };
}
