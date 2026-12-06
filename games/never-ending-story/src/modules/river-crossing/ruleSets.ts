/** Star rule of River Crossing (GDP-0003 rev 7): 3 stars at 3 trips or fewer, 2 stars at 4, 1 star from 5. Hints do not count. Settable per level. */
import { registerStarRule } from '../star-rules/api.ts';

/** The code default, also exported by crossing.ts as STAR_ROUNDS. */
export const RIVER_STAR_DEFAULTS = { three: 3, two: 4 } as const;
export const RIVER_LEVELS = ['l1', 'l2', 'l3', 'l4', 'l5'] as const;

export const riverStars = registerStarRule('river-crossing', {
  metrics: [{ id: 'trips', better: 'lower', integer: true, label: { th: 'จำนวนเที่ยว', en: 'Trips' }, unit: { th: 'เที่ยว', en: 'trips' } }],
  defaults: { metrics: { trips: { ...RIVER_STAR_DEFAULTS } } },
  scopes: [...RIVER_LEVELS],
  label: { th: 'ข้ามแม่น้ำ (แล็บ)', en: 'River Crossing (lab)' },
});
