import manifest from './module.json';
import { currentRuleset } from '../../lib/rulesetCatalog';
import { registerShareAdapter, seedFromContent, type ShareSettingV1 } from '../share/contract';
import { TYPIST_DIFFICULTIES, type TypistDifficulty } from './ruleset';

let last: ShareSettingV1 | null = null;

export function typistShareSetting(): ShareSettingV1 | null { return last; }

export function rememberTypistShare(opts: { variant: string; level: TypistDifficulty; lessonId: string; drillId: string }): ShareSettingV1 {
  const contentId = `${opts.lessonId}/${opts.drillId}`;
  last = {
    schema: 1,
    module: 'typist',
    moduleVersion: manifest.version,
    ruleset: currentRuleset('typist'),
    variant: opts.variant,
    level: opts.level,
    contentId,
    seed: seedFromContent(contentId),
  };
  return last;
}

registerShareAdapter({
  module: 'typist',
  getShareSetting: typistShareSetting,
  replaySetting: () => ({ ok: true }),
  playHash: () => '#/play/typist',
});

export { TYPIST_DIFFICULTIES };
