import manifest from './module.json';
import { currentRuleset } from '../../lib/rulesetCatalog';
import { registerShareAdapter, seedFromContent, type ShareSettingV1 } from '../share/contract';

let last: ShareSettingV1 | null = null;
export function pianoShareSetting(): ShareSettingV1 | null { return last; }

export function rememberPianoShare(opts: { song: string; level: string }): ShareSettingV1 {
  last = {
    schema: 1, module: 'piano', moduleVersion: manifest.version, ruleset: currentRuleset('piano'),
    variant: opts.song, level: opts.level, contentId: opts.song, seed: seedFromContent(opts.song),
  };
  return last;
}

export function clearPianoShare(): void { last = null; }

registerShareAdapter({
  module: 'piano',
  getShareSetting: pianoShareSetting,
  replaySetting: () => ({ ok: true }),
  playHash: () => '#/play/piano',
});
