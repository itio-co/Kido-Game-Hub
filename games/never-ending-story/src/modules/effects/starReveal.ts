/**
 * starReveal: earned win-dialog stars pop in one after another (1st → 2nd → 3rd)
 * with a soft spring overshoot and a tiny wiggle.
 */
import { animate, stagger } from 'motion';
import { NOOP_HANDLE, groupHandle, motionAllowed, resolveTargets, type EffectHandle, type Targets } from './motionPref.ts';

export interface StarRevealOptions {
  root?: ParentNode | null;
  disabled?: boolean;
  /** Seconds between stars. Default 0.22. */
  each?: number;
  /** Seconds before the first star. Default 0.12. */
  startDelay?: number;
  /** Only animate elements matching this selector (e.g. earned `.on` stars). */
  earnedSelector?: string;
}

export function starReveal(targets: Targets, options: StarRevealOptions = {}): EffectHandle {
  let els = resolveTargets(targets, options.root);
  if (options.earnedSelector) els = els.filter((el) => el.matches(options.earnedSelector!));
  if (!els.length || !motionAllowed(options.disabled)) return NOOP_HANDLE;
  for (const el of els) el.style.display = el.style.display || 'inline-block';
  const controls = [animate(
    els,
    { scale: [0, 1.35, 0.9, 1.08, 1], rotate: [-25, 10, -4, 0], opacity: [0, 1, 1, 1] },
    {
      delay: stagger(options.each ?? 0.22, { startDelay: options.startDelay ?? 0.12 }),
      type: 'spring',
      duration: 0.62,
      bounce: 0.45,
    },
  )];
  return groupHandle(controls, () => {
    for (const el of els) {
      el.style.removeProperty('transform');
      el.style.removeProperty('scale');
      el.style.removeProperty('rotate');
      el.style.removeProperty('opacity');
    }
  });
}
