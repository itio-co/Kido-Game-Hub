// Item icons must fit the square placement of a bag slot.
// Portrait kind art (zodiac star 720×1280, star disc 720×1280) used to expand
// the cell to the image's intrinsic ratio. The glyph is a locked square and
// the image is contained inside it: no crop, no stretch, no overflow.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const root = new URL('../', import.meta.url);
const iconSrc = readFileSync(new URL('../src/modules/item/ItemIcon.svelte', import.meta.url), 'utf8');
const style = iconSrc.slice(iconSrc.indexOf('<style>'), iconSrc.indexOf('</style>'));

assert.match(style, /\.glyph\s*\{[^}]*aspect-ratio:\s*1/s, 'the placement is a square');
assert.match(style, /\.glyph\s*\{[^}]*overflow:\s*hidden/s, 'art cannot paint outside the placement');
assert.match(style, /\.item-icon img\s*\{[^}]*position:\s*absolute/s, 'the image is taken out of flow');
assert.match(style, /\.item-icon img\s*\{[^}]*object-fit:\s*contain/s, 'the whole icon is kept, not cropped or stretched');
assert.match(style, /\.item-icon\s*\{[^}]*min-width:\s*0/s, 'the slot width wins over the image');

const chrome = ['/usr/bin/google-chrome-stable', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => existsSync(p));
if (!chrome) {
  console.log('ok item icon fit (css contract; no browser to measure layout)');
  process.exit(0);
}

const img = (file) => new URL(`../public/img/${file}`, import.meta.url).href;
const boxCss = readFileSync(new URL('../src/modules/item-box/ItemBox.svelte', import.meta.url), 'utf8');
const boxStyle = boxCss.slice(boxCss.indexOf('<style>'), boxCss.indexOf('</style>'));

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  body { margin: 0; width: 390px; }
  .phone { width: 390px; padding: 0 14px; }
  .calc { border: 8px solid #6b4428; padding: 12px; }
  ${style}
  ${boxStyle}
</style></head><body>
<div class="phone"><div class="calc"><div class="grid" id="grid">
  <button class="item-icon" id="key"><span class="glyph"><img src="${img('items/star-box-key.png')}" alt=""></span><span class="name">กุญแจ</span></button>
  <button class="item-icon" id="coin"><span class="glyph"><img src="${img('items/streak-coin.png')}" alt=""></span><span class="name">เหรียญ</span></button>
  <button class="item-icon" id="star"><span class="glyph"><img src="${img('case02/08-star-z08.webp')}" alt=""></span><span class="name">ดาวราศี</span></button>
  <button class="item-icon" id="disc"><span class="glyph"><img src="${img('case02/04-star-disc-front.webp')}" alt=""></span><span class="name">แผ่นดาว</span></button>
  <div class="empty-slot" id="empty"></div>
</div></div></div>
</body></html>`;

const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 420, height: 700 }, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: 'networkidle' });
const boxes = await page.evaluate(() => {
  const box = (id) => {
    const el = document.getElementById(id);
    const glyph = el.querySelector('.glyph');
    const image = el.querySelector('img');
    const r = el.getBoundingClientRect();
    const g = glyph ? glyph.getBoundingClientRect() : null;
    const i = image ? image.getBoundingClientRect() : null;
    return {
      w: r.width, h: r.height,
      glyph: g && { w: g.width, h: g.height },
      img: i && { w: i.width, h: i.height },
    };
  };
  return { key: box('key'), coin: box('coin'), star: box('star'), disc: box('disc'), empty: box('empty') };
});
await browser.close();

for (const id of ['key', 'coin', 'star', 'disc']) {
  const g = boxes[id].glyph;
  assert.ok(Math.abs(g.w - g.h) < 1.5, `${id} placement is square (${g.w}×${g.h})`);
  assert.ok(Math.abs(boxes[id].img.w - g.w) < 1.5 && Math.abs(boxes[id].img.h - g.h) < 1.5, `${id} icon fills its placement`);
}
assert.ok(Math.abs(boxes.star.h - boxes.coin.h) < 2, `portrait star stays in the coin's row height (${boxes.star.h} vs ${boxes.coin.h})`);
assert.ok(Math.abs(boxes.disc.h - boxes.coin.h) < 2, `portrait disc stays in the coin's row height (${boxes.disc.h} vs ${boxes.coin.h})`);
assert.ok(boxes.disc.h < 120, `disc slot no longer grows with the 1280px art (${boxes.disc.h})`);
console.log('ok item icon fit', JSON.stringify(boxes));
