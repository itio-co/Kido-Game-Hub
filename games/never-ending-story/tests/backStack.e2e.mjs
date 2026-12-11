// Back stack (feature:back-stack, nes-back-navigation-stack): the device back and the Back button step ONE level along what the
// player opened. API mocked (nothing reaches a server). Phone 412x915.
//   A room -> B practice list -> C a game (hash screen): back twice = C -> B -> A; the Back button does the same
//   a room window (streak) closes on back and the room stays; the bag item detail closes before the bag does
//   an event run: back goes to the previous scene, not out to the event list
//   flag off (player): no history entry is added
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4173/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-shots-back-stack node tests/backStack.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const FLAG = 'feature:back-stack';
const GOD_ACTIONS = ['god_pet:use', 'lab:view', 'inspect:use', FLAG];

const seed = (nav, bag = ['album-photo']) => JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: true,
    difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag, storage: ['album-photo'],
    nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, ...nav },
  },
});
const ROOM = { screen: 'player-room', history: [], context: 'hub' };

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });
const errors = [];

async function open({ god, nav = ROOM }) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/api/health')) return json({ ok: true });
    if (url.pathname.endsWith('/api/god/me')) return god ? json({ ok: true, role: 'god', via: 'token', actions: GOD_ACTIONS }) : json({ ok: false, error: 'unauthorized' }, 401);
    return route.abort();
  });
  await page.addInitScript(([s, on, acts]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    if (on) localStorage.setItem('nesg.godAccess.v1', JSON.stringify({ role: 'god', actions: acts }));
    sessionStorage.setItem('seeded', '1');
  }, [seed(nav), god, GOD_ACTIONS]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('game-status-bar').waitFor({ timeout: 20000 });
  await page.waitForTimeout(1500);
  return { ctx, page };
}

async function shot(page, name) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, name), type: 'png' });
}
const inRoom = (page) => page.locator('[data-testid="room-bag-btn"]').count().then((n) => n > 0);
const inPractice = (page) => page.locator('.pgrid').count().then((n) => n > 0);
const hash = (page) => page.evaluate(() => location.hash);
const title = async (page) => (await page.getByTestId('game-status-title').innerText()).trim();
const settle = (page) => page.waitForTimeout(1200);
async function until(fn, label) {
  for (let i = 0; i < 40; i += 1) { if (await fn()) return; await new Promise((r) => setTimeout(r, 150)); }
  assert.fail(`timed out: ${label}`);
}

/** A room -> B practice list -> C a game. */
async function walkToC(page) {
  assert.ok(await inRoom(page), 'A: the room');
  await page.getByRole('button', { name: 'มุมฝึกเล่น' }).first().evaluate((el) => el.click());
  await until(() => inPractice(page), 'B: practice list');
  await page.locator('.gcard:not(.off)').first().evaluate((el) => el.click());
  await until(async () => (await hash(page)).startsWith('#/play/'), 'C: a game');
  await settle(page);
}

// 1. A -> B -> C, device back twice
{
  const { ctx, page } = await open({ god: true });
  await shot(page, '01-A-room.png');
  await walkToC(page);
  await shot(page, '03-C-game.png');
  const gameTitle = await title(page);
  await page.goBack();
  await until(() => inPractice(page), 'back 1: C -> B');
  assert.equal(await hash(page), '', 'back 1 left the game route');
  await settle(page);
  await shot(page, '04-back1-B-practice.png');
  await page.goBack();
  await until(() => inRoom(page), 'back 2: B -> A');
  await settle(page);
  await shot(page, '05-back2-A-room.png');
  assert.notEqual(gameTitle, await title(page));
  assert.equal(await page.evaluate(() => location.pathname.length > 0 && !location.href.startsWith('about:')), true, 'still on the game page');
  console.log('ok device back walks C -> B -> A');
  await ctx.close();
}

// 2. the Back button is the same single step
{
  const { ctx, page } = await open({ god: true });
  await walkToC(page);
  await page.getByTestId('game-status-back').click();
  await until(() => inPractice(page), 'button: C -> B');
  await settle(page);
  await page.getByTestId('game-status-back').click();
  await until(() => inRoom(page), 'button: B -> A');
  await settle(page);
  assert.equal(await page.evaluate(() => history.state?.nesBackStack === true), false, 'no sentinel left at the room');
  await shot(page, '06-button-A-room.png');
  console.log('ok Back button walks C -> B -> A');
  await ctx.close();
}

// 3. a room window closes on back, the room stays on the page
{
  const { ctx, page } = await open({ god: true });
  await page.locator('[data-testid="streak-btn"]').click();
  await page.waitForTimeout(800);
  await page.waitForSelector('[data-testid="streak-panel"]');
  await shot(page, '07-window-open.png');
  const href = await page.evaluate(() => location.href);
  await page.goBack();
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => location.href), href, 'back closed the window and stayed on the page');
  assert.ok(await inRoom(page), 'room still there');
  assert.equal(await page.locator('[data-testid="streak-panel"]').count(), 0, 'window closed');
  await shot(page, '08-window-closed.png');
  console.log('ok back closes a room window');
  await ctx.close();
}

// 4. the bag item detail closes before the bag does
{
  const { ctx, page } = await open({ god: true });
  await page.locator('[data-testid="room-bag-btn"]').click();
  await page.waitForSelector('[data-testid="room-bag-panel"]');
  await page.locator('[data-testid="item-slot-album-photo"]').click();
  await page.waitForSelector('[data-testid="item-detail"]');
  await shot(page, '09-bag-detail.png');
  await page.getByTestId('game-status-back').click().catch(() => {});
  await page.waitForTimeout(600);
  const detail = await page.locator('[data-testid="item-detail"]').count();
  const bag = await page.locator('[data-testid="room-bag-panel"]').count();
  console.log('after Back with detail open: detail', detail, 'bag', bag);
  if (detail === 0 && bag === 1) {
    await shot(page, '10-bag-after-back1.png');
    await page.goBack();
    await page.waitForTimeout(600);
    assert.equal(await page.locator('[data-testid="room-bag-panel"]').count(), 0, 'second back closes the bag');
  } else {
    assert.fail(`Back with the detail open should close only the detail (detail ${detail}, bag ${bag})`);
  }
  assert.ok(await inRoom(page));
  console.log('ok bag detail closes before the bag');
  await ctx.close();
}

// 5. an event run: device back goes to the previous scene, not out to the event list
{
  const nav = { screen: 'study', history: ['player-room', 'event-select', 'living-room', 'study'].slice(0, 3), context: 'event' };
  const { ctx, page } = await open({ god: true, nav });
  await shot(page, '11-event-study.png');
  const before = await title(page);
  await page.goBack();
  await page.waitForTimeout(1500);
  const after = await title(page);
  await shot(page, '12-event-back.png');
  assert.notEqual(before, after, `device back changed the scene (${before} -> ${after})`);
  assert.equal(await page.locator('[data-testid="leave-event-dialog"], .leave-confirm, [data-testid="leave-confirm"]').count(), 0, 'no leave dialog for a plain previous scene');
  console.log('ok event run steps to the previous scene:', before.replace(/\s+/g, ' '), '->', after.replace(/\s+/g, ' '));
  await ctx.close();
}

// 6. flag off (a player): the app adds no history entry
{
  const { ctx, page } = await open({ god: false });
  const len0 = await page.evaluate(() => history.length);
  await page.getByRole('button', { name: 'มุมฝึกเล่น' }).first().evaluate((el) => el.click());
  await until(() => inPractice(page), 'player: practice list');
  assert.equal(await page.evaluate(() => history.length), len0, 'flag off: no history entry added');
  assert.equal(await page.evaluate(() => history.state?.nesBackStack === true), false, 'flag off: no sentinel');
  console.log('ok flag off adds no history entry');
  await ctx.close();
}

assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
await browser.close();
console.log('backStack e2e ok');
