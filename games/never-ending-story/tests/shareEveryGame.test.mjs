// Unit tests for the standard result-share helpers and the feature-flag gate.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input, platform: 'neutral' });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}

const share = await load('src/modules/share/resultShare.ts');
const hook = await load('src/modules/minigame-core/shareHook.ts');

const en = {
  'share.result.withStars': 'I got {stars}★ in {game}',
  'share.result.cleared': 'I cleared {game}',
  'share.result.theme': ' ({theme})',
  'share.result.invite': 'Come play Never Ending Story with me!',
};
function t(key, vars = {}) {
  return (en[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}

assert.equal(share.formatShareTime(125000), '02:05');
assert.equal(share.shareStat({ gameLabel: 'x', score: 1800 }), '1800');
assert.equal(share.shareStat({ gameLabel: 'x', timeMs: 125000 }), '02:05');
assert.equal(share.shareStat({ gameLabel: 'x', score: 9, timeMs: 1000 }), '9', 'score wins over time');

const text = share.defaultShareText({ gameLabel: 'Crossword', stars: 3, timeMs: 74000, eventTheme: 'Case 01' }, t);
assert.match(text, /I got 3★ in Crossword \(Case 01\) \(01:14\)/);
assert.match(text, /Come play Never Ending Story with me!/);

assert.equal(
  share.defaultShareText({ gameLabel: 'River Crossing', stars: 2 }, t),
  'I got 2★ in River Crossing. Come play Never Ending Story with me!',
);
assert.equal(
  share.defaultShareText({ gameLabel: 'Books', customText: '  My custom line  ' }, t),
  'My custom line',
);
assert.match(share.defaultShareText({ gameLabel: 'Slide' }, t), /^I cleared Slide\./);

assert.equal(
  share.withInviteParam('https://games.itio.space/never/r/H7K3P2', 'ABCD2345'),
  'https://games.itio.space/never/r/H7K3P2?invite=ABCD2345',
);
assert.equal(
  share.withInviteParam('https://games.itio.space/never/r/H7K3P2?invite=OLDCODE', 'ABCD2345'),
  'https://games.itio.space/never/r/H7K3P2?invite=ABCD2345',
);
assert.equal(share.withInviteParam('https://games.itio.space/never/', null), 'https://games.itio.space/never/');
assert.equal(
  share.withInviteParam('/never/?foo=1#/play/piano', 'ABCD2345'),
  '/never/?foo=1&invite=ABCD2345#/play/piano',
);

assert.equal(
  share.lineShareUrl('https://games.itio.space/never/?invite=ABCD2345'),
  'https://social-plugins.line.me/lineit/share?url=' + encodeURIComponent('https://games.itio.space/never/?invite=ABCD2345'),
);

assert.equal(share.labSafePlayHash(true, '#/play/connecting-star'), '#/');
assert.equal(share.labSafePlayHash(false, '#/play/piano'), '#/play/piano');
assert.equal(share.appHomeUrl('https://games.itio.space', '/never/'), 'https://games.itio.space/never/');

assert.equal(hook.SHARE_EVERY_GAME_FLAG, 'feature:share-every-game');
assert.equal(hook.shouldAutoShare(true, true, true), false, 'existing onShare wins: no auto button');
assert.equal(hook.shouldAutoShare(false, false, true), false, 'flag off for players');
assert.equal(hook.shouldAutoShare(false, true, false), false, 'no handler yet');
assert.equal(hook.shouldAutoShare(false, true, true), true, 'flag on + handler shows the standard button');

console.log('shareEveryGame.test.mjs ok');

// Meawdoku result share -> Challenge link to the same difficulty and board (nes-meawdoku-share-challenge-link).
{
  const setting = (variant, level) => ({ schema: 1, module: 'meawdoku', moduleVersion: '0.1.2', variant, level });
  assert.equal(
    share.meawdokuChallengeHash({ module: 'meawdoku', isLab: true, setting: setting('easy', '21'), score: 1234.4, timeMs: 95_400, stars: 3 }),
    '#/challenge/meawdoku/easy/21?score=1234&time=95&stars=3',
    'easy board 21 challenge hash carries score, time and stars',
  );
  assert.equal(share.meawdokuChallengeHash({ module: 'meawdoku', setting: setting('normal', '7') }), '#/challenge/meawdoku/normal/7');
  assert.equal(share.meawdokuChallengeHash({ module: 'meawdoku', difficulty: 'hard', setting: { level: '3' } }), '#/challenge/meawdoku/hard/3', 'difficulty falls back to the payload field');
  assert.equal(share.meawdokuChallengeHash({ module: 'meawdoku', setting: setting('medium', '3') }), null, 'unknown difficulty');
  assert.equal(share.meawdokuChallengeHash({ module: 'meawdoku', setting: setting('easy', '0') }), null, 'board 0 is the lesson, not a challenge');
  assert.equal(share.meawdokuChallengeHash({ module: 'meawdoku' }), null, 'no setting: no challenge link');
  assert.equal(share.meawdokuChallengeHash({ module: 'sudoku', setting: { module: 'sudoku', variant: 'easy', level: '2' } }), null, 'other lab games keep the invite fallback');
  const url = share.meawdokuChallengeUrl('https://games.itio.space', '/never', '#/challenge/meawdoku/easy/21?score=10');
  assert.equal(url, 'https://games.itio.space/never/#/challenge/meawdoku/easy/21?score=10');
  assert.equal(share.withInviteParam(url, 'U382V5C9'), 'https://games.itio.space/never/?invite=U382V5C9#/challenge/meawdoku/easy/21?score=10', 'invite code stays in the query, challenge stays in the hash');
  const client = (await import('node:fs')).readFileSync(new URL('../src/modules/share/client.ts', import.meta.url), 'utf8');
  assert.match(client, /const meawdoku = meawdokuChallengeHash\(payload\);\s*\n\s*if \(meawdoku\) url = meawdokuChallengeUrl/, 'openResultShare uses the Meawdoku challenge link');
  console.log('meawdoku challenge share link ok');
}
