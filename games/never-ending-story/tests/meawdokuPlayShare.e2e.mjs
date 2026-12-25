// Meawdoku in-game Share (Challenge) button (nes-meawdoku-share-challenge-link follow-up).
// Visible in the bottom tool bar during normal play, hidden on the lesson board, shares
// #/challenge/meawdoku/<difficulty>/<board> without score/time/stars.
//   BASE=http://127.0.0.1:4198/ CHROME=/usr/bin/google-chrome-stable node tests/meawdokuPlayShare.e2e.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const seed = JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
    difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
    nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, screen: 'player-room', history: [], context: 'hub' },
  },
});
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function session(viewport, boards) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', locale: 'th-TH' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/god/me')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use', 'feature:share-every-game'] }) });
    return route.abort();
  });
  await page.addInitScript(([s, b]) => {
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.97, y: 0.06 }));
    localStorage.setItem('nes.meawdoku.lab.v1', JSON.stringify({ difficulty: 'hard', profile: '', boards: b }));
  }, [seed, boards]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
  await page.evaluate(() => { window.location.hash = '#/play/meawdoku'; });
  await page.locator('[data-testid="mwd-intro"]').waitFor({ timeout: 20000 });
  return { ctx, page, errors };
}

for (const vp of [{ width: 412, height: 915 }, { width: 390, height: 844 }]) {
  const { ctx, page, errors } = await session(vp, { easy: 1, normal: 1, hard: 3 });
  // Lesson board: no share button.
  await page.locator('[data-testid="mwd-tutorial"]').click();
  await page.locator('[data-testid="mwd-board"]').waitFor();
  assert.equal(await page.locator('[data-testid="mwd-share-board"]').count(), 0, 'no share button on the lesson board');
  await page.evaluate(() => { window.location.hash = '#/'; });
  await page.waitForTimeout(300);
  await page.evaluate(() => { window.location.hash = '#/play/meawdoku'; });
  await page.locator('[data-testid="mwd-intro"]').waitFor({ timeout: 20000 });
  await page.locator('[data-testid="mwd-diff-btn"][data-diff="hard"]').click();
  await page.locator('[data-testid="mwd-start"]').click();
  const stage = page.locator('[data-testid="mwd-stage"]');
  await page.locator('[data-testid="mwd-board"]').waitFor();
  assert.equal(await stage.getAttribute('data-difficulty'), 'hard');
  assert.equal(await stage.getAttribute('data-board'), '3');
  const btn = page.locator('[data-testid="mwd-share-board"]');
  await btn.waitFor();
  assert.equal((await btn.innerText()).trim(), 'แชร์');
  const tools = page.locator('[data-testid="mwd-tools"] button');
  const n = await tools.count();
  const boxes = [];
  for (let i = 0; i < n; i++) {
    const b = await tools.nth(i).boundingBox();
    const txt = (await tools.nth(i).innerText()).trim();
    const wrap = await tools.nth(i).evaluate((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
    boxes.push({ txt, ...b, wrap });
  }
  console.log(vp.width + 'x' + vp.height, JSON.stringify(boxes.map((b) => [b.txt, Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height), b.wrap ? 'WRAP' : 'ok'])));
  for (const b of boxes) {
    assert.ok(!b.wrap, 'tool label fits: ' + b.txt);
    assert.ok(b.height >= 40 && b.width >= 40, 'touch target >= 40: ' + b.txt);
    assert.ok(b.x >= 0 && b.x + b.width <= vp.width + 0.5, 'inside viewport: ' + b.txt);
  }
  const ys = new Set(boxes.map((b) => Math.round(b.y)));
  assert.equal(ys.size, 1, 'tools stay on one row');
  const god = await page.locator('[data-testid="god-float"]').boundingBox();
  const sb = await btn.boundingBox();
  if (god) assert.ok(sb.y >= god.y + god.height || sb.x + sb.width <= god.x || sb.y + sb.height <= god.y, 'share button does not overlap the GOD pill');
  const board = await page.locator('[data-testid="mwd-board"]').boundingBox();
  assert.ok(board.y + board.height <= sb.y + 0.5, 'share button is below the board');
  if (vp.width === 412) await page.screenshot({ path: '/workspace/neg238/shots/play-share-412x915.png' });
  else await page.screenshot({ path: '/workspace/neg238/shots/play-share-390x844.png' });
  await btn.click();
  const urlInput = page.locator('[data-testid="share-url"]');
  await urlInput.waitFor({ timeout: 8000 });
  const shared = await urlInput.inputValue();
  console.log('in-game shared url:', shared);
  const u = new URL(shared);
  assert.equal(u.hash, '#/challenge/meawdoku/hard/3', 'in-game share links to hard board 3 without score/time/stars');
  const text = await page.locator('[data-testid="share-sheet"]').innerText();
  console.log('sheet text:', text.replace(/\s+/g, ' ').slice(0, 200));
  assert.deepEqual(errors, []);
  await ctx.close();
}
await browser.close();
console.log('meawdokuPlayShare.e2e.mjs ok');
