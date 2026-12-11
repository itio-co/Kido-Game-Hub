// Pull down to refresh (0.7.0): on outside gameplay, off while a game is mounted.
//   BASE=http://127.0.0.1:4259/never/ CHROME=/usr/bin/google-chrome-stable SHOTS=/tmp/pull node tests/pullRefresh.e2e.mjs
// iPhone UA → the built-in gesture (PullRefresh.svelte). Android Chrome tab UA → the browser's own gesture,
// checked through the computed overscroll-behavior. /api/ is aborted.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4259/never/';
const SHOTS = process.env.SHOTS ?? '/tmp/pull';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
mkdirSync(SHOTS, { recursive: true });
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const REMOTE = 'https://raw.githubusercontent.com/rawitat/gtypist_lessons/main/programming_quotes.typ';
const TYP = `*:MENU\nB:Mini\nM:"m"\n :ONE      "One"\n\n*:ONE\nB:One\n\n*:ONE_1\nI:[1] Ada\nS:Hello world.\n`;
const nav = { screen: 'player-room', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'hub', schema: 2, practice: false };
const save = JSON.stringify({ version: 1, player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original' } }, knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 }, caseState: { facts: {} }, flow: { evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false, difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], nav } });
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });
let step = 0;
const ok = (m) => console.log(`ok ${++step} ${m}`);

async function open(ua, hash = '') {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: ua });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', (r) => r.abort());
  await page.route(REMOTE, (r) => r.fulfill({ status: 200, contentType: 'text/plain; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: TYP }));
  await page.addInitScript(([s]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId: 'e2e-pull', nickname: 'Tester' }));
    sessionStorage.setItem('seeded', '1');
  }, [save]);
  const url = new URL(BASE);
  url.hash = hash;
  await page.goto(url.toString());
  const cdp = await ctx.newCDPSession(page);
  return { ctx, page, errors, cdp };
}
const touch = (cdp, type, y, x = 195) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
async function drag(page, cdp, dys, { release = true } = {}) {
  await touch(cdp, 'touchStart', 140);
  for (const dy of dys) { await touch(cdp, 'touchMove', 140 + dy); await page.waitForTimeout(16); }
  if (release) await touch(cdp, 'touchEnd', 0);
}
const pullState = (page) => page.locator('[data-testid="pull-refresh"]').getAttribute('data-state');
const overscroll = (page) => page.evaluate(() => [getComputedStyle(document.documentElement).overscrollBehaviorY, getComputedStyle(document.querySelector('.phone')).overscrollBehaviorY]);

// ---- 1. iPhone (no native gesture): built-in pull on the room, indicator, refresh reloads ----
{
  const { ctx, page, errors, cdp } = await open(IPHONE);
  await page.waitForSelector('[data-testid="hud-settings"]', { timeout: 20000 });
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('pull-custom')), true, 'built-in gesture on iOS');
  assert.deepEqual(await overscroll(page), ['none', 'none'], 'browser gesture off where the built-in one runs');
  await drag(page, cdp, [10, 20, 30, 40], { release: false });
  assert.equal(await pullState(page), 'pull');
  await page.screenshot({ path: join(SHOTS, 'pull-1-pulling-390x844.png') });
  await drag(page, cdp, [], { release: false }); // keep the finger down, then go past the trigger
  for (const dy of [60, 80, 100, 120]) { await touch(cdp, 'touchMove', 140 + dy); await page.waitForTimeout(16); }
  assert.equal(await pullState(page), 'ready', 'past 72px: release to refresh');
  await page.screenshot({ path: join(SHOTS, 'pull-2-release-390x844.png') });
  await page.evaluate(() => { window.__beforeReload = 1; });
  const reloaded = page.waitForEvent('load', { timeout: 10000 });
  await touch(cdp, 'touchEnd', 0);
  assert.equal(await pullState(page).catch(() => 'refreshing'), 'refreshing');
  await page.screenshot({ path: join(SHOTS, 'pull-3-refreshing-390x844.png') }).catch(() => {});
  await reloaded;
  await page.waitForSelector('[data-testid="hud-settings"]', { timeout: 20000 });
  assert.equal(await page.evaluate(() => window.__beforeReload), undefined, 'the page reloaded');
  // A short pull is cancelled; a sideways swipe never starts.
  await page.waitForTimeout(400);
  await drag(page, cdp, [10, 30, 50]);
  await page.waitForTimeout(100);
  assert.equal(await pullState(page), 'idle', 'short pull cancelled');
  await touch(cdp, 'touchStart', 300, 100);
  for (const x of [130, 170, 210, 250]) { await touch(cdp, 'touchMove', 320, x); }
  assert.equal(await pullState(page), 'idle', 'sideways swipe ignored');
  await touch(cdp, 'touchEnd', 0);
  // An open dialog keeps its own scrolling.
  await page.locator('[data-testid="hud-settings"]').click();
  await page.waitForSelector('[data-testid="settings-name"]');
  await drag(page, cdp, [20, 60, 100, 120], { release: false });
  assert.equal(await pullState(page), 'idle', 'no pull while Settings is open');
  await touch(cdp, 'touchEnd', 0);
  assert.deepEqual(errors, []);
  await ctx.close();
  ok('iOS: pull on the room shows the indicator and reloads; short pull, sideways swipe and dialogs do not refresh');
}

// ---- 2. iPhone in a game: blocked ----
{
  const { ctx, page, errors, cdp } = await open(IPHONE, '#/play/typist');
  await page.waitForSelector('[data-testid="typist-quote-card"]', { timeout: 30000 });
  assert.equal(await page.locator('[data-gameplay]').count() > 0, true, 'gameplay marked');
  await page.evaluate(() => { window.__noReload = 1; });
  await drag(page, cdp, [20, 60, 100, 140], { release: false });
  assert.equal(await pullState(page), 'idle', 'no pull while a game is mounted');
  await touch(cdp, 'touchEnd', 0);
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => window.__noReload), 1, 'no reload in a game');
  assert.deepEqual(errors, []);
  await ctx.close();
  ok('iOS: pull is blocked while a game is mounted');
}

// ---- 3. Android Chrome tab: native gesture on outside games, off in a game ----
{
  const { ctx, page, errors } = await open(ANDROID);
  await page.waitForSelector('[data-testid="hud-settings"]', { timeout: 20000 });
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('pull-custom')), false, 'no built-in gesture next to the native one');
  assert.equal(await page.locator('[data-testid="pull-refresh"]').count(), 0);
  assert.deepEqual(await overscroll(page), ['auto', 'auto'], 'browser pull-to-refresh allowed on the room');
  await page.evaluate(() => { window.location.hash = '#/play/typist'; });
  await page.waitForSelector('[data-testid="typist-quote-card"]', { timeout: 30000 });
  assert.deepEqual(await overscroll(page), ['none', 'none'], 'browser pull-to-refresh off in a game');
  await page.locator('[data-testid="typist-exit"]').click().catch(() => {});
  assert.deepEqual(errors, []);
  await ctx.close();
  ok('Android tab: browser pull-to-refresh on the room, off while a game is mounted');
}

// ---- 4. Android Chrome tab, a lab play screen (shared shell): native pull off ----
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: ANDROID });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/god/me')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'god', via: 'token', actions: ['lab:view', 'god_pet:use', 'inspect:use'] }) });
    }
    return route.abort();
  });
  await page.addInitScript(([s]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId: 'e2e-pull-lab', nickname: 'Tester' }));
    sessionStorage.setItem('seeded', '1');
  }, [save]);
  await page.goto(new URL(BASE).toString());
  await page.waitForSelector('[data-testid="hud-settings"]', { timeout: 20000 });
  await page.evaluate(() => { window.location.hash = '#/play/river-crossing'; });
  await page.waitForSelector('[data-testid="rc-stage"], [data-testid="practice-lab-host"]', { timeout: 20000 });
  assert.equal(await page.locator('[data-gameplay]').count() > 0, true, 'lab play marks gameplay');
  assert.deepEqual(await overscroll(page), ['none', 'none'], 'browser pull-to-refresh off on a lab play screen');
  assert.deepEqual(errors, []);
  await ctx.close();
  ok('Android tab: browser pull-to-refresh off on a lab play screen');
}

await browser.close();
console.log(`pullRefresh e2e: ${step} groups passed (shots in ${SHOTS})`);
