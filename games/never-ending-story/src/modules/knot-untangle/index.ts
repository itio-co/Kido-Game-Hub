/** Public entry of the `knot-untangle` lab module (tags.isLab). The view loads through lab.ts. */
export {
  BOARD, DIFFICULTIES, GAME_ID, PHYS, hangingCrossings, RopeSim, hintFor, hintsLeft, knotResult, levelErrors, polylineCrossings, ropeLengths, scramble, segmentsCross, solvedHangsClear, straightCrossings, themeErrors,
  type Crossings, type Difficulty, type KnotResult, type KnotTheme, type Level, type Pt, type StoryReveal,
} from './knot';
export { KNOT_THEMES, LEVELS, knotTheme, levelById } from './themes';
export { default as KnotUntangleStage } from './KnotUntangleStage.svelte';
