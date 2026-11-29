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

const room = codes.newRoomCode();
const room2 = codes.newRoomCode();
assert.equal(room.length, 6);
assert.notEqual(room, room2);
assert.ok(codes.ROOM_RE.test(room));
assert.equal(codes.normalizeRoomCode(room.toLowerCase()), room);
assert.equal(codes.normalizeRoomCode(` ${room[0]}-${room.slice(1)} `), room);
assert.equal(codes.normalizeRoomCode('H7K3P2'), 'H7K3P2');
for (const bad of ['0ABCDE', 'OABCDE', '1ABCDE', 'IABCDE', 'LABCDE', 'ABCDE', 'ABCDEFG', 'bad']) {
  assert.equal(codes.normalizeRoomCode(bad), null, bad);
}
assert.equal(codes.normalizeAnyCode(room), room);
assert.equal(codes.normalizeAnyCode(a), a);
assert.equal(codes.normalizeAnyCode('bad'), null);

const { qrSvg } = await load('src/modules/share/qr.ts');
const svg = qrSvg('https://games.itio.space/never/r/H7K3P2', { module: 1, border: 0 });
assert.match(svg, /^<svg /);
assert.match(svg, /viewBox="0 0 (\d+) \1"/);
const { encode } = await load('src/modules/share/vendor/uqr.mjs');
const qr = encode('https://games.itio.space/never/r/H7K3P2', { ecc: 'M', border: 0 });
assert.ok(qr.size >= 21);
function finder(data, ox, oy) {
  const pat = [0b1111111, 0b1000001, 0b1011101, 0b1011101, 0b1011101, 0b1000001, 0b1111111];
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 7; x++) {
      const want = ((pat[y] >> (6 - x)) & 1) === 1;
      assert.equal(!!data[oy + y][ox + x], want, `finder ${ox},${oy} @${x},${y}`);
    }
  }
}
finder(qr.data, 0, 0);
finder(qr.data, qr.size - 7, 0);
finder(qr.data, 0, qr.size - 7);

console.log('share.test.mjs ok');
