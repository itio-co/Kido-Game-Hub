/** Public entry of the `river-crossing` lab module (tags.isLab). The view loads through lab.ts. */
export {
  GAME_ID, MODES, cargoWeight, countTrips, cross, crossingResult, hintFor, initState, itemWeight, levelErrors, load, minLoads, minTrips, nextPack, overload, solved, starsFor, themeErrors, thresholds, unload, unloadToFit,
  type Cross, type CrossingResult, type Hint, type Level, type Mode, type Overload, type RiverTheme, type Side, type State, type StoryReveal,
} from './crossing';
export { LEVELS, RIVER_THEMES, levelById, riverTheme } from './themes';
export { default as RiverCrossingStage } from './RiverCrossingStage.svelte';
export { RIVER_HOWTO, RIVER_HOWTO_LEVELS } from './howto.ts';
