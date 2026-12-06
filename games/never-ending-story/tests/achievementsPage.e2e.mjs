// Achievement page (gamification 1.3.1) in the browser, API mocked (nothing reaches a server). Phone 412x915 and desktop.
//  - player (flag off): no My Room button; the streak sheet has NO milestone rows and no Achievement link; no coin row or coin dot on the bag
//  - God, flag on: trophy button in My Room; the page lists every achievement (streak tiers + first clear per visible game, lab games for God)
//    with earned / locked icons and the earned count; the streak sheet shows the link and no milestone list; close is inside the screen
//  - God without the flag (or «view as player»): no button, and the streak sheet still has no milestone list
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4173/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-achievements-page/shots node tests/achievementsPage.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const FAKE_BEARER = 'e2e-fake-bearer-not-real';
const FAKE_STREAK = 'st1.e2e.fake';
const FLAG = 'feature:achievements-page';
const GOD_ACTIONS = ['god_pet:use', 'lab:view', 'inspect:use', FLAG];

const seed = () => JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
    difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
    achievements: ['first-clear:cross', 'first-clear:jig', 'first-clear:stirfry', 'first-clear:connecting-star'],
    nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, screen: 'player-room', history: [], context: 'hub' },
  },
});

/** The streak sheet of the owner's screenshot: 8-day streak, 80 wins, a full battery pair, 0 clean days (a battery was used), 7 earned once. */
const view = () => ({
  count: 8, best: 8, batteries: 2, maxBatteries: 2, totalWins: 80, today: '2026-12-06', state: 'done', refillIn: 0, clean: 0,
  days: [{ date: '2026-12-01', kind: 'win' }, { date: '2026-12-02', kind: 'win' }, { date: '2026-12-03', kind: 'win' }, { date: '2026-12-04', kind: 'win' }, { date: '2026-12-05', kind: 'win' }, { date: '2026-12-06', kind: 'win' }],
});
const rows = () => [7, 14, 30, 60, 90].map((d, i) => ({ key: `streak-${d}-row`, metricKey: 'streak_in_a_row', operator: '>=', tier: i + 1, threshold: d, repeatable: true, uniqueWinner: false, reward: d === 7 ? { type: 'streak_coin', amount: 1 } : null, value: 0, earned: d === 7 ? 1 : 0 }));

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });
const errors = [];

async function open(viewport, { god = false, actions = GOD_ACTIONS }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: viewport.width < 600 ? 2 : 1, hasTouch: viewport.width < 600, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/api/health')) return json({ ok: true });
    if (url.pathname.endsWith('/api/god/me')) return god ? json({ ok: true, role: 'god', via: 'token', actions }) : json({ ok: false, error: 'unauthorized' }, 401);
    if (url.pathname.endsWith('/api/players/me/streak')) return json({ ok: true, streak: { view: view(), token: FAKE_STREAK, check: 'ok', counted: false, refilled: false } });
    if (url.pathname.endsWith('/api/players/me/wallet')) return json({ ok: true, wallet: { balances: { 'streak-coin': 10 }, recent: [] } });
    if (url.pathname.endsWith('/api/players/me/achievements')) return json({ ok: true, rows: rows() });
    return route.abort();
  });
  await page.addInitScript(([s, token, on, acts]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerToken.v1', token);
    if (on) {
      localStorage.setItem('nesg.godAccess.v1', JSON.stringify({ role: 'god', actions: acts }));
      localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.78, y: 0.4 }));
    }
    sessionStorage.setItem('seeded', '1');
  }, [seed(), FAKE_BEARER, god, actions]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="streak-btn"]').waitFor({ timeout: 20000 });
  return { ctx, page };
}

async function shot(page, name) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, name), type: 'png' });
}
const text = async (page, id) => (await page.locator(`[data-testid="${id}"]`).first().innerText()).replace(/\s+/g, ' ').trim();
const noOverflow = async (page, id, label) => {
  const over = await page.locator(`[data-testid="${id}"]`).evaluate((el) => el.scrollWidth - el.clientWidth);
  assert.ok(over <= 1, `${label}: no horizontal overflow (${over})`);
};

for (const [label, viewport] of [['412x915', { width: 412, height: 915 }], ['1280x800', { width: 1280, height: 800 }]]) {
  // 1. Player: flag off. Streak sheet without coins, without milestone rows, without the Achievement link; no trophy button.
  {
    const { ctx, page } = await open(viewport, { god: false });
    await page.waitForTimeout(1500);
    assert.equal(await page.locator('[data-testid="room-achv-btn"]').count(), 0, 'player: no Achievement button');
    assert.equal(await page.locator('[data-testid="room-bag-coins"]').count(), 0, 'no coin dot on the bag');
    await page.locator('[data-testid="streak-btn"]').click();
    await page.locator('[data-testid="streak-panel"]').waitFor({ timeout: 5000 });
    assert.equal(await page.locator('[data-testid="streak-coin-row"], [data-testid="streak-coins"], [data-testid="streak-coin-next"], [data-testid="ach-reward"]').count(), 0, 'no coin row, count, hint or reward chip');
    const panel = await text(page, 'streak-panel');
    assert.ok(!panel.includes('เหรียญ') && !/×\d/.test(panel), `no coin text in the streak sheet: ${panel}`);
    assert.equal(await page.locator('[data-testid="ach-row"], [data-testid="streak-milestones"]').count(), 0, 'flag off: no milestone rows on the streak sheet');
    assert.equal(await page.locator('[data-testid="streak-achv-link"]').count(), 0, 'flag off: no link');
    assert.ok(await page.locator('[data-testid="streak-week"]').count() === 1, 'week dots stay');
    assert.ok(await page.locator('[data-testid="streak-best"]').count() === 1, 'best streak stays');
    assert.ok(await page.locator('[data-testid="streak-wins"]').count() === 1, 'total wins stay');
    assert.ok(await page.locator('[data-testid="streak-close"]').count() === 1, 'close stays');
    assert.ok(panel.includes('8') && panel.includes('80') && panel.includes('ถ่าน'), 'streak days, wins and the charcoal text stay');
    await page.waitForTimeout(600);
    await shot(page, `streak-sheet-player-${label}.png`);
    await ctx.close();
  }
  // 2. God with the flag: button, page, streak sheet link.
  {
    const { ctx, page } = await open(viewport, { god: true });
    await page.locator('[data-testid="room-achv-btn"]').waitFor({ timeout: 8000 });
    await shot(page, `room-god-${label}.png`);
    await page.locator('[data-testid="streak-btn"]').click();
    await page.locator('[data-testid="streak-panel"]').waitFor({ timeout: 5000 });
    await page.locator('[data-testid="streak-achv-link"]').waitFor({ timeout: 5000 });
    assert.equal(await page.locator('[data-testid="ach-row"]').count(), 0, 'flag on: the milestones moved to the page');
    assert.equal(await page.locator('[data-testid="streak-coin-row"], [data-testid="streak-coins"]').count(), 0, 'no coin row');
    const summary = await text(page, 'streak-achv-count');
    assert.match(summary, /^ได้แล้ว \d+ จาก \d+$/);
    await page.waitForTimeout(600);
    await shot(page, `streak-sheet-god-${label}.png`);
    const sheetClose = await page.locator('[data-testid="streak-close"]').boundingBox();
    assert.ok(sheetClose && sheetClose.y + sheetClose.height <= viewport.height, 'streak close inside the screen');
    await noOverflow(page, 'streak-panel', 'streak sheet');
    // the link opens the page
    await page.locator('[data-testid="streak-achv-link"]').click();
    await page.locator('[data-testid="achievements-page"]').waitFor({ timeout: 5000 });
    assert.equal(await page.locator('[data-testid="streak-panel"]').count(), 0, 'the streak sheet is replaced by the page');
    await page.locator('[data-testid="achievements-close"]').click();
    await page.locator('[data-testid="achievements-page"]').waitFor({ state: 'detached', timeout: 3000 });

    await page.locator('[data-testid="room-achv-btn"]').click();
    await page.locator('[data-testid="achievements-page"]').waitFor({ timeout: 5000 });
    await page.locator('[data-testid="achv-item"]').first().waitFor({ timeout: 5000 });
    const groups = await page.locator('[data-testid="achv-group"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-group')));
    assert.deepEqual(groups, ['streak_in_a_row', 'first-clear']);
    const items = await page.locator('[data-testid="achv-item"]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-id'), state: e.getAttribute('data-state'), value: e.getAttribute('data-value'), text: e.textContent.replace(/\s+/g, ' ').trim() })));
    const streakItems = items.filter((i) => i.id.startsWith('streak-'));
    assert.deepEqual(streakItems.map((i) => i.id), ['streak-7-row', 'streak-14-row', 'streak-30-row', 'streak-60-row', 'streak-90-row']);
    assert.equal(streakItems[0].state, 'earned', 'tier 7 was earned once: stays earned although the run restarted');
    assert.ok(streakItems[0].text.includes('สตรีค 7 วันติด') && streakItems[0].text.includes('ได้แล้ว 1 ครั้ง') && streakItems[0].text.includes('0/7'), streakItems[0].text);
    assert.ok(streakItems.slice(1).every((i) => i.state === 'locked'), 'higher tiers locked');
    assert.ok(!items.some((i) => i.text.includes('เหรียญ') || /×\d/.test(i.text)), 'no coin text on the page');
    const clears = items.filter((i) => i.id.startsWith('first-clear:'));
    const ids = clears.map((i) => i.id);
    for (const g of ['cross', 'jig', 'slide', 'stirfry', 'piano', 'typing', 'typist', 'connecting-star', 'lantern-shadow', 'river-crossing', 'knot-untangle', 'color-paths', 'squirrel-go-nuts', 'stirfry-grandma']) {
      assert.ok(ids.includes(`first-clear:${g}`), `God sees the first clear of ${g} (lab games included)`);
    }
    assert.equal(clears.find((i) => i.id === 'first-clear:jig').state, 'earned');
    assert.equal(clears.find((i) => i.id === 'first-clear:connecting-star').state, 'earned');
    assert.equal(clears.find((i) => i.id === 'first-clear:slide').state, 'locked');
    const earned = items.filter((i) => i.state === 'earned').length;
    const count = await page.locator('[data-testid="achv-count"]').evaluate((e) => ({ earned: e.dataset.earned, total: e.dataset.total }));
    assert.equal(Number(count.earned), earned, 'the header count equals the earned items');
    assert.equal(Number(count.total), items.length);
    assert.equal(await text(page, 'achv-count'), `ได้แล้ว ${earned} จาก ${items.length}`);
    const icons = await page.locator('[data-testid="achv-icon"]').evaluateAll((els) => els.map((e) => ({ icon: e.getAttribute('data-icon'), state: e.getAttribute('data-state'), svg: e.querySelector('.aci-glyph').innerHTML })));
    assert.equal(icons.length, items.length, 'one icon per achievement');
    assert.equal(new Set(icons.map((i) => i.svg)).size, icons.length, 'every icon is drawn differently');
    assert.ok(icons.some((i) => i.state === 'earned') && icons.some((i) => i.state === 'locked'), 'earned and locked looks both present');
    const close = await page.locator('[data-testid="achievements-close"]').boundingBox();
    assert.ok(close && close.y + close.height <= viewport.height + 1, 'close button inside the screen');
    await noOverflow(page, 'achievements-page', 'achievement page');
    await page.waitForTimeout(700);
    await shot(page, `achievements-page-god-${label}.png`);
    // scroll the body to the end for a second picture of the first-clear tiles
    await page.locator('.achv-sheet .sheet-body').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(300);
    await shot(page, `achievements-page-god-${label}-bottom.png`);
    // close is the right-most / last control and closes the page
    await page.locator('[data-testid="achievements-close"]').click();
    await page.locator('[data-testid="achievements-page"]').waitFor({ state: 'detached', timeout: 3000 });
    // bag: no coin
    await page.locator('[data-testid="room-bag-btn"]').click();
    await page.locator('[data-testid="room-bag-panel"]').waitFor({ timeout: 5000 });
    assert.ok(!(await text(page, 'room-bag-panel')).includes('เหรียญ'), 'no coin stack in the bag');
    await page.waitForTimeout(400);
    await shot(page, `bag-god-${label}.png`);
    await ctx.close();
  }
  // 3. A God without the flag: nothing.
  {
    const { ctx, page } = await open(viewport, { god: true, actions: ['god_pet:use', 'lab:view', 'inspect:use'] });
    await page.waitForTimeout(2000);
    assert.equal(await page.locator('[data-testid="room-achv-btn"]').count(), 0, 'flag denied: no button');
    await page.locator('[data-testid="streak-btn"]').click();
    await page.locator('[data-testid="streak-panel"]').waitFor({ timeout: 5000 });
    assert.equal(await page.locator('[data-testid="ach-row"], [data-testid="streak-milestones"]').count(), 0, 'flag denied: no milestone fallback');
    assert.equal(await page.locator('[data-testid="streak-achv-link"]').count(), 0, 'flag denied: no link');
    await ctx.close();
  }
}

assert.deepEqual(errors, [], 'no page errors');
await browser.close();
console.log('achievements page e2e: player (no coin, no milestones, no link, no button), God (button, page, link, icons, count), flag denied (no milestone fallback)');
