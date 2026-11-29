import './share';
/** Public entry of the `typist` module. Other code imports from here only. */
import { defineMinigame } from '../minigame-core/framework';
import { readBests } from '../minigame-core/result';

export const typistGame = defineMinigame({
  id: 'typist',
  kind: 'minigame',
  modes: ['practice'],
});
export { default as TypistGame } from './TypistGame.svelte';
export { TYPIST_DIFFICULTIES, TYPIST_RULESETS, TYPIST_VERSION, typistRuleset, type TypistDifficulty, type TypistRuleset } from './ruleset.ts';
export { buildQuoteCard, cardForDrill, type QuoteCard } from './quote.ts';
export { findPortrait, type PortraitEntry } from './portrait.ts';
export { pickStockPhoto, stockCategoryKey, stockPhotosFor, type StockPhoto } from './stock.ts';
export { TYPIST_QUOTES_URL, TYPIST_SOURCES, parseTypist, type Lesson, type LessonSource } from './sources/index.ts';
export { pickRandomDrill, allDrills, type LessonDrill } from './shuffle.ts';

/** Stars earned on typist drills, for the practice card. Max is unknown until the course file loads, so only earned stars are shown. */
export function readTypistStars(): { stars: number } {
  const bests = readBests();
  let stars = 0;
  for (const [key, row] of Object.entries(bests)) {
    if (key.startsWith('typist-')) stars += row?.stars ?? 0;
  }
  return { stars };
}
