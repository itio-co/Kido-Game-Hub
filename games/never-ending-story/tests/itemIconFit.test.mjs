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
// item-box 1.6.0: the bag grid is the shared grid list control (GridList.svelte).
const boxCss = readFileSync(new URL('../src/modules/item-box/GridList.svelte', import.meta.url), 'utf8');
const boxStyle = boxCss.slice(boxCss.indexOf('<style>') + 7, boxCss.indexOf('</style>'));

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  body { margin: 0; width: 390px; }
  .phone { width: 390px; padding: 0 14px; }
  .calc { border: 8px solid #6b4428; padding: 12px; }
  ${style}
  ${boxStyle}
</style></head><body>
<div class="phone" style="--line: var(--border); --border: #806040; --paper: #eee; --hud: #fff; --ink: #222; --cyan: #367d8d"><div class="calc"><div class="gl" id="grid">
  <button class="gl-slot" id="key"><span class="gl-art"><img src="${img('items/star-box-key.png')}" alt=""></span><span class="gl-name">กุญแจ</span></button>
  <button class="gl-slot" id="coin"><span class="gl-art"><img src="${img('items/streak-coin.png')}" alt=""></span><span class="gl-name">เหรียญ</span></button>
  <button class="gl-slot" id="star"><span class="gl-art"><img src="${img('case02/08-star-z08.webp')}" alt=""></span><span class="gl-name">ดาวราศี</span></button>
  <button class="gl-slot" id="disc"><span class="gl-art"><img src="${img('case02/04-star-disc-front.webp')}" alt=""></span><span class="gl-name">แผ่นดาว</span></button>
  <div class="gl-empty" id="empty"></div>
  <button class="gl-slot locked" id="locked"><span class="gl-art"><img src="${img('items/streak-coin.png')}" alt=""></span><span class="gl-name">???</span></button>
  <button class="gl-slot" id="long"><span class="gl-art"><img src="${img('items/streak-coin.png')}" alt=""></span><span class="gl-badge">rare</span><span class="gl-name">ชื่อไอเทมที่ยาวมากจนต้องขึ้นหลายบรรทัดและถูกตัดด้วยจุดไข่ปลา long item name</span><span class="gl-count">×3</span></button>
  <div class="gl-empty" id="empty-next"></div>
</div></div></div>
</body></html>`;

const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 420, height: 700 }, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: 'networkidle' });
const boxes = await page.evaluate(() => {
  const box = (id) => {
    const el = document.getElementById(id);
    const glyph = el.querySelector('.gl-art');
    const image = el.querySelector('img');
    const r = el.getBoundingClientRect();
    const g = glyph ? glyph.getBoundingClientRect() : null;
    const i = image ? image.getBoundingClientRect() : null;
    const cs = getComputedStyle(el);
    const before = getComputedStyle(el, '::before');
    return {
      w: r.width, h: r.height, top: r.top, bottom: r.bottom,
      bg: cs.backgroundColor, borderColor: cs.borderTopColor, borderStyle: cs.borderTopStyle,
      before: before.content,
      glyph: g && { w: g.width, h: g.height },
      img: i && { w: i.width, h: i.height },
    };
  };
  return { key: box('key'), coin: box('coin'), star: box('star'), disc: box('disc'), empty: box('empty'), locked: box('locked'), long: box('long'), emptyNext: box('empty-next') };
});

const extra = [];
for (const width of [390, 360]) {
  for (const [theme, fs, hud, ink, border] of [
    ['light', '14px', '#fff8e8', '#3b2a3a', '#6b4428'],
    ['dark', '14px', '#18283a', '#f5e6c8', '#c9a45c'],
    ['dark-large', '20px', '#18283a', '#f5e6c8', '#c9a45c'],
  ]) {
    const measured = await page.evaluate(({ width, fs, hud, ink, border }) => {
      document.body.style.width = width + 'px';
      document.querySelector('.phone').style.width = width + 'px';
      const grid = document.getElementById('grid');
      grid.style.setProperty('--fs-sm', fs);
      grid.style.setProperty('--hud', hud);
      grid.style.setProperty('--ink', ink);
      grid.style.setProperty('--cyan', border);
      const empty = getComputedStyle(document.getElementById('empty'));
      const innerWidth = document.getElementById('empty').clientWidth - parseFloat(empty.paddingLeft) - parseFloat(empty.paddingRight);
      return {
        borderStyle: empty.borderTopStyle,
        borderWidth: parseFloat(empty.borderTopWidth),
        innerWidth,
        cells: [...grid.children].map((el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          const label = el.querySelector('.gl-name');
          const ls = label && getComputedStyle(label);
          return {
            id: el.id, w: r.width, h: r.height, top: r.top, bottom: r.bottom,
            bg: cs.backgroundColor, border: cs.borderTopColor, color: ls?.color,
            labelH: label?.getBoundingClientRect().height,
            lineH: ls && parseFloat(ls.lineHeight),
            clamp: ls?.webkitLineClamp,
            clipped: label ? label.scrollHeight > label.clientHeight : false,
            art: (() => { const a = el.querySelector('.gl-art'); if (!a) return null; const b = a.getBoundingClientRect(); return { w: b.width, h: b.height, bottom: b.bottom, top: b.top }; })(),
            labelTop: label?.getBoundingClientRect().top,
          };
        }),
      };
    }, { width, fs, hud, ink, border });
    extra.push({ width, theme, ...measured });
  }
}
await browser.close();

for (const id of ['key', 'coin', 'star', 'disc']) {
  const g = boxes[id].glyph;
  assert.ok(Math.abs(g.w - g.h) < 1.5, `${id} placement is square (${g.w}×${g.h})`);
  assert.ok(Math.abs(boxes[id].img.w - g.w) < 1.5 && Math.abs(boxes[id].img.h - g.h) < 1.5, `${id} icon fills its placement`);
  assert.ok(Math.abs(boxes[id].w - boxes.empty.w) < 0.5, `${id} and empty slots have equal width`);
  assert.ok(Math.abs(boxes[id].h - boxes.empty.h) < 0.5, `${id} and empty slots have equal height (${boxes[id].h} vs ${boxes.empty.h})`);
}
assert.ok(boxes.disc.h < 120, `disc slot no longer grows with the 1280px art (${boxes.disc.h})`);

for (const run of extra) {
  const first = run.cells[0];
  const empty = run.cells.find((c) => c.id === 'empty');
  const name = `${run.width}px ${run.theme}`;
  assert.equal(run.borderStyle, 'dashed', `${name}: empty slots have a dashed border around the whole cell`);
  assert.equal(run.borderWidth, 2);
  const rows = [];
  for (const c of run.cells) {
    assert.ok(Math.abs(c.w - empty.w) < 0.5 && Math.abs(c.h - empty.h) < 0.5,
      `${name}: ${c.id} (${c.w}×${c.h}) equals empty slot (${empty.w}×${empty.h})`);
    if (c.labelH !== undefined) {
      assert.equal(c.bg, first.bg, `${name}: ${c.id} uses the shared slot surface`);
      assert.equal(c.border, first.border, `${name}: ${c.id} uses the shared slot border`);
      assert.equal(c.color, first.color, `${name}: ${c.id} uses the shared readable label colour`);
      assert.equal(c.clamp, '2', `${name}: ${c.id} label clamps to two lines`);
      assert.ok(c.labelH <= c.lineH * 2 + 0.5, `${name}: ${c.id} label is at most two lines`);
      assert.ok(c.art.w > 0 && c.art.h > 0 && c.art.bottom <= c.labelTop + 0.5, `${name}: ${c.id} art stays above its label`);
    }
    if (!rows.length || Math.abs(rows[rows.length - 1].top - c.top) > 0.5) rows.push(c);
  }
  for (let i = 1; i < rows.length; i++) {
    assert.ok(Math.abs(rows[i].top - rows[i - 1].bottom - 6) < 0.5, `${name}: uniform row gap`);
  }
  if (run.width === 360 || run.theme !== 'light') {
    assert.ok(run.cells.find((c) => c.id === 'long').clipped, `${name}: long label is clipped`);
  }
}
console.log('ok item icon fit', JSON.stringify(boxes));
