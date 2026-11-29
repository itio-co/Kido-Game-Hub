// Player-room contain-fit: `node --experimental-strip-types tests/roomFit.test.mjs`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ART_H, ART_W, containBox, mapRect } from '../src/lib/roomFit.ts';

const room = JSON.parse(readFileSync(new URL('../public/data/player-room.json', import.meta.url), 'utf8'));
const byTitle = Object.fromEntries(room.hotspots.map((h) => [h.title, h.screen]));

const near = (a, b, eps = 0.05) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

// Exact 9:16 fills the frame.
const exact = containBox(390, Math.round((390 * ART_H) / ART_W));
near(exact.left, 0);
near(exact.top, 0);
near(exact.width, 100);
near(exact.height, 100);

const views = [
  [390, 844],
  [391, 1024],
  [360, 800],
  [412, 915],
  [384, 854],
  [844, 390],
  [473, 1024],
];

const mustSee = ['ประตู', 'มุมฝึกเล่น', 'ปฏิทิน', 'ที่เก็บของ', 'เตียง'];

for (const [w, h] of views) {
  const box = containBox(w, h);
  near(box.width * (w / 100) / (box.height * (h / 100)), ART_W / ART_H, 0.002);
  assert.ok(box.left >= -0.001 && box.top >= -0.001, `${w}x${h} box origin`);
  assert.ok(box.left + box.width <= 100.001 && box.top + box.height <= 100.001, `${w}x${h} box fits`);
  for (const title of mustSee) {
    const mapped = mapRect(byTitle[title], box);
    assert.ok(mapped.left >= -0.05, `${title} left clipped at ${w}x${h}: ${mapped.left}`);
    assert.ok(mapped.top >= -0.05, `${title} top clipped at ${w}x${h}: ${mapped.top}`);
    assert.ok(mapped.left + mapped.width <= 100.05, `${title} right clipped at ${w}x${h}: ${mapped.left + mapped.width}`);
    assert.ok(mapped.top + mapped.height <= 100.05, `${title} bottom clipped at ${w}x${h}: ${mapped.top + mapped.height}`);
  }
}

// Tall phone: letterbox top/bottom, full width, door flush with the right edge.
const tall = containBox(391, 1024);
near(tall.left, 0);
assert.ok(tall.top > 5, 'tall phone letterboxes vertically');
near(mapRect(byTitle['ประตู'], tall).left + mapRect(byTitle['ประตู'], tall).width, 100, 0.2);

// Landscape: letterbox sides, full height, table stays in frame.
const land = containBox(844, 390);
near(land.top, 0);
assert.ok(land.left > 20, 'landscape letterboxes horizontally');
const table = mapRect(byTitle['มุมฝึกเล่น'], land);
assert.ok(table.top + table.height < 100, 'chabudai visible in landscape');

// Cover on a tall phone would crop the door; contain must not.
const coverCropEachSide = (() => {
  const viewW = 391, viewH = 1024;
  const scale = Math.max(viewW / ART_W, viewH / ART_H);
  const shownW = ART_W * scale;
  return ((shownW - viewW) / 2) / shownW * 100;
})();
assert.ok(coverCropEachSide > 5, 'sanity: cover would crop the sides');
assert.ok(byTitle['ประตู'].left + byTitle['ประตู'].width > 100 - coverCropEachSide, 'sanity: door sits in the cropped edge');

const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
assert.ok(css.includes('height: 100svh') && css.includes('height: 100dvh'), 'shell uses svh/dvh');
assert.ok(css.includes('--safe-bottom:'), 'safe-bottom token');
assert.ok(css.includes('object-fit: fill'), 'art uses fill inside the contain box');

console.log('ok - room contain-fit keeps door, bed, storage and chabudai on screen');
