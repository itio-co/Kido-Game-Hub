/**
 * Star rule of Stir-Fry with Grandma: 3 = progress 100 and score >= three; 2 = progress 100 or score >= two; else 1.
 * The "or" is not the 3/2/1 threshold shape of star-rules, so this uses the generic rules module (God edits it on the Rules page).
 * Defaults are the stirfry pack's own star params (`stirfry/ruleset.json` params.stars, same in every pack version; a test keeps them equal),
 * so stars do not change until God sets a rule. Not imported here: ruleset.ts reads module.json, which the plain-node tests cannot load.
 */
import { registerRuleSet, evaluateRuleSet } from '../rules/registry.ts';

export const STIRFRY_STARS_ID = 'stars:stirfry-grandma';
const SCOPES = ['easy', 'normal', 'hard'] as const;
const starLabel = (n: number | string | boolean, locale: 'th' | 'en') => (locale === 'th' ? `${n} ดาว` : `${n} star${n === 1 ? '' : 's'}`);
export const STIRFRY_PACK_STARS = { two: 900, three: 1400 } as const;
const thresholds = (): { two: number; three: number } => STIRFRY_PACK_STARS;

registerRuleSet({
  id: STIRFRY_STARS_ID,
  outcomes: [1, 2, 3],
  outcomeLabel: starLabel,
  scopes: SCOPES,
  label: { th: 'ผัดผักกับยาย (แล็บ)', en: 'Stir-fry with Grandma (lab)' },
  metrics: [
    { id: 'score', type: 'number', better: 'higher', integer: true, min: 0, max: 100000, label: { th: 'คะแนน', en: 'Score' } },
    { id: 'progress', type: 'number', better: 'higher', integer: true, min: 0, max: 100, label: { th: 'ความคืบหน้า', en: 'Progress' }, unit: { th: '%', en: '%' } },
  ],
  defaults: () => {
    const { two, three } = thresholds();
    return {
      rules: [
        { when: { all: [{ metric: 'progress', op: '>=', value: 100 }, { metric: 'score', op: '>=', value: three }] }, then: 3 },
        { when: { any: [{ metric: 'progress', op: '>=', value: 100 }, { metric: 'score', op: '>=', value: two }] }, then: 2 },
      ],
      otherwise: 1,
    };
  },
});

/** Stars for a finished run (default = the pack's own rule). */
export const stirfryStars = (score: number, progress: number, difficulty?: string | null): 1 | 2 | 3 =>
  evaluateRuleSet<1 | 2 | 3>(STIRFRY_STARS_ID, { score, progress }, difficulty);
