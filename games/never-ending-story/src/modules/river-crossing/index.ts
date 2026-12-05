/** Public entry of the `river-crossing` lab module (tags.isLab). The view loads through lab.ts. */
export {
  GAME_ID, MODES, cross, crossingResult, hintFor, initState, levelErrors, load, minTrips, solved, starsFor, themeErrors, thresholds, unload,
  type Cross, type CrossingResult, type Hint, type Level, type Mode, type RiverTheme, type Side, type State, type StoryReveal,
} from './crossing';
export { LEVELS, RIVER_THEMES, levelById, riverTheme } from './themes';
export { default as RiverCrossingStage } from './RiverCrossingStage.svelte';
