/** Public entry of the sudoku lab module (tags.isLab). The view loads through lab.ts. */
export { CLASSIC, boxVariant, conflicts, gridString, parseGrid, peersOf, variantErrors, type Grid, type Unit, type Variant } from './engine.ts';
export { countSolutions, solveRandom } from './solver.ts';
export { TECHNIQUES, TIER_OF, grade, nextHint, solveLogically, type Hint, type Technique, type Tier } from './logic.ts';
export { DIFFICULTIES, TARGETS, boardSeed, generate, type Difficulty, type Puzzle } from './generator.ts';
export { labPuzzle } from './boards.ts';
export { acceptHint, erase, highlights, hintsLeft, input, newRun, runFacts, select, showHint, tick, togglePencil, undo, type Run } from './game.ts';
export { SUDOKU_PROFILE_FIELDS, settingsFor, sudokuProfiles, type SudokuSettings } from './profiles.ts';
export { scoreFor, starsFor, sudokuScore, sudokuStars } from './ruleSets.ts';
export { GAME_ID, finishRun, onSudokuEvent, type SudokuEvent } from './events.ts';
export { VARIANTS, variantById } from './variants.ts';
export { default as SudokuStage } from './SudokuStage.svelte';
