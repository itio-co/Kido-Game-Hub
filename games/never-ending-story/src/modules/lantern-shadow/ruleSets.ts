/** Star rule of Lantern Shadow: stars from hints (the shared hint rule, 0 → 3, 1 → 2, more → 1), settable per difficulty. */
import { HINT_STAR_RULE, registerStarRule } from '../star-rules/api.ts';

export const lanternShadowStars = registerStarRule('lantern-shadow', {
  ...HINT_STAR_RULE,
  fallback: 'hints',
  scopes: ['easy', 'normal', 'hard'],
  label: { th: 'เงาโคมไฟ (แล็บ)', en: 'Lantern Shadow (lab)' },
});
