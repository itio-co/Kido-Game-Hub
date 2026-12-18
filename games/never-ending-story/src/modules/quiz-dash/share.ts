/**
 * Async challenge share adapter for Quiz Dash (GAME-0012 §11.4).
 * Shares deck + difficulty + profile + exact seed so friends play the exact same question order.
 */
import manifest from './module.json';
import { registerShareAdapter, type ShareSettingV1 } from '../share/contract';

let last: ShareSettingV1 | null = null;

export function quizDashShareSetting(): ShareSettingV1 | null {
  return last;
}

export function rememberQuizDashShare(opts: {
  deckId: string;
  difficulty: string;
  profileId: string;
  seed: number;
}): ShareSettingV1 {
  const next: ShareSettingV1 = {
    schema: 1,
    module: 'quiz-dash',
    moduleVersion: manifest.version,
    ruleset: '1',
    variant: opts.profileId,
    level: opts.difficulty,
    contentId: opts.deckId,
    seed: opts.seed,
  };
  last = next;
  return next;
}

export function clearQuizDashShare(): void {
  last = null;
}

registerShareAdapter({
  module: 'quiz-dash',
  getShareSetting: quizDashShareSetting,
  replaySetting: () => ({ ok: true }),
  playHash: (setting) => {
    const q = new URLSearchParams();
    if (setting.contentId) q.set('deck', setting.contentId);
    if (setting.level) q.set('diff', setting.level);
    if (setting.variant) q.set('profile', setting.variant);
    if (setting.seed) q.set('seed', String(setting.seed));
    return `#/play/quiz-dash?${q.toString()}`;
  },
});
