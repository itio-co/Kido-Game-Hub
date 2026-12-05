/** Public entry of the `connecting-star` lab module (tags.isLab). The view loads through lab.ts. */
export {
  BOARD, DIFFICULTIES, GAME_ID, addLine, buildBoard, checkLines, edgeKey, hintFor, nearestStar, puzzleErrors, removeLine, starResult, starsForHints, themeErrors, undoLine,
  type Board, type Check, type Difficulty, type DifficultyRule, type Puzzle, type StarResult, type StarTheme, type StoryReveal,
} from './puzzle';
export { PUZZLES, STAR_THEMES, puzzleById, starTheme } from './themes';
export { default as ConnectingStarStage } from './ConnectingStarStage.svelte';
