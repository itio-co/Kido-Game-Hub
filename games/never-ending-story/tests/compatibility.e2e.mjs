// Orientation gates in a real browser: landscape minigame continue/exit are in piano.e2e.mjs.
// This file covers portrait story scenes on a landscape phone, and that desktop is not blocked.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4175/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-tools/work/neg-47-rotate-cancel/qa \
//     node tests/compatibility.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4175/';
const SHOTS = process.env.SHOTS ?? '/workspace/nes-tools/work/neg-56-pwa-rotate/qa';
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36';
const PHONE_LAND = { width: 844, height: 390 };
const PHONE_PORT = { width: 390, height: 844 };

function playerSave(nav = { screen: 'player-room', history: ['player-room'], context: 'hub' }) {
  return JSON.stringify({
    version: 1,
    player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, locale: 'th', calendarTheme: null, decor: {}, room: { calendar: 'original' } },
    knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
    caseState: { facts: {} },
    flow: {
      evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
      difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
      nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, ...nav },
    },
  });
}
const playerId = JSON.stringify({ playerId: 'e2e-compat', nickname: 'Tester' });

mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function open({ viewport, mobile = true, save = playerSave(), hash = '', standalone = false } = {}) {
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: 2,
    hasTouch: mobile,
    isMobile: mobile,
    userAgent: mobile ? PHONE_UA : undefined,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', (route) => route.abort());
  if (standalone) await stubStandaloneOrientation(page);
  await page.addInitScript(([body, id]) => {
    localStorage.setItem('nesg.player.v1', body);
    localStorage.setItem('nesg.playerId.v1', id);
    sessionStorage.setItem('seeded', '1');
  }, [save, playerId]);
  const url = new URL(BASE);
  if (hash) url.hash = hash;
  await page.goto(url.toString(), { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.phone', { timeout: 15000 });
  return { ctx, page, errors };
}

const shot = (page, name) => page.screenshot({ path: join(SHOTS, name), type: 'png' });

const q = (page, id) => page.locator(`[data-testid="${id}"]`);

/** Wrapped lines of the rotate prompt must not sit on top of each other (Wish #19). */
async function assertPromptReadable(page) {
  const report = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="minigame-compat-overlay"]');
    if (!root) return { ok: false, reason: 'missing overlay' };
    const nodes = [
      root.querySelector('h2'),
      root.querySelector('#minigame-compat-detail'),
      root.querySelector('.hint'),
      root.querySelector('[data-testid="minigame-compat-continue"]'),
      root.querySelector('[data-testid="minigame-compat-exit"]'),
    ].filter(Boolean);
    const boxes = nodes.map((el) => {
      const r = el.getBoundingClientRect();
      const lines = [...el.getClientRects()].map((line) => ({ top: line.top, bottom: line.bottom, left: line.left, right: line.right }));
      return { id: el.getAttribute('data-testid') || el.tagName, text: (el.textContent || '').trim(), top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, lines };
    });
    const frame = root.getBoundingClientRect();
    return { ok: true, boxes, frame: { top: frame.top, bottom: frame.bottom, left: frame.left, right: frame.right }, text: root.innerText };
  });
  assert.equal(report.ok, true, report.reason ?? 'overlay');
  for (const box of report.boxes) {
    assert.ok(box.height >= 8, `${box.id} collapsed (${box.text})`);
    for (let i = 1; i < box.lines.length; i++) {
      assert.ok(box.lines[i].top >= box.lines[i - 1].bottom - 1, `${box.id} lines overlap in "${box.text}"`);
    }
  }
  for (let i = 1; i < report.boxes.length; i++) {
    const prev = report.boxes[i - 1];
    const cur = report.boxes[i];
    assert.ok(cur.top >= prev.bottom - 1, `${cur.id} overlaps ${prev.id}`);
  }
  const title = report.boxes.find((b) => b.id === 'H2');
  assert.ok(title && title.text.includes('กรุณาหมุนจอ'), `title was ${title?.text}`);
  assert.equal(title.lines.length, 1, `rotate title should stay one line, got ${title.lines.length}: ${title.text}`);
  assert.ok(title.right <= report.frame.right + 1 && title.left >= report.frame.left - 1, `title overflows the frame (${title.left}–${title.right} vs ${report.frame.left}–${report.frame.right})`);
  assert.ok(report.text.includes('หมุนโทรศัพท์เป็นแนวตั้ง'), 'rotate-to-portrait copy');
}

/** Installed-PWA display mode plus a stub Screen Orientation API that records lock/unlock. */
async function stubStandaloneOrientation(page) {
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query) => {
      if (typeof query === 'string' && (query.includes('display-mode: standalone') || query.includes('display-mode: fullscreen') || query.includes('display-mode: minimal-ui'))) {
        return {
          matches: query.includes('display-mode: standalone') || query.includes('display-mode: fullscreen'),
          media: query,
          onchange: null,
          addEventListener() {},
          removeEventListener() {},
          addListener() {},
          removeListener() {},
          dispatchEvent() { return false; },
        };
      }
      return original(query);
    };
    const calls = [];
    const orientation = {
      type: 'portrait-primary',
      angle: 0,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      lock: async (type) => { calls.push({ op: 'lock', type }); },
      unlock: () => { calls.push({ op: 'unlock' }); },
    };
    Object.defineProperty(screen, 'orientation', { configurable: true, get: () => orientation });
    window.__orientationCalls = calls;
  });
}

async function orientationCalls(page) {
  return page.evaluate(() => window.__orientationCalls ?? []);
}


// ---------------------------------------------------------------- landscape phone on the hub: rotate-to-portrait overlay
{
  const { ctx, page, errors } = await open({ viewport: PHONE_LAND });
  const overlay = q(page, 'minigame-compat-overlay');
  await overlay.waitFor({ state: 'visible', timeout: 8000 });
  assert.equal(await overlay.getAttribute('data-issue'), 'orientation');
  assert.equal(await overlay.getAttribute('data-need'), 'portrait');
  const text = await overlay.innerText();
  assert.ok(text.includes('กรุณาหมุนจอ'), 'Thai rotate title');
  assert.ok(text.includes('หมุนโทรศัพท์เป็นแนวตั้ง'), 'rotate to portrait copy');
  assert.ok((await q(page, 'minigame-compat-continue').innerText()).includes('เล่นต่อแนวนอน'), 'continue in landscape');
  assert.equal(await overlay.getAttribute('data-allow-continue'), '1', 'hub still offers continue');
  assert.equal(await q(page, 'minigame-compat-exit').count(), 0, 'hub has no exit (already home)');
  await assertPromptReadable(page);
  await shot(page, '7-hub-landscape-compat-overlay.png');
  await page.setViewportSize(PHONE_PORT);
  await overlay.waitFor({ state: 'hidden', timeout: 8000 });
  await page.locator('[data-testid="game-status-bar"]').waitFor({ state: 'visible', timeout: 5000 });
  await shot(page, '7b-hub-after-rotate-portrait.png');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
}

// ---------------------------------------------------------------- continue in landscape on the hub; stays dismissed
{
  const { ctx, page, errors } = await open({ viewport: PHONE_LAND });
  const overlay = q(page, 'minigame-compat-overlay');
  await overlay.waitFor({ state: 'visible', timeout: 8000 });
  await q(page, 'minigame-compat-continue').click();
  await overlay.waitFor({ state: 'hidden', timeout: 8000 });
  await shot(page, '7c-hub-landscape-continue.png');
  await page.setViewportSize({ width: 860, height: 400 });
  await page.waitForTimeout(250);
  assert.equal(await q(page, 'minigame-compat-overlay').count(), 0, 'stays dismissed after landscape resize');
  await page.locator('[data-testid="game-status-bar"]').waitFor({ state: 'visible', timeout: 5000 });
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
}

// ---------------------------------------------------------------- practice in landscape: exit uses back (returns to hub, overlay remains)
{
  const { ctx, page, errors } = await open({
    viewport: PHONE_LAND,
    save: playerSave({ screen: 'practice', history: ['player-room'], context: 'practice', practice: true }),
  });
  const overlay = q(page, 'minigame-compat-overlay');
  await overlay.waitFor({ state: 'visible', timeout: 8000 });
  assert.ok((await q(page, 'minigame-compat-continue').innerText()).includes('เล่นต่อแนวนอน'));
  await q(page, 'minigame-compat-exit').waitFor({ state: 'visible', timeout: 5000 });
  await shot(page, '7d-practice-landscape-overlay.png');
  await q(page, 'minigame-compat-exit').click();
  await q(page, 'minigame-compat-exit').waitFor({ state: 'hidden', timeout: 8000 });
  await overlay.waitFor({ state: 'visible', timeout: 8000 });
  assert.equal(await q(page, 'minigame-compat-exit').count(), 0, 'hub after back has no exit');
  await page.locator('[data-testid="game-status-bar"]').waitFor({ state: 'visible', timeout: 5000 });
  await shot(page, '7e-practice-exit-to-hub-overlay.png');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
}

// ---------------------------------------------------------------- desktop short window is not blocked
{
  const { ctx, page, errors } = await open({ viewport: PHONE_LAND, mobile: false });
  await page.waitForTimeout(600);
  assert.equal(await q(page, 'minigame-compat-overlay').count(), 0, 'desktop is not orientation-gated');
  await page.locator('[data-testid="game-status-bar"]').waitFor({ state: 'visible', timeout: 8000 });
  await shot(page, '7f-desktop-landscape-no-overlay.png');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
}

// ---------------------------------------------------------------- standalone PWA: hub must not lock portrait (rotation stays free)
{
  const { ctx, page, errors } = await open({ viewport: PHONE_LAND, standalone: true });
  const overlay = q(page, 'minigame-compat-overlay');
  await overlay.waitFor({ state: 'visible', timeout: 8000 });
  assert.equal(await overlay.getAttribute('data-need'), 'portrait');
  const calls = await orientationCalls(page);
  assert.equal(calls.filter((c) => c.op === 'lock' && c.type === 'portrait').length, 0, `no portrait lock in standalone, got ${JSON.stringify(calls)}`);
  assert.ok(calls.some((c) => c.op === 'lock' && c.type === 'any'), `hub locks any so a stale WebAPK portrait default cannot pin the window, got ${JSON.stringify(calls)}`);
  await shot(page, '8-standalone-hub-no-portrait-lock.png');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
}

// ---------------------------------------------------------------- standalone PWA: piano locks landscape and unlocks on leave
{
  const { ctx, page, errors } = await open({ viewport: PHONE_LAND, standalone: true, hash: '#/play/piano' });
  await page.waitForSelector('[data-testid="piano"]', { timeout: 15000 });
  await page.waitForTimeout(400);
  let calls = await orientationCalls(page);
  assert.ok(calls.some((c) => c.op === 'lock' && c.type === 'landscape'), `piano locks landscape, got ${JSON.stringify(calls)}`);
  assert.equal(calls.filter((c) => c.op === 'lock' && c.type === 'portrait').length, 0, 'piano must not lock portrait');
  await shot(page, '8b-standalone-piano-landscape-lock.png');
  await q(page, 'game-status-back').click();
  await page.waitForSelector('[data-testid="piano"]', { state: 'detached', timeout: 8000 });
  await page.waitForTimeout(400);
  calls = await orientationCalls(page);
  const lastLandscapeIdx = calls.findIndex((c) => c.op === 'lock' && c.type === 'landscape');
  const lastAnyAfter = calls.findIndex((c, i) => i > lastLandscapeIdx && c.op === 'lock' && c.type === 'any');
  assert.ok(lastAnyAfter > lastLandscapeIdx, `leaving piano locks any (not unlock, which would restore a stale portrait WebAPK), got ${JSON.stringify(calls)}`);
  assert.equal(calls.filter((c) => c.op === 'lock' && c.type === 'portrait').length, 0, 'hub after piano still does not lock portrait');
  await shot(page, '8c-standalone-piano-exit-unlock.png');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
}

// ---------------------------------------------------------------- Wish #19: streak sheet is portrait-only (no continue in landscape)
{
  const { ctx, page, errors } = await open({ viewport: PHONE_PORT });
  await q(page, 'streak-btn').waitFor({ state: 'visible', timeout: 8000 });
  await q(page, 'streak-btn').click();
  await q(page, 'streak-panel').waitFor({ state: 'visible', timeout: 8000 });
  assert.equal(await q(page, 'minigame-compat-overlay').count(), 0, 'portrait streak has no rotate prompt');
  await shot(page, '19-streak-portrait.png');
  await page.setViewportSize(PHONE_LAND);
  const overlay = q(page, 'minigame-compat-overlay');
  await overlay.waitFor({ state: 'visible', timeout: 8000 });
  assert.equal(await overlay.getAttribute('data-need'), 'portrait');
  assert.equal(await overlay.getAttribute('data-allow-continue'), '0', 'streak refuses continue');
  assert.equal(await q(page, 'minigame-compat-continue').count(), 0, 'no continue-in-landscape on streak');
  await q(page, 'minigame-compat-exit').waitFor({ state: 'visible', timeout: 5000 });
  await assertPromptReadable(page);
  await shot(page, '19-streak-landscape-no-continue.png');
  await page.setViewportSize(PHONE_PORT);
  await overlay.waitFor({ state: 'hidden', timeout: 8000 });
  await q(page, 'streak-panel').waitFor({ state: 'visible', timeout: 5000 });
  await shot(page, '19b-streak-back-to-portrait.png');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
}

// ---------------------------------------------------------------- a hub bypass does not let the streak sheet stay in landscape
{
  const { ctx, page, errors } = await open({ viewport: PHONE_LAND });
  const overlay = q(page, 'minigame-compat-overlay');
  await overlay.waitFor({ state: 'visible', timeout: 8000 });
  await q(page, 'minigame-compat-continue').click();
  await overlay.waitFor({ state: 'hidden', timeout: 8000 });
  await q(page, 'streak-btn').click();
  await overlay.waitFor({ state: 'visible', timeout: 8000 });
  assert.equal(await q(page, 'minigame-compat-continue').count(), 0, 'remembered hub bypass does not open streak in landscape');
  await assertPromptReadable(page);
  await shot(page, '19c-streak-ignores-hub-bypass.png');
  await q(page, 'minigame-compat-exit').click();
  await q(page, 'streak-panel').waitFor({ state: 'hidden', timeout: 8000 });
  await overlay.waitFor({ state: 'hidden', timeout: 8000 });
  await page.locator('[data-testid="game-status-bar"]').waitFor({ state: 'visible', timeout: 5000 });
  assert.equal(await q(page, 'minigame-compat-overlay').count(), 0, 'hub bypass still holds after closing streak');
  await shot(page, '19d-hub-bypass-after-streak.png');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
}

await browser.close();
console.log(`compatibility e2e: passed (shots in ${SHOTS})`);
