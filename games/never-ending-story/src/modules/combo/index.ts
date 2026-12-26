/**
 * combo: central combo engine (decay timer, positive bonus, praise tiers) and a reusable combo badge.
 * Games pass their own config as data; the engine keeps no clock and no theme.
 */
export {
  ARCADE_TIERS,
  newCombo, comboEnabled, comboWindowMs, comboBonusFor, comboTierFor, comboLabelFor,
  comboLeftMs, expireCombo, comboHit, comboBreak, pauseCombo, resumeCombo, comboFraction, comboMultiplier, restoreCombo,
  type ComboTier, type ComboBonus, type ComboConfig, type ComboState,
} from './combo.ts';
export { default as ComboBadge } from './ComboBadge.svelte';
