/**
 * Pure hint-button fallback (item-bag 0.1.0), theme-agnostic: any minigame with a per-board free hint allowance
 * can decide what its hint button shows and which source the next hint comes from.
 *
 * - free hints left (> 0 or unlimited)  -> 'free'  (unchanged: badge = free hints left)
 * - free hints 0, bag has bulbs         -> 'bag'   (badge = bulbs in the bag; accepting the hint spends 1 bulb)
 * - free hints 0, bag empty             -> 'empty' (disabled, badge 0)
 * - profile disables hints (max 0)      -> 'off'   (button hidden, as before)
 */
export type HintSource = 'free' | 'bag' | 'empty' | 'off';

export type HintButtonState = {
  source: HintSource;
  /** Number on the badge. Infinity = unlimited free hints. */
  badge: number;
  disabled: boolean;
  hidden: boolean;
};

export function hintButtonState(freeLeft: number, maxHints: number | null, bagCount: number): HintButtonState {
  if (maxHints === 0) return { source: 'off', badge: 0, disabled: true, hidden: true };
  if (freeLeft > 0) return { source: 'free', badge: freeLeft, disabled: false, hidden: false };
  const bag = Math.max(0, Math.floor(Number(bagCount) || 0));
  if (bag > 0) return { source: 'bag', badge: bag, disabled: false, hidden: false };
  return { source: 'empty', badge: 0, disabled: true, hidden: false };
}

/**
 * Settings to pass to the game's own showHint / acceptHint when the hint comes from the bag:
 * the free quota is lifted for that one call only (the run still counts the hint in hintsUsed,
 * so score and star rules treat it like any used hint). Free hints keep the original settings.
 */
export function settingsForHint<S extends { maxHints: number | null }>(settings: S, source: HintSource): S {
  return source === 'bag' ? { ...settings, maxHints: null } : settings;
}
