/** Public entry of the `connecting-star` lab module (tags.isLab). The view loads through lab.ts. */
export {
  BOARD, DIFFICULTIES, GAME_ID, buildBoard, checkLines, drawLine, edgeKey, eulerTrail, hasEulerPath, hintFor, nearestStar, oddVertices, onTrackLength, puzzleErrors, starResult, starsForHints, startStroke, strokeLines, themeErrors, undoStroke, wrongLines,
  type Board, type Check, type Difficulty, type DifficultyRule, type Puzzle, type StarResult, type Stroke, type StrokeMove, type StarTheme, type StoryReveal,
} from './puzzle';
export { PUZZLES, STAR_THEMES, puzzleById, starTheme } from './themes';
export { default as ConnectingStarStage } from './ConnectingStarStage.svelte';
