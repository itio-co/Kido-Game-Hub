/**
 * Composition config: which effect units a celebration plays.
 * Pure, so games and tests can reason about it without a DOM.
 */
import { motionAllowed } from './motionPref.ts';

export interface CelebrationConfig {
  confetti?: boolean;
  sparkles?: boolean;
  wave?: boolean;
  starReveal?: boolean;
  gridStagger?: boolean;
}

export type CelebrationPreset = 'board' | 'dialog' | 'all' | 'none';

export const CELEBRATION_PRESETS: Record<CelebrationPreset, Required<CelebrationConfig>> = {
  board: { confetti: true, sparkles: true, wave: true, starReveal: false, gridStagger: false },
  dialog: { confetti: false, sparkles: true, wave: false, starReveal: true, gridStagger: false },
  all: { confetti: true, sparkles: true, wave: true, starReveal: true, gridStagger: true },
  none: { confetti: false, sparkles: false, wave: false, starReveal: false, gridStagger: false },
};

/** Merge a preset with overrides; everything is off when motion is disabled or reduced. */
export function resolveCelebration(preset: CelebrationPreset, overrides: CelebrationConfig = {}, disabled = false): Required<CelebrationConfig> {
  const merged = { ...CELEBRATION_PRESETS[preset], ...overrides };
  if (motionAllowed(disabled)) return merged;
  return { ...CELEBRATION_PRESETS.none };
}
