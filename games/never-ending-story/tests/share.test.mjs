// Unit tests for share codes, crawler UA, setting parse, name opt-out, and board ranking.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input, platform: 'neutral' });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}

const codes = await load('src/modules/share/codes.ts');
const crawlers = await load('src/modules/share/crawlers.ts');
const contract = await load('src/modules/share/contract.ts');

const a = codes.newShareCode();
const b = codes.newShareCode();
assert.equal(a.length, 10);
assert.notEqual(a, b);
assert.equal(codes.normalizeShareCode(a.toLowerCase()), a);
assert.equal(codes.normalizeShareCode('bad'), null);
assert.ok(codes.CODE_RE.test(a));

assert.equal(crawlers.isCrawlerUa('facebookexternalhit/1.1'), true);
assert.equal(crawlers.isCrawlerUa('Line/14.0.0'), true);
assert.equal(crawlers.isCrawlerUa('Twitterbot/1.0'), true);
assert.equal(crawlers.isCrawlerUa('Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile'), false);
assert.equal(crawlers.isCrawlerUa(''), false);

const ok = contract.parseShareSetting({
  schema: 1, module: 'typist', moduleVersion: '1.1.0', variant: 'quotes', level: 'normal', contentId: 'a/b', seed: 42,
});
assert.equal(ok.module, 'typist');
assert.equal(contract.parseShareSetting({ schema: 2, module: 'typist', moduleVersion: '1', variant: 'x', level: 'y' }), null);
assert.equal(contract.parseShareSetting({ schema: 1, module: '', moduleVersion: '1', variant: 'x', level: 'y' }), null);

assert.equal(contract.displayShareName('หลัน', false), 'หลัน');
assert.equal(contract.displayShareName('หลัน', true), 'ผู้เล่น NES');
assert.equal(contract.displayShareName('  ', 0), 'ผู้เล่น NES');
assert.equal(contract.displayShareName('', 1), 'ผู้เล่น NES');

const seed = contract.seedFromContent('lesson/drill');
assert.ok(seed >= 1 && seed < 2 ** 31);
assert.equal(contract.seedFromContent('lesson/drill'), seed);

console.log('share.test.mjs ok');
