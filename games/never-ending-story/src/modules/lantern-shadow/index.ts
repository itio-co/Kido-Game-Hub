/** Public entry of the `lantern-shadow` lab module (tags.isLab). The view loads through lab.ts. */
export {
  BOARD, CENTER, ambiguous, DIFFICULTIES, GAME_ID, SPACING, STEP_DEG, buildLantern, checkPlates, figureDots, figureErrors, hintFor, nextPlate, norm, settle, shadowResult, snapRule, spot, wallKeys,
  starsForHints, stepTurn, symmetric, themeErrors, turned,
  type Check, type Difficulty, type DifficultyRule, type Figure, type HintKind, type Lantern, type LanternTheme, type ShadowResult, type StoryReveal,
} from './puzzle';
export { FIGURES, LANTERN_THEMES, figureById, lanternTheme } from './themes';
export { default as LanternShadowStage } from './LanternShadowStage.svelte';
