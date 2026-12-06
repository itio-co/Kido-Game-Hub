/** Public entry of the `color-paths` lab module (tags.isLab). The view loads through lab.ts. */
export {
  COLOR_IDS, GAME_ID, SHAPES, adjacent, coveredCells, dragTo, emptyPaths, endAt, filled, hintFor, joinedColor, joinedCount, levelErrors, lineCells, neighbours, ownerOf, pathsResult, press, solve, solved, starsFor, stepInto, themeErrors,
  type Hint, type Level, type Pair, type Paths, type PathsResult, type PathsTheme, type Shape, type Step, type StepKind, type StoryReveal, type Touch,
} from './paths';
export { LEVELS, PATHS_THEMES, levelById, pathsTheme } from './themes';
export { default as ColorPathsStage } from './ColorPathsStage.svelte';
