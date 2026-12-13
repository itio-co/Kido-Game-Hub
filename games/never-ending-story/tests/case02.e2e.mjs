// event-02 Case 02 in the browser, API mocked (nothing reaches a server). Phone 412x915.
//  - God with feature:case-02: #/case-02 runs the whole case (minigames skipped with the God skip button), the dial opens only with the
//    round's unit digits, the star socket, drawer and Collect Zodiac Stars x/12; the Assets page lists the 11 Case 02 references
//  - player (no flag): #/case-02 shows no case view
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4173/ SHOTS=/workspace/case02/shots node tests/case02.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const FLAG = 'feature:case-02';
const seed = () => JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 }, caseState: { facts: {} },
  flow: { evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false, difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], achievements: [], nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, screen: 'player-room', history: [], context: 'hub' } },
});
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });
const errors = [];
async function open(god, hash) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/api/health')) return json({ ok: true });
    if (url.pathname.endsWith('/api/god/me')) return god ? json({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'lab:view', FLAG] }) : json({ ok: false, error: 'unauthorized' }, 401);
    return route.abort();
  });
  await page.addInitScript(([s, on, flag]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerToken.v1', 'e2e-fake-bearer-not-real');
    if (on) localStorage.setItem('nesg.godAccess.v1', JSON.stringify({ role: 'god', actions: ['god_pet:use', 'lab:view', flag] }));
    sessionStorage.setItem('seeded', '1');
  }, [seed(), god, FLAG]);
  await page.goto(BASE + hash, { waitUntil: 'domcontentloaded' });
  return { ctx, page };
}
async function shot(page, name) { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, name) }); }
const step = (page) => page.locator('[data-testid="case02"]').getAttribute('data-step');

{ // God run
  const { ctx, page } = await open(true, '#/case-02');
  await page.locator('[data-testid="case02"]').waitFor({ timeout: 20000 });
  const want = { 'disc-front': '01-disc-front', 'disc-back': '02-disc-back', cabinet: '03-cabinet', 'recipe-card': '04-recipe-card', 'porch-mek': '05-lantern-porch', 'memory-1': '06-memory-shadow', 'memory-2': '07-memory', chair: '08-chair', 'star-get': '09-star', 'night-sound': '10-porch-night', photo: '11-photo-clock' };
  for (let i = 0; i < 80; i++) {
    const s = await step(page);
    if (s === 'dial') break;
    await page.waitForTimeout(150);
    if (want[s]) await shot(page, want[s] + '.png');
    const pg = await page.locator('[data-testid="case02"]').getAttribute('data-page');
    await shot(page, 'step-' + String(i).padStart(2, '0') + '-' + s + '-' + pg + '.png');
    const diff = page.locator('[data-testid="case02-diff-easy"]');
    if (await diff.count()) { await diff.click(); continue; }
    const mek = page.locator('[data-testid="case02-map-mek"]');
    if (await mek.count()) { assert.equal(await page.locator('[data-testid="case02-map-grandma"]').isDisabled(), true, 'grandma room stays closed'); await mek.click(); continue; }
    if (s === 'recipe-card') { await page.locator('[data-testid="case02-next"]').click(); continue; }
    const skip = page.locator('[data-testid="case02-skip"]');
    if (await skip.count()) { await page.waitForTimeout(600); await shot(page, 'game-' + s + '.png'); await skip.dispatchEvent('click'); } else await page.locator('[data-testid="case02-next"]').click();
  }
  assert.equal(await step(page), 'dial', 'reached the dial');
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith('nesg.case02.v1')))));
  const digits = [save.round.page, save.round.zodiac, save.round.hour].map((v) => v % 10);
  await page.locator('[data-testid="case02-tracker-btn"]').click();
  await shot(page, '12-tracker.png');
  await page.locator('[data-testid="case02-tracker-btn"]').click();
  // wrong code first
  const wrong = digits.map((d) => (d + 1) % 10);
  for (let w = 0; w < 3; w++) for (let k = 0; k < wrong[w]; k++) await page.locator('.wheel').nth(w).locator('button').first().click();
  await page.locator('[data-testid="case02-dial-try"]').click();
  assert.equal(await step(page), 'dial', 'wrong code keeps the drawer shut');
  for (let w = 0; w < 3; w++) await page.locator('.wheel').nth(w).locator('button').nth(1).click();
  for (let w = 0; w < 3; w++) assert.equal(await page.locator('[data-testid="case02-wheel-' + w + '"]').innerText(), String(digits[w]));
  await shot(page, '13-dial.png');
  await page.locator('[data-testid="case02-dial-try"]').click();
  assert.equal(await step(page), 'socket');
  await page.locator('[data-testid="case02-socket"]').click();
  await shot(page, '14-drawer-open.png');
  await page.locator('[data-testid="case02-next"]').click();
  const coll = await page.locator('[data-testid="case02-collection"]').innerText();
  assert.match(coll, /1\/12/, 'one star collected');
  await shot(page, '15-collection.png');
  await page.locator('[data-testid="case02-finish"]').click();
  await page.locator('[data-testid="case02-replay"]').click();
  const save2 = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith('nesg.case02.v1')))));
  assert.equal(save2.step, 'opening'); assert.equal(save2.stars.length, 1); assert.equal(save2.cleared, 1);
  // Assets page
  await page.goto(BASE + '#/assets?q=Case%2002', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  const body = await page.locator('body').innerText();
  assert.ok((body.match(/Case 02 · /g) ?? []).length >= 11, 'assets page lists the 11 Case 02 references');
  await shot(page, '16-assets.png');
  await ctx.close();
}
{ // player: no flag
  const { ctx, page } = await open(false, '#/case-02');
  await page.waitForTimeout(4000);
  assert.equal(await page.locator('[data-testid="case02"]').count(), 0, 'players do not get the case view');
  await ctx.close();
}
await browser.close();
assert.deepEqual(errors.filter((e) => !/Failed to fetch|NetworkError|aborted/i.test(e)), [], 'no page errors');
console.log('case02 e2e: ok');
