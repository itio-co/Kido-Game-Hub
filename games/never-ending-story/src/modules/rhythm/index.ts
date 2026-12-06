/** Public entry of the `rhythm` mechanism (white-label tap-on-the-beat engine). */
import { defineMinigame } from '../minigame-core/framework';

export const rhythmGame = defineMinigame({
  id: 'rhythm',
  kind: 'engine',
  modes: ['practice', 'challenge'],
});
export { default as RhythmGame } from './RhythmGame.svelte';
export { DEFAULT_PARAMS, type Judgement, type RhythmPack, type RhythmParams, type RhythmStory, type RhythmStoryResult, type StageProps } from './types';
export { rhythmRuleset, RHYTHM_RULESETS, RHYTHM_VERSION, type RhythmRuleset, type RhythmScoring } from './ruleset';
export { buildChart, chartId, newChartSeed, paramsFor, parseRhythmHash, rhythmHash, RHYTHM_DIFFICULTIES, type RhythmDifficulty } from './chart';
export { applyPackBest, bestFor, clearRun, defaultRun, parsePackBests, readRun, recordBest, starsFor, writeRun, type RhythmBests, type RhythmRun } from './store';
export { mashPhase, mashBand, tapAction, ringLeft, tapGain, type MashBand, type MashPhase, type RhythmMash } from './mash';
export { mapHitRim, ringRadius, approachP, approachOpacity, FADE_BEATS, HIT_STROKE_PX, HIT_INSET, type RimPx } from './metro';
export { playBlip, playNoise, resumeClick } from './click';
