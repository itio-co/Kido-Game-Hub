/**
 * God settings of Connecting Star (module `settings`, key `lab:connecting-star`): the non-star example of the generic settings form.
 * Defaults are what the game did before (3 hint steps, start on easy), so nothing changes until God saves something.
 * Labels are locale keys (connecting-star locales).
 */
import { registerSettings } from '../settings/registry.ts';
import { DIFFICULTIES, type Difficulty } from './puzzle.ts';

export const CONNECTING_STAR_SETTINGS = { maxHints: 3, startDifficulty: 'easy' as Difficulty };

export const connectingStarSettings = registerSettings<{ maxHints: number; startDifficulty: Difficulty }>({
  ns: 'lab', id: 'connecting-star', group: 'lab', label: 'connectingStar.cfg.title',
  fields: [
    { id: 'maxHints', type: 'number', min: 0, max: 3, step: 1, integer: true, label: 'connectingStar.cfg.maxHints', unit: 'connectingStar.cfg.steps', help: 'connectingStar.cfg.maxHintsHelp' },
    { id: 'startDifficulty', type: 'enum', options: DIFFICULTIES.map((d) => ({ value: d, label: `connectingStar.diff.${d}` })), label: 'connectingStar.cfg.startDifficulty' },
  ],
  defaults: { ...CONNECTING_STAR_SETTINGS },
});
