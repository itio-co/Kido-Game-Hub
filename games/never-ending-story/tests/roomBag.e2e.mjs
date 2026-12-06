// The bag button in the player room (above the streak chip) opens the bag with the kept items. 1.3.0 gamification: Streak Coins are no longer
// shown: a wallet that still holds coins (the server answers 30) adds no dot and no stack, the app does not even ask for the wallet, and an
// unlock in a streak reply shows a toast without a coin. API mocked.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4173/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-088-shots/gam node tests/roomBag.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const W = 473;
const H = 1024;
const FAKE_BEARER = 'e2e-fake-bearer-not-real';
const VIEW = {
  count: 7, best: 7, batteries: 2, maxBatteries: 2, totalWins: 9, today: '2026-12-03', state: 'done', refillIn: 0,
  days: [{ date: '2026-11-30', kind: 'win' }, { date: '2026-12-01', kind: 'win' }, { date: '2026-12-02', kind: 'win' }, { date: '2026-12-03', kind: 'win' }],
};

function seed(storage = []) {
  return JSON.stringify({
    version: 1,
    player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
    knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
    caseState: { facts: {} },
    flow: {
      evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
      difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], storage,
      nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, screen: 'player-room', history: [], context: 'hub' },
    },
  });
}

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function shot(page, name) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, name), type: 'png', fullPage: false });
}

async function open({ coins = 0, storage = [] } = {}) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  const seen = { wallet: 0 };
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/api/health')) return json({ ok: true });
    if (url.pathname.endsWith('/api/players/me/streak')) return json({ ok: true, streak: { view: VIEW, token: null, check: 'ok', counted: false, refilled: false } });
    if (url.pathname.endsWith('/api/players/me/wallet')) {
      seen.wallet += 1;
      return json({ ok: true, wallet: { balances: coins ? { 'streak-coin': coins } : {}, recent: [] } });
    }
    return route.abort();
  });
  await page.addInitScript(([s, token]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerToken.v1', token);
    sessionStorage.setItem('seeded', '1');
  }, [seed(storage), FAKE_BEARER]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="room-bag-btn"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  return { ctx, page, seen };
}

// 1. Room: bag button sits right above the streak chip, inside the screen; a stored coin balance of 30 is NOT shown (no dot, no wallet request).
{
  const { ctx, page, seen } = await open({ coins: 30, storage: ['album-photo'] });
  const bag = await page.locator('[data-testid="room-bag-btn"]').boundingBox();
  const chip = await page.locator('[data-testid="streak-btn"]').boundingBox();
  assert.ok(bag && chip);
  assert.ok(bag.y + bag.height <= chip.y, 'bag above the streak chip');
  assert.ok(chip.y - (bag.y + bag.height) <= 16, 'directly above (no big gap)');
  assert.ok(Math.abs(bag.x + bag.width - (chip.x + chip.width)) <= 2, 'right edges aligned');
  assert.ok(bag.width >= 44 && bag.height >= 44, 'touch target');
  assert.equal(await page.locator('[data-testid="room-bag-btn"]').getAttribute('aria-label'), 'กระเป๋า');
  await page.waitForTimeout(1200);
  assert.equal(await page.locator('[data-testid="room-bag-coins"]').count(), 0, 'no coin dot, although the wallet holds 30');
  assert.equal(seen.wallet, 0, 'the wallet is not requested any more');
  await shot(page, 'after-room-bag-button.png');

  // 2. Bag: only the kept item, no coin stack.
  await page.locator('[data-testid="room-bag-btn"]').click();
  const panel = page.locator('[data-testid="room-bag-panel"]');
  await panel.waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="item-stack"]').count(), 0, 'no coin stack');
  assert.ok(!(await panel.innerText()).includes('เหรียญ'), 'no coin text');
  const cols = await page.locator('[data-testid="item-box-grid"]').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length);
  assert.ok(cols >= 5 && cols <= 6, `expected 5–6 bag columns at 473px, got ${cols}`);
  const cells = await page.locator('[data-testid="item-box-grid"] > *').count();
  assert.equal(cells, cols * 3, `expected ${cols}×3 slots (3 rows), got ${cells} cells in ${cols} columns`);
  assert.equal(await page.locator('[data-testid="item-slot-empty"]').count(), cols * 3 - 1, 'empty placeholders fill the rest of the 3 rows (one kept item)');
  await page.waitForTimeout(300);
  await shot(page, 'after-bag-open.png');

  // The kept item opens its own detail; Escape and Android back close the detail, not the bag.
  const detail = page.locator('[data-testid="item-detail"]');
  await page.locator('[data-testid="item-slot-album-photo"]').click();
  await detail.waitFor({ state: 'visible', timeout: 5000 });
  assert.ok((await detail.innerText()).includes('รูปปู่ตอนหนุ่ม'), 'kept item detail');
  await page.keyboard.press('Escape');
  await detail.waitFor({ state: 'hidden', timeout: 5000 });
  await page.locator('[data-testid="item-slot-album-photo"]').click();
  await detail.waitFor({ state: 'visible', timeout: 5000 });
  await page.goBack();
  await detail.waitFor({ state: 'hidden', timeout: 5000 });
  assert.ok(await panel.isVisible(), 'Android back closes detail, not the bag');
  await page.locator('[data-testid="item-box-close"]').click();
  assert.equal(await panel.count(), 0);

  // 3. Unlock toast from a streak reply names the achievement and no coin (even if an old server still sends one).
  await page.evaluate((view) => {
    window.dispatchEvent(new CustomEvent('nes-streak', { detail: { counted: true, view, unlocks: [{ achievementId: 'streak-7-row', metricKey: 'streak_in_a_row', threshold: 7, periodKey: '2026-11-27#1', badge: true, coins: { currency: 'streak-coin', amount: 1 } }] } }));
  }, VIEW);
  await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((e) => e.textContent?.trim() === 'สตรีค 7 วันติด สำเร็จ!'), null, { timeout: 5000 });
  assert.ok(![...await page.locator('.toast').allInnerTexts()].some((x) => x.includes('เหรียญ')), 'the toast has no coin');
  const celebrate = page.locator('[data-testid="streak-celebrate-close"]');
  if (await celebrate.count()) await celebrate.click().catch(() => {});
  await shot(page, 'after-unlock-toast.png');
  await ctx.close();
}

// 4. No coins at all: no dot; empty bag text.
{
  const { ctx, page } = await open({ coins: 0 });
  assert.equal(await page.locator('[data-testid="room-bag-coins"]').count(), 0);
  await shot(page, 'after-room-no-coins.png');
  await page.locator('[data-testid="room-bag-btn"]').click();
  await page.locator('[data-testid="room-bag-panel"]').waitFor({ timeout: 5000 });
  assert.ok((await page.locator('[data-testid="room-bag-panel"]').innerText()).includes('กระเป๋าว่าง'));
  const emptyCols = await page.locator('[data-testid="item-box-grid"]').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length);
  assert.equal(await page.locator('[data-testid="item-slot-empty"]').count(), emptyCols * 3, 'empty bag still shows 3 rows of placeholders');
  await ctx.close();
}

await browser.close();
console.log('room bag e2e passed (no coin dot, no coin stack, toast without a coin)');
