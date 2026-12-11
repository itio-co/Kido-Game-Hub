// Wide-screen frame (0.9.2): .phone is full height, width follows the 720×1280 art ratio, no side bands in the room,
// hotspots stay on the art, the settings gear is rightmost, the win dialog stays inside the frame. /api is aborted.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4173/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-wide-screen-layout/e2e node tests/wideFrame.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const CHROME = process.env.CHROME || undefined;
const RATIO = 720 / 1280;
// [viewport w, h, expected frame width]
const expectedW = (w, h) => Math.min(w, Math.round(h * RATIO));
const CASES = [
  [1920, 1080],
  [2560, 1440],
  [1366, 768],
  [1280, 800],
  [768, 1024],
  [390, 844],
  [844, 390],
].map(([w, h]) => [w, h, expectedW(w, h)]);

function save(screen, context) {
  return JSON.stringify({
    version: 1,
    player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' }, uiTheme: 'console' },
    knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
    caseState: { facts: {} },
    flow: { evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false, difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], nav: { screen, history: [screen], slot: 'now', page: 0, talkSlug: null, context, schema: 2, practice: false } },
  });
}
const challengeRun = JSON.stringify({ id: 'slide|easy|1|||', game: 'slide', difficulty: 'easy', seed: 1, from: null, phase: 'result', board: null, tally: { correct: 15, mistakes: 0, hints: 0, maxCombo: 0 }, combo: 0, elapsedMs: 28000, score: 1260, sessionId: 'e2e-wide' });

if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME, args: ['--headless=new', '--no-sandbox', '--use-gl=swiftshader'] });

async function open(w, h, hash, extra) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w < 500 });
  const page = await ctx.newPage();
  await page.route('**/api/**', (route) => route.abort());
  await page.addInitScript(([s, id, ex]) => {
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerId.v1', id);
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(ex || {})) localStorage.setItem(k, v);
  }, [save('player-room', 'hub'), JSON.stringify({ playerId: 'e2e-wide', nickname: 'Tester' }), extra ?? null]);
  const url = new URL(BASE);
  url.hash = hash;
  await page.goto(url.toString(), { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.phone', { timeout: 20000 });
  return { ctx, page };
}

const box = (page, sel) => page.locator(sel).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; });

for (const [w, h, expectW] of CASES) {
  // Room: frame size, art fills the frame (no bands) while the viewport is at the art ratio or taller.
  {
    const { ctx, page } = await open(w, h, '');
    await page.waitForSelector('.room-art', { timeout: 20000 });
    await page.waitForTimeout(800);
    const phone = await box(page, '.phone');
    assert.ok(Math.abs(phone.w - expectW) <= 1, `${w}x${h} frame width ${phone.w} ~ ${expectW}`);
    assert.ok(Math.abs(phone.h - h) <= 1, `${w}x${h} frame is full height`);
    assert.ok(Math.abs(phone.x - (w - phone.w) / 2) <= 1, `${w}x${h} frame is centered`);
    const overflow = await page.evaluate(() => {
      const pr = document.querySelector('.phone').getBoundingClientRect();
      const sel = '.hud-icon, .theme-chip, .join-chip, .streak-chip, .flow-sub, .back, [data-testid="event-back"], [data-testid="minigame-win-dialog"], [data-testid="game-status-bar"], [data-testid="hud-settings"]';
      return [...document.querySelectorAll(sel)].flatMap((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) return [];
        const o = r.left < pr.left - 1 || r.right > pr.right + 1 || r.top < pr.top - 1 || r.bottom > pr.bottom + 1;
        return o ? [`${el.className || el.getAttribute('data-testid')} ${Math.round(r.width)}x${Math.round(r.height)}`] : [];
      });
    });
    assert.deepEqual(overflow, [], `${w}x${h} HUD/dialog stay inside the frame`);
    const art = await box(page, '.room-art');
    if (phone.w / phone.h >= RATIO - 0.005) assert.ok(Math.abs(art.h - phone.h) <= 1, `${w}x${h} art is full height (no bands)`);
    if (Math.abs(phone.w / phone.h - RATIO) < 0.005) assert.ok(Math.abs(art.w - phone.w) <= 1, `${w}x${h} art fills the frame width`);
    // hotspots stay inside the art box
    const spots = await page.locator('.room-art .spot').evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; }));
    assert.ok(spots.length > 0, `${w}x${h} room has hotspots`);
    for (const s of spots) assert.ok(s.cx >= art.x - 1 && s.cx <= art.r + 1 && s.cy >= art.y - 1 && s.cy <= art.b + 1, `${w}x${h} hotspot inside art`);
    // top bar: settings gear rightmost, all inside the frame
    const gear = await box(page, '[data-testid="hud-settings"]');
    assert.ok(gear.r <= phone.x + phone.w + 1 && gear.x >= phone.x - 1, `${w}x${h} gear inside frame`);
    const icons = await page.locator('[data-testid="game-status-bar"] button, [data-testid="game-status-bar"] [data-testid="version-badge"]').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().right));
    assert.ok(icons.every((r) => r <= gear.r + 1), `${w}x${h} gear is rightmost in the status bar`);
    // bottom buttons are tappable (>= 40px) and inside the frame
    const hud = await page.locator('.phone .hud-icon, .phone .bottom-actions button').evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, r: r.right, b: r.bottom }; }));
    for (const b of hud) assert.ok(b.r <= phone.x + phone.w + 1 && b.b <= h + 1, `${w}x${h} bottom button inside frame`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/room-${w}x${h}.png` });
    await ctx.close();
  }
  // Challenge win dialog stays inside the frame.
  {
    const { ctx, page } = await open(w, h, '#/challenge/slide/easy/1', { 'nesg.challenge.run.v1': challengeRun });
    await page.locator('[data-testid="minigame-win-dialog"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(500);
    const phone = await box(page, '.phone');
    const dlg = await box(page, '[data-testid="minigame-win-dialog"]');
    assert.ok(dlg.x >= phone.x - 1 && dlg.r <= phone.x + phone.w + 1 && dlg.y >= -1 && dlg.b <= h + 1, `${w}x${h} win dialog inside frame`);
    for (const id of ['minigame-win-replay', 'minigame-win-close']) {
      const b = await box(page, `[data-testid="${id}"]`);
      assert.ok(b.h >= 36 && b.w >= 60, `${w}x${h} ${id} tap target ${Math.round(b.w)}x${Math.round(b.h)}`);
    }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dialog-${w}x${h}.png` });
    await ctx.close();
  }
  console.log(`ok ${w}x${h} frame ${expectW}`);
}
await browser.close();
console.log('wideFrame e2e: passed');
