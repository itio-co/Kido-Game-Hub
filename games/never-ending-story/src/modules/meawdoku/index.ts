/** Public entry of the meawdoku lab module (tags.isLab). The view loads through lab.ts. */
export { TUTORIAL_CATS, TUTORIAL_REGIONS, neighbors, placementErrors, regionErrors, touches, type Cats } from './engine.ts';
export { countSolutions } from './solver.ts';
export { TECHNIQUES, TIER_OF, grade, nextHint, solveLogically, type Hint, type Technique, type Tier } from './logic.ts';
export { DIFFICULTIES, SIZE, boardSeed, generate, tutorialPuzzle, type Difficulty, type Puzzle } from './generator.ts';
export { labPuzzle } from './boards.ts';
export { TAP_MS, acceptHint, autoX, clearX, dragX, erase, highlights, hintsLeft, livesLeft, newRun, placeCat, runFacts, select, setMode, showHint, tick, toggleX, undo, type Run } from './game.ts';
export { MEAWDOKU_PROFILE_FIELDS, meawdokuProfiles, settingsFor, type MeawdokuSettings } from './profiles.ts';
export { SCORE_BASE, SCORE_COST, STAR_TIME_SEC, liveScore, meawdokuScore, meawdokuStars, formatScore, scoreBreakdownFor, scoreFor, starsFor, timeBonusFor, timeBonusModeOf, timeBonusTierFor } from './ruleSets.ts';
export { SCORE_BASE, SCORE_COST, STAR_TIME_SEC, liveScore, meawdokuScore, meawdokuStars, scoreFor, starChecklistFor, starConditionsFor, starsFor, type StarCheck, type StarCheckId } from './ruleSets.ts';
export { bestStars, emptyStarBank, parseStarBank, recordBoardStars, starsByDifficulty, starsOfDifficulty, totalStars, type StarBank, type StarRecord } from './starBank.ts';
export { GAME_ID, finishRun, onMeawdokuEvent, type MeawdokuEvent } from './events.ts';
export { preloadSfx, sfxEnabled, sfxPrepared } from './sfx.ts';
export { MOTION, motionOn } from './motion.ts';
export { default as MeawdokuStage } from './MeawdokuStage.svelte';
