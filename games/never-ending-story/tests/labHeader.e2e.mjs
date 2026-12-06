// Lab header vs GOD bubble: with the bubble parked at the top-left (the worst spot), the Lab list title and each
// Lab game title (connecting-star, stirfry-grandma) stay fully visible; the bubble nudges below the title.
// 412x915 and 360x800, /api mocked. Not in `npm test`:
//   BASE=http://127.0.0.1:4391/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-connecting-star node tests/labHeader.e2e.mjs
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

async function clear(page, label) {
  await page.waitForTimeout(400);
  const r = await page.evaluate(() => {
    const box = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
    const h2 = document.querySelector('[data-overlay-host] header h2');
    const f = document.querySelector('[data-testid="god-float"]');
    return h2 && f ? { title: box(h2), float: box(f) } : null;
  });
  assert.ok(r, `${label}: title and bubble present`);
  const { title: a, float: b } = r;
  const overlap = a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  assert.ok(!overlap, `${label}: bubble covers the title ${JSON.stringify(r)}`);
}

async function run(width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', locale: 'th-TH' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/god/me')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'inspect:use'] }) });
    return route.abort();
  });
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.02, y: 0.0 }));
    sessionStorage.setItem('seeded', '1');
  }, seed);
  const name = `${width}x${height}`;
  const shot = async (label) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, `header-${name}-${label}.png`) });
  };
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  const float = page.locator('[data-testid="god-float"]');
  await float.waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  for (const [game, ready] of [['connecting-star', 'cs-intro'], ['stirfry-grandma', 'sfg-invite']]) {
    await float.tap();
    await page.locator('[data-testid="god-float-lab"]').tap({ timeout: 5000 });
    await page.locator(`[data-testid="god-lab-${game}"]`).waitFor({ timeout: 5000 });
    await clear(page, `${name} lab list`);
    await page.locator(`[data-testid="god-lab-${game}"]`).tap();
    await page.locator(`[data-testid="${ready}"]`).waitFor({ timeout: 20000 });
    await clear(page, `${name} ${game}`);
    await shot(game);
    await page.locator('[data-testid="lab-close"]').tap();
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    await page.locator('[data-testid="god-lab-close"]').tap({ timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(300);
  }
  assert.deepEqual(errors, [], 'no page errors');
  console.log(`ok ${name}: lab titles clear of the GOD bubble`);
  await ctx.close();
}

await run(412, 915);
await run(360, 800);
await browser.close();
console.log('ok labHeader e2e');
