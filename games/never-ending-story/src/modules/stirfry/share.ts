import manifest from './module.json';
import { currentRuleset } from '../../lib/rulesetCatalog';
import { registerShareAdapter, type ShareSettingV1 } from '../share/contract';

let last: ShareSettingV1 | null = null;
export function stirfryShareSetting(): ShareSettingV1 | null { return last; }

export function rememberStirfryShare(opts: { level: string; seed: number; ruleset?: string }): ShareSettingV1 {
  last = {
    schema: 1, module: 'stirfry', moduleVersion: manifest.version, ruleset: opts.ruleset ?? currentRuleset('stirfry'),
    variant: 'stirfry', level: opts.level, seed: opts.seed,
  };
  return last;
}

registerShareAdapter({
  module: 'stirfry',
  getShareSetting: stirfryShareSetting,
  replaySetting: () => ({ ok: true }),
  playHash: () => '#/play/stirfry',
});
