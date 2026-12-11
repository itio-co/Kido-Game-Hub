// Player logout UI: Settings button, confirm dialog, first-run login after confirm.
// Local preview only — /api/ is mocked. Never talks to production.
//   BASE=http://127.0.0.1:4288/ CHROME=/usr/bin/google-chrome-stable \
//     SHOTS=/workspace/nes-logout node tests/logout.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4288/';
const SHOTS = process.env.SHOTS ?? '/workspace/nes-logout';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
mkdirSync(SHOTS, { recursive: true });

const playerSave = JSON.stringify({
  version: 1,
  player: {
    onboardingComplete: true,
    prologueSeen: true,
    textSize: 'md',
    soundEnabled: false,
    calendarTheme: null,
    decor: {},
    room: { calendar: 'original' },
    locale: 'th',
    localeSource: 'user',
  },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
    difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
    nav: { screen: 'player-room', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'hub', schema: 2, practice: false },
  },
});
const playerId = JSON.stringify({ playerId: 'e2e-logout', nickname: 'นักสืบ100' });

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function open(linked) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true, locale: 'th-TH' });
  const page = await ctx.newPage();
  await page.route('**/api/**', (route) => {
    const url = route.request().url();
    const method = route.request().method();
    if (url.includes('/players/me/logout') && method === 'POST') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    }
    if (url.includes('/players/me/line')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, linked, boundAt: linked ? Date.now() : null, merges: 0, canUnlink: linked }),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, enabled: false }) });
  });
  await page.addInitScript(([save, id, isLinked]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', save);
    localStorage.setItem('nesg.playerId.v1', id);
    localStorage.setItem('nesg.playerToken.v1', 'e2e-local-token');
    localStorage.setItem('nesg.settings.lineLinked', isLinked ? '1' : '0');
    localStorage.setItem('nesg.lineAsk.v1', isLinked ? 'login' : 'later');
    sessionStorage.setItem('seeded', '1');
  }, [playerSave, playerId, linked]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="hud-settings"]', { timeout: 20000 });
  return { ctx, page };
}

async function openSettings(page) {
  await page.locator('[data-testid="hud-settings"]').click();
  await page.waitForSelector('[data-testid="settings-name"]');
  await page.locator('.settings-scrim').evaluate((el) => el.getAnimations().forEach((a) => a.finish()));
}

{
  const { ctx, page } = await open(false);
  await openSettings(page);
  assert.equal(await page.getByTestId('settings-logout').count(), 0, 'guest: logout hidden');
  await page.screenshot({ path: `${SHOTS}/after-412x915-settings-guest.png` });
  await ctx.close();
}

{
  const { ctx, page } = await open(true);
  await openSettings(page);
  const toggle = page.locator('[data-testid="settings-line-toggle"]');
  if ((await page.locator('[data-testid="settings-line"]').getAttribute('data-open')) !== 'true') await toggle.click();
  await page.getByTestId('settings-logout-button').waitFor({ state: 'visible' });
  await page.getByTestId('settings-logout').scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/after-412x915-settings.png` });

  await page.getByTestId('settings-logout-button').click();
  const dialog = page.getByTestId('settings-logout-dialog');
  await dialog.waitFor({ state: 'visible' });
  const title = await page.locator('#settings-logout-title').boundingBox();
  const close = await page.getByTestId('settings-logout-dismiss').boundingBox();
  assert.ok(title && close, 'title and close visible');
  assert.ok(close.x + 1 >= title.x + title.width - 2, 'close is rightmost in the header');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/after-412x915-confirm.png` });

  await page.getByTestId('settings-logout-confirm').click();
  await page.getByTestId('prologue-line').waitFor({ timeout: 20000 });
  assert.equal(await page.getByTestId('prologue-name').count(), 0, 'name form is after LINE login');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/after-412x915-login.png` });
  const token = await page.evaluate(() => localStorage.getItem('nesg.playerToken.v1'));
  assert.equal(token, null, 'token cleared');
  await ctx.close();
}

await browser.close();
console.log('logout e2e: shots written to', SHOTS);
