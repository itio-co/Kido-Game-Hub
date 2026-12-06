/** Star rule of Squirrel Go Nuts: the shared hint rule (GDP-0004 §5: no timer, no step cap). God can tune it on the Star rules page. */
import { HINT_STAR_RULE, registerStarRule } from '../star-rules/api.ts';

export const nutsStars = registerStarRule('squirrel-go-nuts', {
  ...HINT_STAR_RULE,
  fallback: 'hints',
  label: { th: 'กระรอกเก็บลูกไม้ (แล็บ)', en: 'Squirrel Go Nuts (lab)' },
});
