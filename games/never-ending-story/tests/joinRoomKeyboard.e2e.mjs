// Join-room (and other input dialogs) must stay above a simulated software keyboard.
// Shrinks the visual viewport via window.__NES_VISIBLE_FRAME__ at 412x915.
//   BASE=http://127.0.0.1:4271/never/ CHROME=/usr/bin/google-chrome-stable \
//     SHOTS=/workspace/nes-tools/work/neg-57-kbd/qa node tests/joinRoomKeyboard.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4271/never/';
const SHOTS = process.env.SHOTS ?? '/tmp/nes-kbd-e2e';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
mkdirSync(SHOTS, { recursive: true });

const W = 412;
const H = 915;
const KB = Number(process.env.KB ?? 450);
const VISIBLE = H - KB;
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const nav = { screen: 'player-room', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'hub', schema: 2, practice: false };
const save = JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
    difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], nav,
  },
});

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });
let step = 0;
const ok = (m) => console.log(`ok ${++step} ${m}`);

async function open({ width = W, height = H, standalone = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    locale: 'th-TH',
    userAgent: ANDROID,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', (r) => r.abort());
  await page.addInitScript(([s, stand]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId: 'e2e-kbd', nickname: 'นักสืบ' }));
    sessionStorage.setItem('seeded', '1');
    if (stand) {
      const orig = window.matchMedia.bind(window);
      window.matchMedia = (query) => {
        if (String(query).includes('display-mode: standalone')) {
          return { matches: true, media: query, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } };
        }
        return orig(query);
      };
    }
  }, [save, standalone]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  return { ctx, page, errors };
}

async function simulateKeyboard(page, { width = W, visible = VISIBLE } = {}) {
  return page.evaluate(({ width, visible }) => {
    window.__NES_VISIBLE_FRAME__ = { top: 0, left: 0, width, height: visible };
    window.dispatchEvent(new Event('nes-visible-frame'));
    window.visualViewport?.dispatchEvent(new Event('resize'));
    return new Promise((resolve) => requestAnimationFrame(() => {
      resolve(document.querySelector('[data-keyboard-lifted]')?.getAttribute('data-keyboard-lifted') ?? null);
    }));
  }, { width, visible });
}

function boxOf(page, sel, visible) {
  return page.evaluate(({ sel, visible }) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      top: r.top, bottom: r.bottom, left: r.left, right: r.right,
      fullyVisible: r.top >= -0.5 && r.bottom <= visible + 0.5 && r.height > 0,
    };
  }, { sel, visible });
}

// ---- 1. 412x915 portrait: code boxes and action buttons stay in the visible viewport ----
{
  const { ctx, page, errors } = await open();
  await page.waitForSelector('[data-testid="join-room-btn"]', { timeout: 20000 });
  await page.locator('[data-testid="join-room-btn"]').click();
  await page.waitForSelector('[data-testid="join-room"]');
  await page.locator('[data-testid="join-room-code"]').click();
  const lifted = await simulateKeyboard(page);
  assert.ok(lifted, `dialog should lift, got ${lifted}`);
  const boxes = await boxOf(page, '[data-testid="join-room"] .boxes', VISIBLE);
  const go = await boxOf(page, '[data-testid="join-room-go"]', VISIBLE);
  const cancel = await boxOf(page, '[data-testid="join-room"] .ghost', VISIBLE);
  assert.ok(boxes?.fullyVisible, `code boxes outside visible viewport ${JSON.stringify(boxes)}`);
  assert.ok(go?.fullyVisible, `join button outside visible viewport ${JSON.stringify(go)}`);
  assert.ok(cancel?.fullyVisible, `cancel button outside visible viewport ${JSON.stringify(cancel)}`);
  await page.screenshot({ path: join(SHOTS, 'e2e-join-412x915.png') });
  assert.equal(errors.length, 0, errors.join('\n'));
  await ctx.close();
  ok('join-room 412x915 stays above the keyboard');
}

// ---- 2. Installed PWA (standalone) still lifts; no page errors ----
{
  const { ctx, page, errors } = await open({ standalone: true });
  await page.waitForSelector('[data-testid="join-room-btn"]', { timeout: 20000 });
  await page.locator('[data-testid="join-room-btn"]').click();
  await page.waitForSelector('[data-testid="join-room-code"]');
  await page.locator('[data-testid="join-room-code"]').click();
  const lifted = await simulateKeyboard(page);
  assert.ok(lifted, 'standalone should still lift');
  const boxes = await boxOf(page, '[data-testid="join-room"] .boxes', VISIBLE);
  const go = await boxOf(page, '[data-testid="join-room-go"]', VISIBLE);
  assert.ok(boxes?.fullyVisible && go?.fullyVisible, `standalone coverage ${JSON.stringify({ boxes, go })}`);
  assert.equal(errors.length, 0, errors.join('\n'));
  await ctx.close();
  ok('standalone PWA still lifts');
}

// ---- 3. Landscape 915x412: dialog stays in the shrunken visual viewport ----
{
  const lw = 915, lh = 412, lkb = 180, lvis = lh - lkb;
  const { ctx, page, errors } = await open({ width: lw, height: lh });
  await page.waitForSelector('[data-testid="join-room-btn"]', { timeout: 20000 });
  const continueBtn = page.locator('[data-testid="minigame-compat-continue"]');
  if (await continueBtn.count()) {
    await continueBtn.click();
    await page.waitForSelector('[data-testid="minigame-compat-overlay"]', { state: 'hidden' });
  }
  await page.locator('[data-testid="join-room-btn"]').click();
  await page.waitForSelector('[data-testid="join-room-code"]');
  await page.locator('[data-testid="join-room-code"]').click();
  const lifted = await simulateKeyboard(page, { width: lw, visible: lvis });
  assert.ok(lifted, 'landscape should lift');
  const boxes = await boxOf(page, '[data-testid="join-room"] .boxes', lvis);
  const go = await boxOf(page, '[data-testid="join-room-go"]', lvis);
  const cancel = await boxOf(page, '[data-testid="join-room"] .ghost', lvis);
  assert.ok(boxes?.fullyVisible, `landscape boxes ${JSON.stringify(boxes)}`);
  assert.ok(go?.fullyVisible, `landscape go ${JSON.stringify(go)}`);
  assert.ok(cancel?.fullyVisible, `landscape cancel ${JSON.stringify(cancel)}`);
  await page.screenshot({ path: join(SHOTS, 'e2e-join-915x412.png') });
  assert.equal(errors.length, 0, errors.join('\n'));
  await ctx.close();
  ok('landscape 915x412 stays in the visible viewport');
}

// ---- 4. Settings rename field also lifts (reusable helper) ----
{
  const { ctx, page, errors } = await open();
  await page.waitForSelector('[data-testid="hud-settings"]', { timeout: 20000 });
  await page.locator('[data-testid="hud-settings"]').click();
  await page.waitForSelector('[data-testid="settings-name-edit"]');
  await page.locator('[data-testid="settings-name-edit"]').click();
  await page.waitForSelector('[data-testid="settings-name-input"]');
  await page.locator('[data-testid="settings-name-input"]').click();
  const lifted = await simulateKeyboard(page);
  assert.ok(lifted, 'settings dialog should lift');
  const input = await boxOf(page, '[data-testid="settings-name-input"]', VISIBLE);
  const saveBtn = await boxOf(page, '[data-testid="settings-name-save"]', VISIBLE);
  assert.ok(input?.fullyVisible, `settings name input ${JSON.stringify(input)}`);
  assert.ok(saveBtn?.fullyVisible, `settings save ${JSON.stringify(saveBtn)}`);
  await page.screenshot({ path: join(SHOTS, 'e2e-settings-412x915.png') });
  assert.equal(errors.length, 0, errors.join('\n'));
  await ctx.close();
  ok('settings rename field stays above the keyboard');
}

await browser.close();
console.log(`joinRoomKeyboard e2e ok (${step} cases)`);
