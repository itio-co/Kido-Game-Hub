// Practice list (มุมฝึกเล่น) sorted by most recently played (event-core 1.11.0). /api is mocked.
//   BASE=http://127.0.0.1:4621/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/neg261/shots node tests/practiceRecent.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4621/';
const SHOTS = process.env.SHOTS ?? '/workspace/neg261/shots';
mkdirSync(SHOTS, { recursive: true });

const seed = (theme) => JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' }, uiTheme: theme },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
    difficulty: 'ง่าย', played: ['flow/practice/stirfry', 'flow/practice/piano', 'flow/practice/typing', 'flow/practice/typist'], seen: [],
    achievements: ['first-clear:cross', 'first-clear:jig', 'first-clear:slide'],
    levels: { cross: [2], jig: [2], slide: [2] }, bag: [],
    nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, screen: 'practice', history: [], context: 'hub' },
  },
});

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function open(theme, god) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/god/me')) {
      if (!god) return route.fulfill({ status: 401, contentType: 'application/json', body: '{"ok":false,"error":"unauthorized"}' });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'super_god', via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use', 'admin:access', 'wishes:create', 'wishes:read'] }) });
    }
    return route.abort();
  });
  await page.addInitScript(([s, on]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    if (on) localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.9, y: 0.9 }));
    sessionStorage.setItem('seeded', '1');
  }, [seed(theme), god]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('.pgrid').waitFor({ timeout: 20000 });
  await page.waitForTimeout(1200);
  return { ctx, page, errors };
}

const order = (page) => page.$$eval('.cards .gcardwrap', (els) => els.map((el) => el.getAttribute('data-game')));
const shot = async (page, name) => {
  await page.evaluate(() => { document.querySelectorAll('*').forEach((el) => { if (el.scrollTop) el.scrollTop = 0; }); window.scrollTo(0, 0); });
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(SHOTS, name) });
};

async function openCard(page, game) {
  const gc = page.locator(`.gcardwrap[data-game="${game}"] .gcard`).first();
  await gc.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await gc.tap();
  await page.waitForTimeout(1500);
}

async function backToList(page) {
  for (let i = 0; i < 4; i++) {
    if (await page.locator('.pgrid').count()) break;
    const back = page.locator('[data-testid="game-status-back"]').first();
    if (await back.count()) await back.tap();
    else await page.goBack();
    await page.waitForTimeout(1200);
  }
  if (!(await page.locator('.pgrid').count())) {
    await page.evaluate(() => { window.location.hash = ''; });
    await page.waitForTimeout(800);
  }
  await page.locator('.pgrid').waitFor({ timeout: 15000 });
  await page.waitForTimeout(600);
}

// GOD, light theme (house): lab cards included
{
  const { ctx, page, errors } = await open('house', true);
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
  const theme = await page.locator('.phone').first().getAttribute('data-theme');
  const initial = await order(page);
  console.log('theme', theme, 'initial', initial.join(','));
  await shot(page, 'practice-before-390.png');

  await openCard(page, 'piano');
  await backToList(page);
  let now = await order(page);
  console.log('after piano', now.join(','));
  assert.equal(now[0], 'piano', 'piano moves to the top after opening it');

  await openCard(page, 'meawdoku');
  await backToList(page);
  now = await order(page);
  console.log('after meawdoku', now.join(','));
  assert.deepEqual(now.slice(0, 2), ['meawdoku', 'piano'], 'Meawdoku (lab) is most recent, piano second');

  await openCard(page, 'cross');
  await backToList(page);
  now = await order(page);
  console.log('after cross', now.join(','));
  assert.deepEqual(now.slice(0, 3), ['cross', 'meawdoku', 'piano'], 'crossword level map counts as opening the card');

  // replay piano: back to the top
  await openCard(page, 'piano');
  await backToList(page);
  now = await order(page);
  console.log('after piano again', now.join(','));
  assert.deepEqual(now.slice(0, 3), ['piano', 'cross', 'meawdoku'], 'replaying piano moves it back to the top');

  // unplayed keep default relative order
  const played = new Set(['piano', 'cross', 'meawdoku']);
  assert.deepEqual(now.filter((g) => !played.has(g)), initial.filter((g) => !played.has(g)), 'unplayed cards keep default order');

  const stored = await page.evaluate(() => localStorage.getItem('nes.practice.recent.v1'));
  console.log('stored', stored);
  assert.ok(stored && JSON.parse(stored)['flow/practice/piano'] > JSON.parse(stored)['flow/practice/meawdoku'], 'timestamps stored by slug');

  await shot(page, 'practice-recent-light-390.png');

  // category tabs
  for (const chip of ['words', 'pictures', 'logic', 'skill', 'lab']) {
    const btn = page.locator(`[data-chip="${chip}"]`);
    await btn.tap();
    await page.waitForTimeout(500);
    const list = await order(page);
    console.log('tab', chip, list.join(','));
    if (chip === 'logic') assert.equal(list[0], 'meawdoku', 'logic tab: Meawdoku first');
    if (chip === 'skill') assert.equal(list[0], 'piano', 'skill tab: piano first');
    if (chip === 'words') assert.equal(list[0], 'cross', 'words tab: crossword first');
    if (chip === 'lab') assert.equal(list[0], 'meawdoku', 'lab tab: Meawdoku first');
    await shot(page, `practice-recent-${chip}-390.png`);
  }
  await page.locator('[data-chip="all"]').tap();

  // reload keeps the order
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.pgrid').waitFor({ timeout: 20000 });
  await page.waitForTimeout(1200);
  const afterReload = await order(page);
  assert.deepEqual(afterReload.slice(0, 3), ['piano', 'cross', 'meawdoku'], 'order survives reload');

  // corrupted storage: list still renders in default order (plus seen fallback)
  await page.evaluate(() => localStorage.setItem('nes.practice.recent.v1', '{broken'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.pgrid').waitFor({ timeout: 20000 });
  await page.waitForTimeout(1200);
  const corrupt = await order(page);
  console.log('corrupt', corrupt.join(','));
  assert.equal(corrupt.length, initial.length, 'corrupt storage: every card still listed');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
  console.log('ok god light 390: recent-play sorting');
}

// normal player, default theme
{
  const { ctx, page, errors } = await open('console', false);
  const initial = await order(page);
  await openCard(page, 'piano');
  await backToList(page);
  const now = await order(page);
  console.log('player initial', initial.join(','), 'after piano', now.join(','));
  assert.equal(now[0], 'piano', 'player: piano first');
  assert.deepEqual(errors, [], 'player: no page errors');
  await ctx.close();
  console.log('ok player 390: recent-play sorting');
}

await browser.close();
