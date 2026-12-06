/** Star rule of Connecting Star: stars from hints (the shared hint rule, 0 → 3, 1 → 2, more → 1), settable per difficulty. */
import { HINT_STAR_RULE, registerStarRule } from '../star-rules/api.ts';

export const connectingStarStars = registerStarRule('connecting-star', {
  ...HINT_STAR_RULE,
  fallback: 'hints',
  scopes: ['easy', 'normal', 'hard'],
  label: { th: 'โยงดาว (แล็บ)', en: 'Connecting Star (lab)' },
});
