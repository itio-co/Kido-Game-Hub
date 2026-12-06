/** Star rule of Color Paths: the shared hint rule (3 with no hint, 2 with one, 1 with more) plus "cover every cell" for the 3rd star on `fill` levels. God can tune it on the Star rules page. */
import { HINT_STAR_RULE, registerStarRule } from '../star-rules/api.ts';

export const colorPathsStars = registerStarRule('color-paths', {
  ...HINT_STAR_RULE,
  fallback: 'hints',
  flags: [{ id: 'fullCover', label: { th: 'ปูเต็มทุกช่อง', en: 'Cover every cell' } }],
  defaults: { metrics: { hints: { three: 0, two: 1 } }, flags: ['fullCover'] },
  label: { th: 'ทางใครทางมัน (แล็บ)', en: 'Color Paths (lab)' },
});
