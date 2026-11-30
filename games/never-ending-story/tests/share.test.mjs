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


const og = await load('src/modules/share/og.ts');
assert.equal(og.OG_WIDTH, 1200);
assert.equal(og.OG_HEIGHT, 630);
assert.equal(og.OG_SAFE_W, 504);
assert.equal(og.OG_SAFE_X, 348);

const sample = {
  name: 'หลัน',
  stats: { score: 73, timeMs: 45_000 },
  setting: {
    schema: 1, module: 'challenge', moduleVersion: '1.0.0', variant: 'stirfry', level: 'easy',
    params: { locale: 'th' },
  },
};
assert.equal(og.gameLabel('th', sample.setting), 'ผัดกับย่า');
assert.equal(og.diffLabel('th', 'easy'), 'ง่าย');
assert.match(og.ogTitle(sample), /หลันทำได้ 73 คะแนน แน่จริงมาเอาชนะ/);
assert.match(og.ogDescription(sample), /ผัดกับย่า/);
assert.match(og.ogDescription(sample), /ง่าย/);
assert.match(og.ogTitle({ ...sample, hideName: true }), /ผู้เล่นทำได้ 73/);

const bmp = await og.renderOgBitmap(sample);
assert.equal(bmp.width, 1200);
assert.equal(bmp.height, 630);
assert.equal(bmp.pixels.length, 1200 * 630 * 4);

function colorAt(x, y) {
  const i = (y * 1200 + x) * 4;
  return [bmp.pixels[i], bmp.pixels[i + 1], bmp.pixels[i + 2]];
}
function isYellow(c) {
  // Score gold #FFD056 — tight enough to ignore warm highlights in the room art.
  return c[0] > 230 && c[1] > 190 && c[1] < 225 && c[2] > 40 && c[2] < 110;
}
let yx0 = 1200, yx1 = 0, yy0 = 630, yy1 = 0, yellows = 0;
for (let y = 0; y < 630; y++) {
  for (let x = 0; x < 1200; x++) {
    if (!isYellow(colorAt(x, y))) continue;
    yellows += 1;
    if (x < yx0) yx0 = x;
    if (x > yx1) yx1 = x;
    if (y < yy0) yy0 = y;
    if (y > yy1) yy1 = y;
  }
}
assert.ok(yellows > 200, `score pixels ${yellows}`);
assert.ok(yx0 >= og.OG_SAFE_X, `score left ${yx0} outside safe ${og.OG_SAFE_X}`);
assert.ok(yx1 < og.OG_SAFE_X + og.OG_SAFE_W, `score right ${yx1} outside safe`);
// Score should be clearly centered, not hugging the left edge, and sit in the lower type band (not on the face).
assert.ok(yx0 > 400 && yx1 < 800, `score x ${yx0}-${yx1}`);
assert.ok(yy0 > 400 && yy1 < 600, `score y ${yy0}-${yy1}`);

const hidden = await og.renderOgBitmap({ ...sample, hideName: true });
let differ = 0;
for (let i = 0; i < bmp.pixels.length; i += 4) {
  if (bmp.pixels[i] !== hidden.pixels[i] || bmp.pixels[i + 1] !== hidden.pixels[i + 1] || bmp.pixels[i + 2] !== hidden.pixels[i + 2]) differ += 1;
}
assert.ok(differ > 50, 'Thai name should paint different pixels than the anonymous label');

const png = await og.renderOgPng(sample);
assert.deepEqual([...png.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
const w = (png[16] << 24) | (png[17] << 16) | (png[18] << 8) | png[19];
const h = (png[20] << 24) | (png[21] << 16) | (png[22] << 8) | png[23];
assert.equal(w, 1200);
assert.equal(h, 630);

const ogSvg = og.renderOgSvg(sample);
assert.match(ogSvg, /width="1200"/);
assert.match(ogSvg, /height="630"/);
assert.match(ogSvg, /text-anchor="middle"/);
assert.match(ogSvg, /หลันทำได้/);
assert.match(ogSvg, /แน่จริงมาเอาชนะ/);
assert.match(ogSvg, /ผัดกับย่า/);

console.log('share.test.mjs ok');
