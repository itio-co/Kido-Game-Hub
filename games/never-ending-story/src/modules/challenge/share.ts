import manifest from './module.json';
import { currentRuleset } from '../../lib/rulesetCatalog';
import { registerShareAdapter, type ShareSettingV1 } from '../share/contract';

let last: ShareSettingV1 | null = null;
export function challengeShareSetting(): ShareSettingV1 | null { return last; }

export function rememberChallengeShare(opts: { game: string; level: string; seed: number; ruleset?: string }): ShareSettingV1 {
  last = {
    schema: 1, module: 'challenge', moduleVersion: manifest.version, ruleset: opts.ruleset ?? currentRuleset(opts.game),
    variant: opts.game, level: opts.level, seed: opts.seed,
  };
  return last;
}

registerShareAdapter({
  module: 'challenge',
  getShareSetting: challengeShareSetting,
  replaySetting: () => ({ ok: true }),
  playHash: (s) => `#/challenge/${s.variant}`,
});
