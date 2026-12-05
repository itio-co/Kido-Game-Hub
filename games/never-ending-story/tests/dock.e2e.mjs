// Dock expand/collapse at phone, landscape, and desktop.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4288/ CHROME=/usr/bin/google-chrome node tests/dock.e2e.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4288/';
const SHOTS = process.env.SHOTS ?? '';
const CHROME = process.env.CHROME ?? '/usr/bin/google-chrome';

function seed({ screen = 'living-room', uiTheme = 'console', context = 'event' } = {}) {
  return JSON.stringify({
    version: 1,
    player: {
      onboardingComplete: true,
      prologueSeen: true,
      textSize: 'md',
      soundEnabled: false,
      calendarTheme: null,
      decor: {},
      room: { calendar: 'original', grandpaPhoto: 'shelf' },
      uiTheme,
    },
    knowledge: { evidence: ['E01'], solvedCaseIds: [], exploreHints: 0 },
    caseState: { facts: {} },
    flow: {
      evidence: ['E01'],
      solved: false,
      deduced: false,
      reward: false,
      poster: false,
      caseDone: false,
      cleared: false,
      mapUnlocked: false,
      difficulty: 'medium',
      played: [],
      seen: [],
      levels: { cross: [], jig: [], slide: [] },
      bag: [],
      nav: {
        screen,
        history: ['player-room', 'event-select', 'living-room'],
        slot: 'now',
        page: 0,
        talkSlug: null,
        context,
        schema: 2,
        practice: false,
      },
    },
  });
}

async function openSeeded(browser, { width, height, screen, uiTheme, context }) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  await page.route('**/api/**', (route) => route.abort());
  await page.addInitScript(([s]) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('nesg.player.v1', s);
      sessionStorage.setItem('seeded', '1');
    }
  }, [seed({ screen, uiTheme, context })]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="game-status-bar"], .flow, .phone', { timeout: 20000 });
  await page.waitForTimeout(800);
  return { ctx, page };
}

async function main() {
  const browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--headless=new', '--no-sandbox', '--font-render-hinting=none'],
  });
  const results = [];
  try {
    // Phone portrait: no dock shell, bag/notebook buttons stay.
    {
      const { ctx, page } = await openSeeded(browser, { width: 390, height: 844, screen: 'living-room' });
      const theme = await page.locator('.phone').getAttribute('data-theme');
      assert.equal(theme, 'console');
      assert.equal(await page.locator('[data-testid="dock-shell"]').count(), 0);
      assert.ok(await page.locator('[data-testid="case-notebook"]').count() > 0);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/e2e-phone.png` });
      await ctx.close();
      results.push('phone: collapsed');
    }
    // Phone landscape: still below 900px, no expand.
    {
      const { ctx, page } = await openSeeded(browser, { width: 844, height: 390, screen: 'living-room' });
      assert.equal(await page.locator('[data-testid="dock-shell"]').count(), 0);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/e2e-land.png` });
      await ctx.close();
      results.push('landscape: collapsed');
    }
    // Desktop wide: dock expands, event theme is console, panels present.
    {
      const { ctx, page } = await openSeeded(browser, { width: 1280, height: 800, screen: 'living-room' });
      await page.waitForSelector('[data-testid="dock-shell"]', { timeout: 15000 });
      assert.equal(await page.locator('.phone').getAttribute('data-theme'), 'console');
      assert.ok(await page.locator('[data-testid="dock-left"]').count() === 1);
      assert.ok(await page.locator('[data-testid="dock-right"]').count() === 1);
      assert.equal(await page.locator('[data-testid="case-notebook"]').count(), 0);
      await page.locator('[data-testid="dock-tab-notebook"]').click();
      await page.waitForSelector('[data-testid="dock-notebook"]', { timeout: 5000 });
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/e2e-desk.png` });
      await ctx.close();
      results.push('desktop: expanded');
    }
    // Narrow desktop: leftover width is below 2× min panel, so panels collapse into tabs.
    {
      const { ctx, page } = await openSeeded(browser, { width: 1000, height: 800, screen: 'living-room' });
      await page.waitForSelector('[data-testid="dock-shell"]', { timeout: 15000 });
      assert.equal(await page.locator('[data-testid="dock-shell"]').getAttribute('data-mode'), 'tabs');
      assert.equal(await page.locator('[data-testid="dock-left"]').count(), 0);
      assert.equal(await page.locator('[data-testid="dock-right"]').count(), 0);
      assert.equal(await page.locator('[data-testid="dock-tabs"]').count(), 1);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/e2e-tabs.png` });
      await ctx.close();
      results.push('narrow desktop: tabs');
    }
    // Hub theme picker (player room): saved preference applies.
    {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      await page.route('**/api/**', (route) => route.abort());
      await page.addInitScript(([s]) => {
        if (!sessionStorage.getItem('seeded')) {
          localStorage.setItem('nesg.player.v1', s);
          sessionStorage.setItem('seeded', '1');
        }
      }, [seed({ screen: 'player-room', uiTheme: 'house', context: 'hub' })]);
      await page.goto(BASE, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="room-theme-btn"], .phone', { timeout: 20000 });
      await page.waitForTimeout(800);
      assert.equal(await page.locator('.phone').getAttribute('data-theme'), 'house');
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/e2e-hub-house.png` });
      await ctx.close();
      results.push('hub: house theme');
    }
  } finally {
    await browser.close();
  }
  console.log(`dock e2e: ${results.join('; ')}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
