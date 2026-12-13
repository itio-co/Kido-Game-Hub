// Squirrel Go Nuts sequential levels (story nes-squirrel-sequential-levels): level picker grid, locks, unlock on clear,
// replay of cleared levels, skipped-ahead progress. /api mocked. 390x844 (touch) and 1280x800.
//   BASE=http://127.0.0.1:4173/ CHROME=/usr/bin/google-chrome-stable node tests/squirrelNutsSequential.e2e.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const LEVELS = JSON.parse(readFileSync(new URL('../src/modules/squirrel-go-nuts/levels.json', import.meta.url), 'utf8'));
const seed = JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 }, caseState: { facts: {} },
  flow: { evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
    difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
    nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, screen: 'player-room', history: [], context: 'hub' } },
});
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function run(name, width, height, mobile) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block', locale: 'th-TH' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/god/me')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use'] }) });
    return route.abort();
  });
  await page.addInitScript(([s]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.97, y: 0.965 }));
    sessionStorage.setItem('seeded', '1');
  }, [seed]);
  const stage = page.locator('[data-testid="sq-stage"]');
  const lvl = (id) => page.locator(`[data-testid="sq-level-btn"][data-level="${id}"]`);
  const selected = () => page.locator('[data-testid="sq-level"]').getAttribute('data-selected');
  const lockedFlags = () => page.locator('[data-testid="sq-level-btn"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-locked') === 'true'));
  const openIntro = async () => {
    await page.evaluate(() => { window.location.hash = ''; });
    await page.waitForTimeout(150);
    await page.evaluate(() => { window.location.hash = '#/play/squirrel-go-nuts'; });
    await page.locator('[data-testid="sq-intro"]').waitFor({ timeout: 20000 });
  };
  const seedClears = (ns, stars = 2) => page.evaluate(([ns, stars]) => {
    const b = JSON.parse(localStorage.getItem('nesg.minigame-best.v1') ?? '{}');
    for (const n of ns) b[`squirrel-go-nuts:practice:${n}`] = { timeMs: 1000, stars };
    localStorage.setItem('nesg.minigame-best.v1', JSON.stringify(b));
  }, [ns, stars]);
  const reloadIntro = async () => { await page.reload({ waitUntil: 'domcontentloaded' }); await openIntro(); };
  const startSelected = async (id) => {
    await page.locator('[data-testid="sq-accept"]').click();
    await stage.and(page.locator(`[data-phase="play"][data-level="${id}"]`)).waitFor({ timeout: 5000 });
  };
  const clearBySolution = async (id) => {
    const l = LEVELS[id];
    const start = l.rows.join('').indexOf('S');
    const route = [start, ...l.solution];
    const centerOf = async (c) => { const b = await page.locator('[data-testid="sq-cell"][data-cell="' + c + '"]').boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    const [x0, y0] = await centerOf(route[0]);
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    for (const c of route.slice(1)) { const [x, y] = await centerOf(c); await page.mouse.move(x, y, { steps: 3 }); }
    await page.mouse.up();
    const planned = await stage.getAttribute('data-plan');
    await page.locator('[data-testid="sq-run"]').click();
    try { await stage.and(page.locator('[data-phase="reveal"]')).waitFor({ timeout: 30000 }); }
    catch (e) { console.error('plan', planned, 'route', JSON.stringify(route), 'steps', await stage.getAttribute('data-steps'), 'msg', await page.locator('[data-testid="sq-msg"]').innerText().catch(() => '')); throw e; }
  };
  const dismissFirstClear = async () => {
    const fc = page.locator('[data-testid="first-clear-page"]');
    if (await fc.count()) { await page.locator('[data-testid="first-clear-continue"]').click(); await fc.waitFor({ state: 'detached', timeout: 5000 }); }
  };

  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
  await openIntro();

  // Fresh player (GOD too): only level 1 open; locked levels show a lock and are dimmed; a locked tap explains
  assert.equal(await page.locator('[data-testid="sq-level-btn"]').count(), 100, '100 levels in the picker');
  assert.equal(await selected(), 'l1');
  let flags = await lockedFlags();
  assert.ok(flags[0] === false && flags.slice(1).every(Boolean), 'fresh: only level 1 open');
  assert.equal(await lvl('l2').locator('.sq-lock').innerText(), '🔒', 'locked level shows a lock icon');
  assert.ok(Number(await lvl('l5').evaluate((e) => getComputedStyle(e).opacity)) < 0.6, 'locked level is dimmed');
  await lvl('l5').click({ force: true });
  assert.equal(await selected(), 'l1', 'a locked level cannot be picked');
  assert.match(await page.locator('[data-testid="sq-lock-msg"]').innerText(), /ผ่านด่าน 4 ก่อน/, 'locked tap explains');

  // Clear level 1 with the stored route: level 2 opens, and Next level goes there
  await startSelected('l1');
  await clearBySolution('l1');
  const stars1 = await page.locator('[data-testid="sq-stars"] .on').count();
  assert.ok(stars1 >= 1, 'a clear scores at least 1 star');
  await dismissFirstClear();
  await page.locator('[data-testid="sq-again"]').click();
  await dismissFirstClear();
  await stage.and(page.locator('[data-phase="play"][data-level="l2"]')).waitFor({ timeout: 5000 });
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('nesg.minigame-best.v1') ?? '{}')['squirrel-go-nuts:practice:1']);
  assert.ok(stored && stored.stars >= 1, 'level 1 clear stored in the shared best store');

  // Back to the picker: levels 1-2 open, 3+ locked, level 1 shows its stars, picker lands on level 2
  await page.locator('[data-testid="game-status-back"]').click();
  await openIntro();
  assert.equal(await selected(), 'l2', 'picker lands on the next uncleared level');
  flags = await lockedFlags();
  assert.ok(!flags[0] && !flags[1] && flags.slice(2).every(Boolean), 'after level 1: levels 1-2 open');
  assert.equal(Number(await lvl('l1').getAttribute('data-stars')), stored.stars, 'cleared level shows its best stars');
  await lvl('l1').click();
  assert.equal(await selected(), 'l1', 'a cleared level can be picked again');
  await startSelected('l1');

  // Next level from a replayed level 1 goes to level 2 (open)
  await clearBySolution('l1');
  await dismissFirstClear();
  await page.locator('[data-testid="sq-again"]').click();
  await dismissFirstClear();
  await stage.and(page.locator('[data-phase="play"][data-level="l2"]')).waitFor({ timeout: 5000 });
  await page.locator('[data-testid="game-status-back"]').click();

  // Skipped ahead earlier (levels 1 and 5 cleared, 2-4 not): cleared levels stay open, the first gap (2) opens, 5 -> 6 open
  await seedClears([5], 3);
  await reloadIntro();
  assert.equal(await selected(), 'l2', 'continue at the first gap');
  flags = await lockedFlags();
  const want = flags.map((_, i) => !(i <= 1 || i === 4 || i === 5));
  assert.deepEqual(flags, want, 'skipped ahead: 1,2,5,6 open');
  assert.equal(await lvl('l5').getAttribute('data-stars'), '3', 'skipped-ahead clear keeps its stars');
  await lvl('l5').click();
  assert.equal(await selected(), 'l5', 'a cleared later level can be replayed');

  await lvl('l5').click();
  await startSelected('l5');
  await clearBySolution('l5');
  await dismissFirstClear();
  await page.locator('[data-testid="sq-again"]').click();
  await dismissFirstClear();
  // 6 was opened by clearing 5 earlier, so Next goes to 6
  await stage.and(page.locator('[data-phase="play"][data-level="l6"]')).waitFor({ timeout: 5000 });
  await page.locator('[data-testid="game-status-back"]').click();

  // Level 100: Next there wraps to level 1 (always open), the same as Color Paths
  await seedClears(Array.from({ length: 99 }, (_, i) => i + 1), 2);
  await reloadIntro();
  assert.equal(await selected(), 'l100', 'all but the last cleared: picker lands on level 100');
  await startSelected('l100');
  await clearBySolution('l100');
  await dismissFirstClear();
  await page.locator('[data-testid="sq-again"]').click();
  await dismissFirstClear();
  await stage.and(page.locator('[data-phase="play"][data-level="l1"]')).waitFor({ timeout: 5000 });
  await page.locator('[data-testid="game-status-back"]').click();
  await openIntro();
  flags = await lockedFlags();
  assert.ok(flags.every((f) => !f), 'all cleared: every level open');

  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'no horizontal overflow');
  assert.deepEqual(errors, [], `${name}: no page errors`);
  await ctx.close();
  console.log(`ok ${name}`);
}

await run('390x844', 390, 844, true);
await run('1280x800', 1280, 800, false);
await browser.close();
console.log('squirrelNutsSequential e2e ok');
