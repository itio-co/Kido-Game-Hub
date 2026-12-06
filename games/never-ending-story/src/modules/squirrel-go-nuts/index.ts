/** Public entry of the `squirrel-go-nuts` lab module (tags.isLab). The view loads through lab.ts. */
export {
  GAME_ID, HINT_STEPS, adjacent, cellCount, cleared, dragTo, hintFor, kindOf, levelErrors, lineCells, neighbours, nutsResult, parse, shortfall, solve, starsFor, stepInto, tally, themeErrors, tipOf, undo,
  type Hint, type Kind, type Level, type NutsResult, type NutsTheme, type Parsed, type Plan, type Shortfall, type Step, type StepKind, type StoryReveal, type Tally,
} from './nuts';
export { LEVELS, NUTS_THEMES, levelById, nutsTheme } from './themes';
export { default as SquirrelNutsStage } from './SquirrelNutsStage.svelte';
