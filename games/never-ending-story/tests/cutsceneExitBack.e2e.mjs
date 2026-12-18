// Wish #17 (nes-cutscene-exit-backstack): leave during the ending cutscene, then press Back.
// The in-game back stack must be cleared. Back from the event list returns to the player room
// and does not re-enter the study (or any other scene from the abandoned run).
// API mocked. Phone 412x915.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4173/ CHROME=/usr/bin/google-chrome node tests/cutsceneExitBack.e2e.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const FLAG = 'feature:back-stack';
const GOD_ACTIONS = ['god_pet:use', 'lab:view', 'inspect:use', FLAG];
const RUN = ['player-room', 'event-select', 'living-room', 'study', 'grandma', 'ending-comic'];

const seed = (nav, flow = {}) => JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
  knowledge: { evidence: [], solvedCaseIds: ['case-01'], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: ['E01', 'E02', 'E03', 'E04'],
    solved: true,
    deduced: true,
    reward: false,
    poster: true,
    caseDone: false,
    cleared: true,
    mapUnlocked: true,
    difficulty: 'medium',
    played: [],
    seen: [],
    levels: { cross: [], jig: [], slide: [] },
    bag: [],
    storage: [],
    nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, ...nav },
    ...flow,
  },
});

const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--use-gl=swiftshader'],
});
const errors = [];

async function open(nav) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/api/health')) return json({ ok: true });
    if (url.pathname.endsWith('/api/god/me')) return json({ ok: true, role: 'god', via: 'token', actions: GOD_ACTIONS });
    return route.abort();
  });
  await page.addInitScript(([s, acts]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.godAccess.v1', JSON.stringify({ role: 'god', actions: acts }));
    sessionStorage.setItem('seeded', '1');
  }, [seed(nav), GOD_ACTIONS]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('game-status-bar').waitFor({ timeout: 20000 });
  await page.waitForTimeout(1500);
  return { ctx, page };
}

const title = async (page) => (await page.getByTestId('game-status-title').innerText()).replace(/\s+/g, ' ').trim();
const savedNav = (page) => page.evaluate(() => {
  const flow = JSON.parse(localStorage.getItem('nesg.player.v1')).flow;
  return { screen: flow.nav.screen, history: flow.nav.history, context: flow.nav.context };
});

async function pressBack(page) {
  const back = page.getByTestId('game-status-back');
  if (await back.count()) {
    await back.click();
    return;
  }
  await page.goBack();
}

// 1. Exit during the ending cutscene, then Back from the event list.
{
  const { ctx, page } = await open({ screen: 'ending-comic', history: RUN, context: 'event' });
  assert.equal(await title(page), 'ตอนจบการ์ตูน', 'starts on the ending cutscene');
  await page.waitForFunction(() => history.state && history.state.nesEventGuard === true, { timeout: 8000 });
  await page.goBack();
  await page.getByTestId('leave-event-dialog').waitFor({ timeout: 8000 });
  await page.getByTestId('leave-event-confirm').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="game-status-title"]')?.textContent?.includes('เลือกเหตุการณ์'), { timeout: 8000 });
  assert.equal(await title(page), 'เลือกเหตุการณ์', 'confirm leave opens the event list');
  const nav = await savedNav(page);
  assert.equal(nav.screen, 'event-select', 'saved screen is the event list');
  assert.equal(nav.context, 'hub', 'the run is no longer active');
  assert.deepEqual(nav.history, ['player-room'], `in-game history cleared, got ${JSON.stringify(nav.history)}`);
  await pressBack(page);
  await page.waitForFunction(() => document.querySelector('[data-testid="game-status-title"]')?.textContent?.includes('ห้องของฉัน'), { timeout: 8000 });
  const home = await title(page);
  assert.equal(home, 'ห้องของฉัน', 'Back from the event list returns to the player room');
  assert.notEqual(home, 'ห้องทำงาน', 'does not re-enter the study');
  await page.goBack().catch(() => {});
  await page.waitForTimeout(800);
  const stillHere = await page.getByTestId('game-status-title').count().catch(() => 0);
  if (stillHere) {
    const after = await title(page);
    assert.notEqual(after, 'ห้องทำงาน', 'a further Back does not open the study');
    assert.notEqual(after, 'ตอนจบการ์ตูน', 'a further Back does not reopen the ending');
    assert.equal(await page.locator('[data-testid="leave-event-dialog"]').count(), 0, 'no leave dialog trapped on the room');
    console.log('ok exit during ending cutscene, then Back:', home, '->', after);
  } else {
    console.log('ok exit during ending cutscene, then Back:', home, '-> left the page');
  }
  await ctx.close();
}

// 2. A save already stuck on the event list (history still holds the run) heals on load.
{
  const { ctx, page } = await open({ screen: 'event-select', history: RUN, context: 'hub' });
  assert.equal(await title(page), 'เลือกเหตุการณ์', 'stuck save opens on the event list, not the study');
  const nav = await savedNav(page);
  assert.deepEqual(nav.history, ['player-room'], `stale run dropped on load, got ${JSON.stringify(nav.history)}`);
  await pressBack(page);
  await page.waitForFunction(() => document.querySelector('[data-testid="game-status-title"]')?.textContent?.includes('ห้องของฉัน'), { timeout: 8000 });
  assert.equal(await title(page), 'ห้องของฉัน', 'Back leaves the list for the player room');
  assert.notEqual(await title(page), 'ห้องทำงาน', 'Back does not re-enter the study');
  console.log('ok healed stuck save');
  await ctx.close();
}

assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
await browser.close();
console.log('cutsceneExitBack e2e ok');
