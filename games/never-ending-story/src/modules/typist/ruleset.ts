/** Public ruleset registry for the typist module. Keys must include module.json `version`. */
import meta from './module.json' with { type: 'json' };
import data from './ruleset.json' with { type: 'json' };

export type TypistDifficulty = 'easy' | 'normal' | 'hard';
export const TYPIST_DIFFICULTIES: readonly TypistDifficulty[] = ['easy', 'normal', 'hard'];

export type TypistRules = {
  /** Accuracy needed for the first star (and to count as a win). */
  minAccuracy: number;
  /** Net WPM needed for the second and third star. */
  wpm: [number, number];
  /** Accuracy also needed for the third star. */
  goldAccuracy: number;
  /** Hard mode does not let you erase a typed character. */
  backspace: boolean;
};
export type TypistScoring = { hit: number; comboBonus: number; comboCap: number };
export type TypistRuleset = {
  /** Characters that make one "word" for WPM. */
  wordChars: number;
  difficulties: Record<TypistDifficulty, TypistRules>;
  scoring: TypistScoring;
};

export const TYPIST_RULESETS = data as unknown as Record<string, TypistRuleset>;
export const TYPIST_VERSION = meta.version;
export const typistRuleset = (version: string): TypistRuleset | null => TYPIST_RULESETS[version] ?? null;
