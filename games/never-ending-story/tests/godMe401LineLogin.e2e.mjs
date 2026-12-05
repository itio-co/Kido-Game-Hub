// t904u: /api/god/me 401 must not mark Connect offline when /api/health is 200,
// and the God-page «เข้าด้วยบัญชี» button must start LINE login.
//   npm run build && BASE=http://127.0.0.1:4173/ CHROME=/usr/bin/google-chrome-stable \
//     SHOTS=/workspace/nes-god-me-401 node tests/godMe401LineLogin.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png`, animations: 'disabled' }) : Promise.resolve());
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';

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
const playerId = JSON.stringify({ playerId: 'e2e-god-me-401', nickname: 'หงวน' });

function json(route, status, body) {
  return route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(body) });
}

async function mockApi(page, { healthOk = true } = {}) {
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/api/health')) {
      return healthOk
        ? json(route, 200, { ok: true })
        : json(route, 503, { ok: false, error: 'down' });
    }
    if (path.endsWith('/api/god/me')) return json(route, 401, { ok: false, error: 'unauthorized' });
    if (path.endsWith('/api/auth/config')) {
      return json(route, 200, {
        ok: true,
        enabled: true,
        clientId: 'nes',
        channelId: 'e2e-line-channel',
        redirectUri: new URL('callback', new URL(BASE)).href.replace(/\/$/, '') + '',
      });
    }
    if (path.endsWith('/api/players/me/line')) return json(route, 401, { ok: false, error: 'unauthorized' });
    if (path.includes('/api/players/register')) return json(route, 200, { ok: true, token: 'e2e-register-token' });
    if (route.request().method() === 'GET') return json(route, 200, { ok: true });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function openGame({ healthOk = true, token = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true, locale: 'th-TH' });
  const page = await ctx.newPage();
  await mockApi(page, { healthOk });
  await page.addInitScript(([save, id, withToken]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', save);
    localStorage.setItem('nesg.playerId.v1', id);
    if (withToken) localStorage.setItem('nesg.playerToken.v1', 'e2e-stale-token');
    sessionStorage.setItem('seeded', '1');
  }, [playerSave, playerId, token]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('hud-settings').waitFor({ timeout: 30000 });
  return { ctx, page };
}

async function openSettings(page) {
  await page.getByTestId('hud-settings').click();
  await page.getByTestId('settings-line').waitFor({ timeout: 10000 });
  const toggle = page.getByTestId('settings-line-toggle');
  if ((await page.getByTestId('settings-line').getAttribute('data-open')) !== 'true') {
    await toggle.click();
  }
  await page.getByTestId('settings-line-body').waitFor({ timeout: 5000 });
}

// 1. /me 401 + /health 200: Connect is online and LINE is enabled (even if /players/me/line is also 401).
{
  const { ctx, page } = await openGame({ healthOk: true });
  await page.waitForTimeout(800);
  assert.equal(await page.getByTestId('offline-badge').count(), 0, 'no offline badge when health is 200');
  await openSettings(page);
  await page.waitForTimeout(400);
  await shot(page, 'after-settings-me-401-health-200');
  const state = await page.getByTestId('settings-line').getAttribute('data-state');
  assert.notEqual(state, 'offline', `Connect must not be offline when health is 200 (state=${state})`);
  const summary = (await page.getByTestId('settings-line-toggle').innerText()).replace(/\s+/g, ' ');
  assert.ok(!summary.includes('ออฟไลน์'), `Connect summary must not say ออฟไลน์: ${summary}`);
  const lineBtn = page.getByTestId('settings-line-login');
  await lineBtn.waitFor({ timeout: 5000 });
  assert.equal(await lineBtn.isEnabled(), true, 'LINE connect is enabled when health is 200');
  await ctx.close();
  console.log('game: /me 401 + /health 200 → online, LINE enabled');
}

// 2. /health fails: Connect is offline and LINE is disabled.
{
  const { ctx, page } = await openGame({ healthOk: false });
  await page.getByTestId('offline-badge').waitFor({ timeout: 15000 });
  await openSettings(page);
  await page.waitForTimeout(400);
  await shot(page, 'after-settings-health-down');
  assert.equal(await page.getByTestId('settings-line').getAttribute('data-state'), 'offline');
  const lineBtn = page.getByTestId('settings-line-login');
  if (await lineBtn.count()) assert.equal(await lineBtn.isEnabled(), false, 'LINE is disabled while health is down');
  await ctx.close();
  console.log('game: /health fails → offline, LINE disabled');
}

// 3. God page: /me 401 shows login; «เข้าด้วยบัญชี» goes to LINE authorize.
{
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true, locale: 'th-TH' });
  const page = await ctx.newPage();
  await mockApi(page, { healthOk: true });
  const godUrl = new URL('god.html', BASE).href;
  await page.goto(godUrl, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('god-login-account').waitFor({ timeout: 20000 });
  await page.waitForTimeout(300);
  await shot(page, 'after-god-login-me-401');
  const loginText = await page.locator('main.login').innerText();
  assert.ok(loginText.includes('เข้าด้วยบัญชี') || (await page.getByTestId('god-login-account').count()) === 1, 'login page with account button');

  const [nav] = await Promise.all([
    page.waitForURL(/access\.line\.me\/oauth2\/v2\.1\/authorize/, { timeout: 15000 }),
    page.getByTestId('god-login-account').click(),
  ]);
  const href = page.url();
  assert.ok(/access\.line\.me\/oauth2\/v2\.1\/authorize/.test(href), `expected LINE authorize, got ${href}`);
  assert.ok(href.includes('client_id=e2e-line-channel'), 'authorize uses the mocked channel id');
  await shot(page, 'after-god-account-line-authorize');
  await ctx.close();
  console.log('god: /me 401 → login; เข้าด้วยบัญชี → LINE authorize');
}

await browser.close();
console.log('godMe401LineLogin e2e passed');
