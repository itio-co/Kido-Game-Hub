/**
 * Small motion timings for Meawdoku (GAME-0014 section 11.1). The stage animates with transform and opacity only.
 * When the profile turns animations off, or the device asks for reduced motion, durations collapse to 0 and the
 * result screen shows at once.
 */
export const MOTION = {
  placeX: 120,
  removeX: 100,
  dragX: 80,
  catOk: 350,
  catBad: 400,
  hint: 900,
  undo: 150,
  autoX: 60,
  win: 1200,
  lose: 500,
} as const;

export function reducedMotion(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** True when the profile wants motion and the device has not asked to reduce it. */
export function motionOn(animations: boolean): boolean {
  return animations && !reducedMotion();
}

export function dur(animations: boolean, ms: number): number {
  return motionOn(animations) ? ms : 0;
}
