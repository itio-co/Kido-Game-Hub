// Sticker album (nes-sticker-album-list-view; item-box 1.3.0 + list-view 0.1.0) in a phone portrait browser:
// God with `feature:sticker-album` sees one album slot instead of the stickers, the album groups them by collection
// with owned/total, grid/list view switches and is remembered, detail -> back -> album -> back -> bag. A player
// (no flag) still sees the old grid with every sticker. API is aborted. Not in `npm test` (needs a browser):
//   npm run build && SHOTS=/workspace/nes-shots-sticker-album node tests/stickerAlbum.e2e.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const DIST = new URL('../dist/', import.meta.url).pathname;
assert.ok(existsSync(join(DIST, 'index.html')), 'run `npm run build` first');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json' };
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/never/api/')) { res.writeHead(503); return res.end('down'); }
  let rel = decodeURIComponent(url.pathname.replace(/^\/never\//, ''));
  if (!rel || rel.endsWith('/')) rel += 'index.html';
  const file = join(DIST, rel);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/never/`;

const STICKERS = ['cs-cat', 'cs-bird', 'cs-fish', 'cs-teapot', 'cs-aries', 'cs-leo', 'cs-virgo', 'cs-pisces', 'cs-libra', 'fan-sticker'];
const STORAGE = ['album-photo', ...STICKERS];

function seed() {
  return JSON.stringify({
    version: 1,
    player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
    knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
    caseState: { facts: {} },
    flow: {
      evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
      difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], storage: STORAGE,
      nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, screen: 'player-room', history: [], context: 'hub' },
    },
  });
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });
const errors = [];

async function open({ god }) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', locale: 'th-TH' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', (route) => route.abort());
  await page.addInitScript(([s, g]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    if (g) localStorage.setItem('nesg.godAccess.v1', JSON.stringify({ role: 'god', actions: ['admin:access', 'feature:sticker-album'] }));
    sessionStorage.setItem('seeded', '1');
  }, [seed(), god]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="room-bag-btn"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(500);
  await page.locator('[data-testid="room-bag-btn"]').click();
  await page.locator('[data-testid="room-bag-panel"]').waitFor({ timeout: 5000 });
  await page.waitForTimeout(300);
  return { ctx, page };
}
const shot = (page, name) => SHOTS && page.screenshot({ path: join(SHOTS, `${name}.png`) });
const noOverflow = async (page) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no horizontal overflow');

// 1. Player (flag off): the old grid, every sticker in its own slot, no album slot.
{
  const { ctx, page } = await open({ god: false });
  assert.equal(await page.locator('[data-testid="item-slot-sticker-album"]').count(), 0, 'player: no album slot');
  for (const id of STORAGE) assert.equal(await page.locator(`[data-testid="item-slot-${id}"]`).count(), 1, `player: ${id} in the grid`);
  await shot(page, '01-player-old-item-box');
  await ctx.close();
}

// 2. God (flag on): one album slot ×10, other items stay.
{
  const { ctx, page } = await open({ god: true });
  const panel = page.locator('[data-testid="room-bag-panel"]');
  assert.equal(await panel.locator('[data-testid="item-slot-sticker-album"]').count(), 1, 'god: album slot');
  assert.equal((await page.locator('[data-testid="sticker-album-count"]').innerText()).trim(), '×10');
  assert.equal(await panel.locator('[data-testid="item-slot-album-photo"]').count(), 1, 'non-sticker stays in the grid');
  assert.equal(await panel.locator('[data-testid="item-slot-cs-cat"]').count(), 0, 'stickers left the grid');
  await shot(page, '02-god-item-box-album-slot');

  // 3. Album, grid view (default): groups by collection in registration order, owned/total.
  await page.locator('[data-testid="item-slot-sticker-album"]').click();
  await page.locator('[data-testid="sticker-album-page"]').waitFor();
  const heads = await page.locator('.lv-head').allInnerTexts();
  assert.deepEqual(heads.map((h) => h.replace(/\s+/g, ' ').trim()), ['สติกเกอร์ลับ 1/1', 'กลุ่มดาวสัตว์และสิ่งของ 4/7', 'กลุ่มดาวจักรราศี 5/12']);
  assert.equal(await page.locator('[data-testid="sticker-album"]').getAttribute('data-view'), 'grid');
  await noOverflow(page);
  await shot(page, '03-god-album-grid');

  // 4. List view, then detail and back (one level at a time).
  await page.locator('[data-testid="sticker-album-mode-list"]').click();
  assert.equal(await page.locator('[data-testid="sticker-album"]').getAttribute('data-view'), 'list');
  assert.equal(await page.locator('[data-testid="album-row-cs-leo"]').count(), 1);
  await noOverflow(page);
  const listText = await page.locator('[data-testid="sticker-album-page"]').innerText();
  assert.ok(!listText.includes('ได้สติกเกอร์'), 'album titles have no "ได้สติกเกอร์" prefix');
  assert.ok(listText.includes('กลุ่มดาวแมว'), 'album shows the sticker name itself');
  await shot(page, '04-god-album-list');
  await page.locator('[data-testid="album-row-fan-sticker"]').click();
  await page.locator('.item-detail').waitFor();
  await shot(page, '05-god-album-detail');
  await page.goBack();
  await page.locator('[data-testid="sticker-album-page"]').waitFor();
  assert.equal(await page.locator('[data-testid="room-bag-panel"]').count(), 1, 'back from detail returns to the album');
  await page.locator('[data-testid="sticker-album-back"]').click();
  await page.locator('[data-testid="item-slot-sticker-album"]').waitFor();
  assert.equal(await page.locator('[data-testid="room-bag-panel"]').count(), 1, 'album back returns to the bag');

  // 5. The list choice is remembered.
  await page.locator('[data-testid="item-slot-sticker-album"]').click();
  assert.equal(await page.locator('[data-testid="sticker-album"]').getAttribute('data-view'), 'list', 'view remembered');
  await ctx.close();
}

assert.deepEqual(errors, [], 'no page errors');
await browser.close();
server.close();
console.log('stickerAlbum.e2e: ok');
