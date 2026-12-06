// "7 Streak in a Row" (gamification 1.2.0): the streak card shows the Streak Coin row, the next-coin hint and the
// progress of every tier (7/14/30/60/90 days), and a coin earned shows a toast. /api is mocked; nothing reaches a server.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4173/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-streak-coin node tests/streakCoin.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const FAKE_BEARER = 'e2e-fake-bearer-not-real';
const FAKE_STREAK = 'st1.e2e.fake';

const seed = () => JSON.stringify({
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

/** Thursday 2026-11-26, 12-day streak, 4 clean days since the last battery (Monday's dot is the day after a battery). */
const view = (clean) => ({
  count: 12, best: 12, batteries: 2, maxBatteries: 2, totalWins: 31, today: '2026-11-26', state: 'done', refillIn: 0, clean,
  days: [{ date: '2026-11-23', kind: 'win' }, { date: '2026-11-24', kind: 'win' }, { date: '2026-11-25', kind: 'win' }, { date: '2026-11-26', kind: 'win' }],
});
const rows = (value, earned) => [
  { key: 'streak-7-row', metricKey: 'streak_in_a_row', operator: '>=', tier: 1, threshold: 7, repeatable: true, uniqueWinner: false, reward: { type: 'streak_coin', amount: 1 }, value, earned },
  ...[14, 30, 60, 90].map((d, i) => ({ key: `streak-${d}-row`, metricKey: 'streak_in_a_row', operator: '>=', tier: i + 2, threshold: d, repeatable: true, uniqueWinner: false, reward: null, value, earned: 0 })),
];

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function open(viewport, { clean, coins, earned }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: viewport.width < 600 ? 2 : 1, hasTouch: viewport.width < 600 });
  const page = await ctx.newPage();
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/api/health')) return json({ ok: true });
    if (url.pathname.endsWith('/api/players/me/streak')) return json({ ok: true, streak: { view: view(clean), token: FAKE_STREAK, check: 'ok', counted: false, refilled: false } });
    if (url.pathname.endsWith('/api/players/me/wallet')) return json({ ok: true, wallet: { balances: coins ? { 'streak-coin': coins } : {}, recent: [] } });
    if (url.pathname.endsWith('/api/players/me/achievements')) return json({ ok: true, rows: rows(clean, earned) });
    return route.abort();
  });
  await page.addInitScript(([s, token]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerToken.v1', token);
    sessionStorage.setItem('seeded', '1');
  }, [seed(), FAKE_BEARER]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="streak-btn"]').waitFor({ timeout: 20000 });
  return { ctx, page };
}

async function shot(page, name) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, name), type: 'png' });
}

const text = async (page, id) => (await page.locator(`[data-testid="${id}"]`).innerText()).replace(/\s+/g, ' ').trim();

for (const [label, viewport] of [['412x915', { width: 412, height: 915 }], ['1280x800', { width: 1280, height: 800 }]]) {
  // 1. Mid-run: 4 clean days, 3 coins earned so far.
  {
    const { ctx, page } = await open(viewport, { clean: 4, coins: 3, earned: 3 });
    await page.locator('[data-testid="streak-btn"]').click();
    await page.locator('[data-testid="streak-panel"]').waitFor({ timeout: 5000 });
    await page.locator('[data-testid="ach-row"]').first().waitFor({ timeout: 5000 });
    await page.waitForFunction(() => document.querySelector('[data-testid="streak-coins"]')?.textContent?.includes('3'), null, { timeout: 5000 });
    assert.ok((await text(page, 'streak-coins')).includes('×3'), 'coin count');
    assert.equal(await text(page, 'streak-coin-next'), 'อีก 3 วันได้เหรียญถัดไป (ไม่ใช้ถ่าน)');
    const tiers = await page.locator('[data-testid="ach-row"]').evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-key'), value: e.getAttribute('data-value'), earned: e.getAttribute('data-earned'), text: e.textContent.replace(/\s+/g, ' ').trim() })));
    assert.deepEqual(tiers.map((r) => r.key), ['streak-7-row', 'streak-14-row', 'streak-30-row', 'streak-60-row', 'streak-90-row']);
    assert.ok(tiers.every((r) => r.value === '4'), 'every tier shows the 4 clean days');
    assert.ok(tiers[0].text.includes('สตรีค 7 วันติด') && tiers[0].text.includes('×1') && tiers[0].text.includes('ได้แล้ว 3 ครั้ง') && tiers[0].text.includes('4/7'), tiers[0].text);
    assert.ok(tiers[1].text.includes('สตรีค 14 วันติด') && !tiers[1].text.includes('×') && tiers[1].text.includes('4/14'), 'tier 14 has no reward chip');
    // The card still fits: the close button stays reachable and nothing overflows horizontally.
    const close = await page.locator('[data-testid="streak-close"]').boundingBox();
    assert.ok(close && close.y + close.height <= viewport.height, 'close button inside the screen');
    const over = await page.locator('[data-testid="streak-panel"]').evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.ok(over <= 1, `no horizontal overflow (${over})`);
    await page.waitForTimeout(700);
    await shot(page, `streak-coin-row-${label}.png`);
    await ctx.close();
  }
  // 2. Fresh start after a battery: 0 clean days, no coin yet; and a finished 7 shows the "got it" line.
  {
    const { ctx, page } = await open(viewport, { clean: 0, coins: 0, earned: 0 });
    await page.locator('[data-testid="streak-btn"]').click();
    await page.locator('[data-testid="ach-row"]').first().waitFor({ timeout: 5000 });
    assert.equal(await text(page, 'streak-coin-next'), 'อีก 7 วันได้เหรียญถัดไป (ไม่ใช้ถ่าน)');
    assert.ok((await text(page, 'streak-coins')).includes('×0'));
    await page.waitForTimeout(700);
    await shot(page, `streak-coin-start-${label}.png`);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(viewport, { clean: 8, coins: 1, earned: 1 });
    await page.locator('[data-testid="streak-btn"]').click();
    await page.locator('[data-testid="ach-row"]').first().waitFor({ timeout: 5000 });
    assert.ok((await text(page, 'streak-coin-next')).startsWith('รอบนี้ได้เหรียญแล้ว'));
    await ctx.close();
  }
  // 3. A coin earned by a win: the toast names the achievement and the coin; a reward-less tier says only "done".
  {
    const { ctx, page } = await open(viewport, { clean: 7, coins: 1, earned: 1 });
    const fire = (unlocks) => page.evaluate((u) => window.dispatchEvent(new CustomEvent('nes-streak', { detail: { counted: false, unlocks: u } })), unlocks);
    await fire([{ achievementId: 'streak-7-row', metricKey: 'streak_in_a_row', periodKey: '2026-11-20', badge: true, threshold: 7, coins: { currency: 'streak-coin', amount: 1 } }]);
    await page.locator('.toast').waitFor({ timeout: 3000 });
    assert.equal(await page.locator('.toast').innerText(), 'สตรีค 7 วันติด สำเร็จ! ได้เหรียญสตรีค +1');
    await page.waitForTimeout(350);
    await shot(page, `streak-coin-toast-${label}.png`);
    await page.waitForTimeout(2500);
    await fire([{ achievementId: 'streak-14-row', metricKey: 'streak_in_a_row', periodKey: '2026-11-20', badge: true, threshold: 14, coins: null }]);
    await page.locator('.toast').waitFor({ timeout: 3000 });
    assert.equal(await page.locator('.toast').innerText(), 'สตรีค 14 วันติด สำเร็จ!');
    await ctx.close();
  }
}

await browser.close();
console.log('streakCoin e2e: coin row, next-coin hint, tier rows and the earned toast at 412x915 and 1280x800 ok');
