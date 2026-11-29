import manifest from './module.json';
import { currentRuleset } from '../../lib/rulesetCatalog';
import { registerShareAdapter, seedFromContent, type ShareSettingV1 } from '../share/contract';

let last: ShareSettingV1 | null = null;
export function typingShareSetting(): ShareSettingV1 | null { return last; }

export function rememberTypingShare(opts: { set: string; level: string; exercise: number }): ShareSettingV1 {
  const contentId = `${opts.set}/${opts.exercise}`;
  last = {
    schema: 1, module: 'typing', moduleVersion: manifest.version, ruleset: currentRuleset('typing'),
    variant: opts.set, level: opts.level, contentId, seed: seedFromContent(contentId),
  };
  return last;
}

registerShareAdapter({
  module: 'typing',
  getShareSetting: typingShareSetting,
  replaySetting: () => ({ ok: true }),
  playHash: () => '#/play/typing',
});
