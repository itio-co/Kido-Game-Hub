// Connecting Star lab (GDP-0002): GOD opens it from the GOD float Lab menu and clears one constellation;
// the first clear grants first-clear:connecting-star and shows the shared achievement page. /api is mocked.
// 412x915 (touch) and 1280x800. Not in `npm test` (needs a browser and a static or Vite server):
//   BASE=http://127.0.0.1:4391/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-connecting-star node tests/connectingStar.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const PUZZLES = JSON.parse(readFileSync(new URL('../src/modules/connecting-star/constellations.json', import.meta.url), 'utf8'));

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

async function run(name, width, height, mobile) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block', locale: 'th-TH' });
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
    // park the GOD bubble on the lab header so it never sits on a star
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.02, y: 0.0 }));
    sessionStorage.setItem('seeded', '1');
  }, seed);
  let n = 0;
  const shot = async (label) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(SHOTS, `${name}-${String(++n).padStart(2, '0')}-${label}.png`) });
  };
  const noOverflow = async (label) => {
    const o = await page.evaluate(() => { const s = document.querySelector('[data-testid="cs-stage"]'); return s ? { sw: s.scrollWidth, w: s.clientWidth, sh: s.scrollHeight, h: s.clientHeight } : null; });
    assert.ok(o && o.sw <= o.w + 1 && o.sh <= o.h + 1, `${name} ${label}: stage overflows ${JSON.stringify(o)}`);
  };

  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  const float = page.locator('[data-testid="god-float"]');
  await float.waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  await float.click();
  await page.locator('[data-testid="god-float-lab"]').click({ timeout: 5000 });
  const entry = page.locator('[data-testid="god-lab-connecting-star"]');
  await entry.waitFor({ timeout: 5000 });
  assert.match(await entry.innerText(), /โยงดาว/);
  await shot('lab-list');
  await entry.click();

  // Intro: invite, difficulty, constellation picker
  await page.locator('[data-testid="cs-intro"]').waitFor({ timeout: 20000 });
  assert.equal(await page.locator('[data-testid="lab-badge"]').textContent(), 'LAB');
  assert.equal(await page.locator('[data-testid="cs-puzzle"]').inputValue(), 'house', 'lab opens on the easy house');
  await shot('intro');
  await page.locator('[data-testid="cs-accept"]').click();
  await page.locator('[data-testid="cs-lie"]').waitFor();
  await shot('lie-down');
  await page.locator('[data-testid="cs-stage"][data-phase="play"]').waitFor({ timeout: 5000 });

  // Play: house on easy (outline + name, 2 decoys). Hint button sits at the right of the name bar.
  const P = PUZZLES.house;
  assert.equal(await page.locator('[data-testid="cs-star"]').count(), P.stars.length + 2);
  assert.match(await page.locator('[data-testid="cs-name"]').innerText(), /บ้าน/);
  assert.equal(await page.locator('[data-testid="cs-outline"] line').count(), P.edges.length, 'easy shows the faint outline');
  const hintBox = await page.locator('[data-testid="cs-hint"]').boundingBox();
  const nameBox = await page.locator('[data-testid="cs-name"]').boundingBox();
  assert.ok(hintBox.x > nameBox.x, 'hint is right of the name');
  await noOverflow('play');
  await shot('play-empty');

  const center = async (i) => { const b = await page.locator(`[data-star="${i}"] .dot`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  // 1) drag one line with the mouse
  const [a, b] = P.edges[0];
  const pa = await center(a); const pb = await center(b);
  await page.mouse.move(pa[0], pa[1]); await page.mouse.down();
  await page.mouse.move((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, { steps: 4 });
  await page.mouse.move(pb[0] + 3, pb[1] - 2, { steps: 4 });
  await page.mouse.up();
  await page.locator('[data-testid="cs-line"]').first().waitFor();
  assert.equal(await page.locator('[data-testid="cs-line"]').count(), 1, 'drag draws a line');
  // 2) check too early: missing count
  await page.locator('[data-testid="cs-check"]').click();
  assert.match(await page.locator('[data-testid="cs-msg"]').innerText(), new RegExp(`ยังขาดอีก ${P.edges.length - 1} เส้น`));
  // 3) one hint: draws... step 1 only blinks a star
  await page.locator('[data-testid="cs-hint"]').click();
  assert.equal(await page.locator('.star.blink').count(), 1, 'hint 1 blinks a start star');
  assert.match(await page.locator('[data-testid="cs-hint"]').innerText(), /\(2\)/);
  await shot('hint-blink');
  // 4) a wrong line to a decoy, removed by tapping it
  const decoy = P.stars.length;
  await page.locator(`[data-star="${P.edges[1][0]}"] .dot`).click();
  await page.locator(`[data-star="${decoy}"] .dot`).click();
  assert.equal(await page.locator('[data-testid="cs-line"]').count(), 2);
  await page.locator('[data-testid="cs-undo"]').click();
  assert.equal(await page.locator('[data-testid="cs-line"]').count(), 1, 'undo removes the last line');
  // 5) tap-tap the rest
  for (const [x, y] of P.edges.slice(1)) {
    await page.locator(`[data-star="${x}"] .dot`).click();
    await page.locator(`[data-star="${y}"] .dot`).click();
  }
  assert.equal(await page.locator('[data-testid="cs-line"]').count(), P.edges.length);
  await shot('play-done');
  await page.locator('[data-testid="cs-check"]').click();

  // Win: glowing figure, stars from hints (1 hint = 2 stars), sticker
  await page.locator('[data-testid="cs-reveal"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="cs-stars"] .on').count(), 2);
  assert.match(await page.locator('[data-testid="cs-sticker"]').innerText(), /สติกเกอร์กลุ่มดาวบ้าน/);
  assert.match(await page.locator('[data-testid="lab-meta"]').innerText(), /lab · house · won · easy · 2/);
  await noOverflow('reveal');
  await shot('win');

  // First clear: the shared achievement page, then the next constellation
  await page.locator('[data-testid="cs-again"]').click();
  await page.locator('[data-testid="first-clear-page"]').waitFor({ timeout: 5000 });
  await shot('first-clear');
  const saved = await page.evaluate(() => localStorage.getItem('nesg.player.v1') ?? '');
  assert.ok(saved.includes('first-clear:connecting-star'), 'first clear is in the save');
  await page.locator('[data-testid="first-clear-page"] button').first().click();
  await page.locator('[data-testid="cs-stage"][data-phase="play"][data-puzzle="fish"]').waitFor({ timeout: 5000 });
  await shot('next-fish');

  // Second clear (fish, no hints) does not show the page again
  for (const [x, y] of PUZZLES.fish.edges) {
    await page.locator(`[data-star="${x}"] .dot`).click();
    await page.locator(`[data-star="${y}"] .dot`).click();
  }
  await page.locator('[data-testid="cs-check"]').click();
  await page.locator('[data-testid="cs-reveal"]').waitFor();
  assert.equal(await page.locator('[data-testid="cs-stars"] .on').count(), 3);
  await page.locator('[data-testid="cs-close"]').click();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('[data-testid="first-clear-page"]').count(), 0, 'page only once');
  assert.deepEqual(errors, [], 'no page errors');
  console.log(`ok ${name}: lab entry, drag + tap lines, check, hint, undo, win, first clear once`);
  await ctx.close();
}

await run('412x915', 412, 915, true);
await run('1280x800', 1280, 800, false);
await browser.close();
console.log('ok connectingStar e2e');
