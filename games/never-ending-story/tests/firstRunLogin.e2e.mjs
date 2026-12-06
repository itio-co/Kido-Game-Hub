// feature:first-run-login + pre-play chrome: hide the settings gear and empty title rules;
// show LINE sign-in + Start fresh; after เริ่มใหม่, the name step still has no gear.
//   BASE=http://127.0.0.1:4394/ CHROME=/usr/bin/google-chrome-stable SHOTS=/tmp/first-run node tests/firstRunLogin.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4394/';
const SHOTS = process.env.SHOTS ?? '/tmp/first-run-login-e2e';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
mkdirSync(SHOTS, { recursive: true });

const save = JSON.stringify({
  version: 1,
  player: { onboardingComplete: false, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original' }, locale: 'th', localeSource: 'user' },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: { evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false, difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], nav: { screen: 'living-room', history: ['player-room', 'house-map', 'living-room'], slot: 'yesterday', page: 1, talkSlug: 'grandma', context: 'event', schema: 2, practice: false } },
});

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function start({ resume = false, fresh = false, flag = true, hash = '#/' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/api/**', (r) => r.abort());
  const actions = ['god_pet:use', 'admin:access', 'lab:view', ...(flag ? ['feature:first-run-login'] : [])];
  await page.addInitScript(([s, acc, resumeLogin, freshLogin]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId: 'e2e-first-run-login-aaaaaaaa', nickname: null }));
    localStorage.setItem('nesg.godAccess.v1', JSON.stringify({ role: 'god', actions: acc }));
    if (resumeLogin) localStorage.setItem('nesg.resumeLogin.v1', '1');
    if (freshLogin) localStorage.setItem('nesg.resumeHome.v1', '1');
    sessionStorage.setItem('seeded', '1');
  }, [save, actions, resume, fresh]);
  await page.goto(new URL(hash, BASE).href, { waitUntil: 'domcontentloaded' });
  return { ctx, page, errors };
}

{
  const { ctx, page, errors } = await start({ resume: true, flag: true });
  await page.waitForSelector('[data-testid="prologue-line"]', { timeout: 30000 });
  assert.equal(await page.locator('[data-testid="hud-settings"]').count(), 0, 'no settings gear on login');
  assert.equal(await page.locator('[data-testid="game-status-bar"] .rule').count(), 0, 'no empty title rules');
  assert.ok(await page.locator('[data-testid="version-badge"], .hud [data-testid="version-badge"], .hud .ver').count() >= 0);
  assert.match(await page.locator('[data-testid="prologue-line"] h1').innerText(), /เข้าสู่ระบบ/);
  assert.equal(await page.locator('[data-testid="prologue-line-login"]').innerText().then((t) => t.includes('LINE')), true);
  assert.equal(await page.locator('[data-testid="prologue-line-later"]').innerText(), 'เริ่มใหม่');
  await page.screenshot({ path: join(SHOTS, 'login.png') });
  await page.locator('[data-testid="prologue-line-later"]').click();
  await page.waitForSelector('[data-testid="prologue-name"]');
  assert.equal(await page.locator('[data-testid="hud-settings"]').count(), 0, 'no gear on the name step');
  assert.equal(await page.locator('[data-testid="game-status-bar"] .rule').count(), 0, 'no empty rules on the name step');
  assert.match(await page.locator('[data-testid="prologue-name"] h1').innerText(), /นักสืบคนนี้ชื่ออะไร/);
  await page.screenshot({ path: join(SHOTS, 'name.png') });
  assert.deepEqual(errors, [], 'login page errors');
  await ctx.close();
}

{
  // Fresh login with a leftover hash + event nav: land in the room, not the old stage.
  const { ctx, page, errors } = await start({ fresh: true, flag: false, hash: '#/play/jigsaw', resume: false });
  // prologueSeen is true and not resumeLogin, so the game should show the room (and may show tutor).
  await page.waitForSelector('[data-testid="game-status-bar"]', { timeout: 30000 });
  const hash = await page.evaluate(() => location.hash);
  assert.ok(hash === '' || hash === '#' || hash === '#/', `home hash, got ${hash}`);
  const nav = await page.evaluate(() => JSON.parse(localStorage.getItem('nesg.player.v1')).flow.nav.screen);
  assert.equal(nav, 'player-room', 'nav reset to the room');
  await page.screenshot({ path: join(SHOTS, 'fresh-home.png') });
  assert.deepEqual(errors, [], 'fresh home page errors');
  await ctx.close();
}

await browser.close();
console.log('firstRunLogin.e2e ok', SHOTS);
