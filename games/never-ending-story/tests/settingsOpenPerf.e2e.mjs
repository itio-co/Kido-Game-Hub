// Settings must open immediately even when GET /api/god/me is slow.
// Local preview only.
//   BASE=http://127.0.0.1:4284/ CHROME=/usr/bin/google-chrome-stable \
//     node tests/settingsOpenPerf.e2e.mjs
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4284/';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const DELAY_MS = Number(process.env.DELAY_MS ?? 8000);
const BUDGET_MS = Number(process.env.BUDGET_MS ?? 1000);

const playerSave = JSON.stringify({
  version: 1,
  player: {
    onboardingComplete: true,
    prologueSeen: true,
    textSize: 'md',
    soundEnabled: false,
    calendarTheme: null,
    decor: {},
    room: { calendar: 'original' },
    locale: 'th',
    localeSource: 'user',
  },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
    difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
    nav: { screen: 'player-room', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'hub', schema: 2, practice: false },
  },
});
const playerId = JSON.stringify({ playerId: 'e2e-settings-open-perf', nickname: 'หงวน' });

const browser = await chromium.launch({
  executablePath: CHROME,
  args: ['--no-sandbox', '--use-gl=swiftshader'],
});
const context = await browser.newContext({
  ...devices['Pixel 7'],
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  locale: 'th-TH',
});
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Network.emulateNetworkConditions', {
  offline: false,
  latency: 400,
  downloadThroughput: (500 * 1024) / 8,
  uploadThroughput: (500 * 1024) / 8,
  connectionType: 'cellular3g',
});
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

await page.route('**/api/**', async (route) => {
  const url = route.request().url();
  if (url.includes('/api/god/me')) {
    await new Promise((r) => setTimeout(r, DELAY_MS));
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, role: 'player', actions: [] }),
    });
  }
  return route.abort();
});

await page.addInitScript(([save, id]) => {
  if (sessionStorage.getItem('seeded')) return;
  localStorage.setItem('nesg.player.v1', save);
  localStorage.setItem('nesg.playerId.v1', id);
  localStorage.setItem('nesg.playerToken.v1', 'e2e-local-token');
  sessionStorage.setItem('seeded', '1');
}, [playerSave, playerId]);

await page.goto(new URL(BASE).toString(), { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid="hud-settings"]', { timeout: 30000 });
await page.waitForTimeout(800);

const start = await page.evaluate(() => performance.now());
await page.locator('[data-testid="hud-settings"]').click();
await page.waitForSelector('.settings-sheet h2', { timeout: BUDGET_MS + 200 });
const ms = (await page.evaluate(() => performance.now())) - start;
const title = (await page.locator('.settings-sheet h2').innerText()).trim();
assert.equal(title, 'ตั้งค่า');
assert.ok(ms < BUDGET_MS, `settings opened in ${ms.toFixed(1)}ms; budget is ${BUDGET_MS}ms with /api/god/me delayed ${DELAY_MS}ms`);
console.log(`settingsOpenPerf e2e: settings opened in ${ms.toFixed(1)}ms (budget ${BUDGET_MS}ms, /me delay ${DELAY_MS}ms)`);

// God Pet: last-known access lets the bubble and menu appear without waiting for /me.
await context.close();
const petContext = await browser.newContext({
  ...devices['Pixel 7'],
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  locale: 'th-TH',
});
const pet = await petContext.newPage();
const petCdp = await petContext.newCDPSession(pet);
await petCdp.send('Network.emulateNetworkConditions', {
  offline: false,
  latency: 400,
  downloadThroughput: (500 * 1024) / 8,
  uploadThroughput: (500 * 1024) / 8,
  connectionType: 'cellular3g',
});
await petCdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

await pet.route('**/api/**', async (route) => {
  const url = route.request().url();
  if (url.includes('/api/god/me')) {
    await new Promise((r) => setTimeout(r, DELAY_MS));
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, role: 'god', actions: ['god_pet:use', 'inspect:use', 'wishes:create', 'wishes:read'] }),
    });
  }
  return route.abort();
});

await pet.addInitScript(([save, id]) => {
  if (sessionStorage.getItem('seeded')) return;
  localStorage.setItem('nesg.player.v1', save);
  localStorage.setItem('nesg.playerId.v1', id);
  localStorage.setItem('nesg.playerToken.v1', 'e2e-local-token');
  localStorage.setItem('nesg.godAccess.v1', JSON.stringify({ role: 'god', actions: ['god_pet:use', 'inspect:use', 'wishes:create', 'wishes:read'] }));
  sessionStorage.setItem('seeded', '1');
}, [playerSave, playerId]);

await pet.goto(new URL(BASE).toString(), { waitUntil: 'domcontentloaded' });
await pet.waitForSelector('[data-testid="hud-settings"]', { timeout: 30000 });
await pet.waitForSelector('[data-testid="god-float"]', { timeout: BUDGET_MS + 500 });
await pet.waitForTimeout(400);
const petStart = await pet.evaluate(() => performance.now());
await pet.locator('[data-testid="god-float"]').click();
await pet.locator('[data-testid="god-float-menu"]').waitFor({ state: 'visible', timeout: BUDGET_MS + 200 });
const petMs = (await pet.evaluate(() => performance.now())) - petStart;
assert.ok(petMs < BUDGET_MS, `god pet menu opened in ${petMs.toFixed(1)}ms; budget is ${BUDGET_MS}ms with /api/god/me delayed ${DELAY_MS}ms`);
await browser.close();
console.log(`settingsOpenPerf e2e passed: settings ${ms.toFixed(1)}ms, god pet menu ${petMs.toFixed(1)}ms (budget ${BUDGET_MS}ms, /me delay ${DELAY_MS}ms)`);
