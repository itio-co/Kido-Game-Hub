// A first clear inside the GOD Lab (stir-fry with Grandma) must show the first-clear page above the Lab screen,
// and its continue button must work (1.13.1: the page portals onto .phone at z-index 230, above LabDialog at 220).
// The rhythm round runs on Playwright's fake clock so a bot can stir exactly on every beat. /api is mocked as GOD.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4492/ CHROME=/usr/bin/google-chrome-stable SHOTS=/tmp/first-clear-lab node tests/firstClearLab.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4492/';
const SHOTS = process.env.SHOTS ?? '';
const BEAT_MS = 780;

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
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.route('**/api/**', async (route) => {
  const url = new URL(route.request().url());
  if (url.pathname.endsWith('/api/god/me')) {
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use'] }) });
  }
  return route.abort();
});
await page.addInitScript(([s]) => {
  if (sessionStorage.getItem('seeded')) return;
  localStorage.setItem('nesg.player.v1', s);
  localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.78, y: 0.62 }));
  sessionStorage.setItem('seeded', '1');
}, [seed]);
const shot = async (name) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `first-clear-lab-${name}.png`) });
};

await page.clock.install();
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
const float = page.locator('[data-testid="god-float"]');
const tickUntil = async (loc, label, ms = 30000) => {
  for (let spent = 0; spent < ms; spent += 100) {
    if (await loc.count()) return;
    await page.clock.runFor(100);
  }
  assert.fail(`timed out waiting for ${label}`);
};
await tickUntil(float, 'GOD bubble');
await page.clock.runFor(500);
// No Lab button: the game opens from the practice list for a role with lab:view (here by its #/play route).
await page.evaluate(() => { window.location.hash = '#/play/stirfry-grandma'; });
await tickUntil(page.locator('[data-testid="sfg-accept"]'), 'invite');
await page.locator('[data-testid="sfg-accept"]').tap();
const stage = page.locator('[data-testid="sfg-stage"]');
await tickUntil(page.locator('[data-testid="mgc-countdown"]'), 'start countdown');
await page.clock.runFor(4000);
await tickUntil(page.locator('[data-testid="sfg-stage"][data-phase="play"] .wok'), 'rhythm round');

// Bot: the round starts on the click above; stir on every beat. One input (0.2.0): when the ingredient ring opens the
// same tap mashes, so the bot taps 18 times, 130 ms apart = exactly 3 beats, which keeps it on the beat grid afterwards.
const wok = page.locator('.wok');
let beats = 0;
while ((await stage.getAttribute('data-phase')) === 'play' && beats < 120) {
  await page.clock.runFor(BEAT_MS);
  if ((await stage.getAttribute('data-phase')) !== 'play') break;
  if (await page.locator('[data-testid="rhythm-mash"]').count()) {
    for (let i = 0; i < 18 && (await page.locator('[data-testid="rhythm-mash"]').count()); i++) {
      await wok.dispatchEvent('click');
      await page.clock.runFor(130);
    }
    beats += 3;
    continue;
  }
  await wok.dispatchEvent('click');
  beats += 1;
}
await tickUntil(page.locator('[data-testid="sfg-card"]'), 'recipe card', 20000);
// A first clear opens the page after the result buttons: close the stage with «ปิด».
await page.locator('[data-testid="sfg-close"]').tap();
await tickUntil(page.locator('[data-testid="first-clear-page"]'), 'first-clear page', 5000).catch(async (e) => {
  await shot('no-page');
  throw new Error(`${e.message}; phase=${await stage.getAttribute('data-phase')} after ${beats} beats`);
});
assert.equal(await stage.getAttribute('data-phase'), 'reveal', 'the win is a real clear (recipe card shown)');
// The page portals onto `.phone` at z-index 230 (above LabDialog at 220) so it is visible and tappable.
const host = await page.evaluate(() => {
  const el = document.querySelector('[data-testid="first-clear-page"]');
  return {
    parentIsPhone: !!el?.parentElement?.classList.contains('phone'),
    inLab: !!el?.closest('[data-testid="practice-lab-host"]'),
  };
});
assert.ok(host.parentIsPhone, 'first-clear page is a direct child of .phone');
assert.equal(host.inLab, false, 'first-clear page is not trapped inside the lab overlay host');
const topHit = await page.evaluate(() => {
  const page = document.querySelector('[data-testid="first-clear-page"]');
  const b = page.querySelector('[data-testid="first-clear-continue"]').getBoundingClientRect();
  const el = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
  return !!el && page.contains(el);
});
assert.ok(topHit, 'continue button is the topmost element (not covered by the Lab screen)');
await shot('1-page');
await page.locator('[data-testid="first-clear-continue"]').tap();
await page.locator('[data-testid="first-clear-page"]').waitFor({ state: 'detached', timeout: 3000 });
// «ปิด» ran its action after the page: a room entry returns to the player's room.
await page.locator('[data-testid="room-theme-btn"]').waitFor({ timeout: 8000 });
assert.equal(await page.locator('.pgrid').count(), 0, 'back from a room entry returns to the room, not the practice list');
assert.equal(await page.locator('[data-testid="sfg-stage"]').count(), 0, 'the stage is closed after continue');
await shot('2-after-continue');
assert.deepEqual(errors, [], 'no page errors');
console.log(`ok first clear in the Lab shows the page above the Lab and continue works (${beats} beats)`);
await browser.close();
