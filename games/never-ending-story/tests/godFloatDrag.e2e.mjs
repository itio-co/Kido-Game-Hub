// Dragging the GOD bubble must not scroll the page, start pull-to-refresh,
// or leave a cancelable touchmove for Android Chrome / back-forward swipe.
// Not in `npm test` (needs a browser and a static or Vite server):
//   BASE=http://127.0.0.1:4189/ CHROME=/usr/bin/google-chrome-stable node tests/godFloatDrag.e2e.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4189/';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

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

const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--no-sandbox', '--use-gl=swiftshader'],
});

async function open(ua) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    userAgent: ua,
  });
  const page = await ctx.newPage();
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/god/me')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'super_god', via: 'password', actions: ['god_pet:use', 'admin:access', 'inspect:use', 'wishes:read', 'wishes:create'] }) });
    }
    return route.abort();
  });
  await page.addInitScript(([s]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.78, y: 0.62 }));
    sessionStorage.setItem('seeded', '1');
  }, [seed]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  const float = page.locator('[data-testid="god-float"]');
  await float.waitFor({ timeout: 20000 });
  await page.waitForTimeout(200);
  return { ctx, page, float };
}

async function dragBubble(page, float, dy) {
  const box = await float.boundingBox();
  assert.ok(box, 'bubble box');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 0 }] });
  for (const step of [20, 40, 60, 80, dy]) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + step, id: 0 }] });
    await page.waitForTimeout(16);
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return box;
}

{
  const { ctx, page, float } = await open(ANDROID);
  const action = await float.evaluate((el) => getComputedStyle(el).touchAction);
  assert.equal(action, 'none', `touch-action should be none, got ${action}`);
  assert.equal(await float.getAttribute('data-no-pull'), '', 'bubble has data-no-pull');

  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="god-float"]');
    window.__floatMoves = [];
    window.__floatSeen = 0;
    // Capture records that a touch reached the page. The bubble handler
    // stopPropagation(), so a window bubble listener would never see it.
    document.addEventListener('touchmove', () => { window.__floatSeen += 1; }, { capture: true, passive: true });
    // Registered after the component's bubble-phase listener, so defaultPrevented is already set.
    el.addEventListener('touchmove', (event) => {
      window.__floatMoves.push({
        defaultPrevented: event.defaultPrevented,
        scrollY: window.scrollY,
        top: document.scrollingElement ? document.scrollingElement.scrollTop : 0,
      });
    });
  });

  const before = await dragBubble(page, float, 120);
  const afterBox = await float.boundingBox();
  const scroll = await page.evaluate(() => ({
    scrollY: window.scrollY,
    top: document.scrollingElement ? document.scrollingElement.scrollTop : 0,
    moves: window.__floatMoves,
    seen: window.__floatSeen,
  }));
  assert.equal(scroll.scrollY, 0, `page scrollY moved to ${scroll.scrollY}`);
  assert.equal(scroll.top, 0, `scrollingElement.scrollTop moved to ${scroll.top}`);
  assert.ok(scroll.seen > 0, `expected touchmove to reach the page, seen=${scroll.seen}`);
  assert.ok(scroll.moves.length > 0, `expected touchmove on the bubble, moves=${JSON.stringify(scroll.moves)} seen=${scroll.seen}`);
  const leaked = scroll.moves.filter((m) => m.defaultPrevented !== true);
  assert.equal(leaked.length, 0, `touchmove default not prevented: ${JSON.stringify(scroll.moves)}`);
  assert.ok(afterBox && afterBox.y > before.y + 20, `bubble should follow the drag ${JSON.stringify({ before, afterBox })}`);
  await ctx.close();
  console.log('ok android: bubble drag prevents default and does not scroll');
}

{
  const { ctx, page, float } = await open(IPHONE);
  await page.waitForTimeout(200);
  const pull = page.locator('[data-testid="pull-refresh"]');
  assert.equal(await pull.getAttribute('data-state'), 'idle', 'custom pull is idle before the drag');
  await dragBubble(page, float, 120);
  await page.waitForTimeout(80);
  assert.equal(await pull.getAttribute('data-state'), 'idle', 'dragging the bubble must not start the built-in pull-to-refresh');
  const scrollY = await page.evaluate(() => window.scrollY);
  assert.equal(scrollY, 0, `iOS scrollY ${scrollY}`);
  await ctx.close();
  console.log('ok ios: bubble drag does not start the built-in pull');
}

await browser.close();
console.log('godFloatDrag e2e: passed');
