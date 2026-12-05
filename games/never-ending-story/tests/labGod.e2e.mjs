// Lab games are GOD only: GOD sees «Lab» in the GOD float and the LAB crossword (Yai);
// a player sees no bubble and never downloads a lab chunk or .wasm. 360 and 412 wide.
// Not in `npm test` (needs a browser and a static or Vite server):
//   BASE=http://127.0.0.1:4173/ CHROME=/usr/bin/google-chrome SHOTS=/workspace/nes-yai-proto/shots node tests/labGod.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';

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

async function run(width, height, god) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const lazy = [];
  page.on('request', (req) => { if (/\/lab-[^/]+\.(js|css)$|\.wasm$/.test(new URL(req.url()).pathname)) lazy.push(new URL(req.url()).pathname); });
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/god/me')) {
      if (!god) return route.fulfill({ status: 401, contentType: 'application/json', body: '{"ok":false,"error":"unauthorized"}' });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'inspect:use'] }) });
    }
    return route.abort();
  });
  await page.addInitScript(([s, on]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    if (on) localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.78, y: 0.62 }));
    sessionStorage.setItem('seeded', '1');
  }, [seed, god]);
  const shot = async (name) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, `lab-${god ? 'god' : 'player'}-${width}-${name}.png`) });
  };

  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  if (!god) {
    await page.waitForTimeout(4000);
    assert.equal(await page.locator('[data-testid="god-float"]').count(), 0, 'player: no GOD bubble');
    assert.equal(await page.locator('[data-testid="god-float-lab"], [data-testid="god-lab"]').count(), 0, 'player: no lab entry');
    await shot('room');
    assert.deepEqual(lazy, [], 'player: no lab chunk or wasm downloaded');
    await ctx.close();
    return;
  }
  const float = page.locator('[data-testid="god-float"]');
  await float.waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  assert.deepEqual(lazy, [], 'god: nothing lab-related before opening the lab');
  await float.tap();
  await page.locator('[data-testid="god-float-lab"]').waitFor({ state: 'visible', timeout: 3000 });
  await shot('1-menu');
  await page.locator('[data-testid="god-float-lab"]').tap();
  await page.locator('[data-testid="god-lab-crossword-yai"]').waitFor({ timeout: 3000 });
  assert.deepEqual(lazy, [], 'god: the lab list alone loads nothing');
  await shot('2-list');
  await page.locator('[data-testid="god-lab-crossword-yai"]').tap();
  await page.locator('[data-testid="crossword-grid"]').waitFor({ timeout: 20000 });
  assert.equal(await page.locator('[data-testid="lab-badge"]').textContent(), 'LAB');
  assert.ok(lazy.some((p) => p.endsWith('.wasm')) && lazy.some((p) => /\/lab-/.test(p)), `god: lab chunk + wasm load on open (${lazy})`);
  await page.locator('[data-testid="lab-hint"]').tap();
  await page.locator('[data-testid="lab-hint"]').tap();
  await page.waitForTimeout(200);
  await shot('3-game');
  console.log(`ok ${width} god: ${await page.locator('[data-testid="lab-meta"]').textContent()}`);
  await ctx.close();
}

for (const [w, h] of [[360, 780], [412, 915]]) {
  await run(w, h, true);
  await run(w, h, false);
  console.log(`ok ${w} player: no bubble, no lab download`);
}
await browser.close();
