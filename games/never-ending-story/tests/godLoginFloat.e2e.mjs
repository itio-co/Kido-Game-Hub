// GOD float right after the password login, even when GET /me answers 500 (the prod 0.8.7 failure).
//   npm run build && CHROME=/usr/bin/google-chrome-stable node tests/godLoginFloat.e2e.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const DIST = new URL('../dist/', import.meta.url).pathname;
assert.ok(existsSync(join(DIST, 'index.html')), 'run `npm run build` first');

const FAKE_PLAYER_TOKEN = 'e2e-player-token';
const save = JSON.stringify({
  version: 1,
  player: {
    onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false,
    calendarTheme: null, decor: {}, room: { calendar: 'original' }, locale: 'th', localeSource: 'user',
  },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false,
    mapUnlocked: false, difficulty: 'ง่าย', played: [], seen: [],
    levels: { cross: [], jig: [], slide: [] }, bag: [],
    nav: {
      screen: 'level-map', history: ['player-room', 'practice'], slot: 'now', page: 0,
      talkSlug: null, context: 'practice', practice: true, lvGame: 'cross', lvN: 1, schema: 2,
    },
  },
});

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.glb': 'model/gltf-binary', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json',
};

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}


// Mock server state per scenario. Cookie-only /me = nes_god cookie and no bearer.
let mode = { loginActions: true, cookieFails: 0, cookieAlways500: false, bearerPet: false };
let cookieHits = 0; let bearerHits = 0;
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/never') { res.writeHead(301, { location: '/never/' }); return res.end(); }
  if (url.pathname === '/never/api/health') return json(res, 200, { ok: true });
  if (url.pathname === '/never/api/god/login' && req.method === 'POST') {
    res.setHeader('set-cookie', 'nes_god=e2e-session; Path=/never; HttpOnly; SameSite=Strict');
    return json(res, 200, mode.loginActions ? { ok: true, expiresAt: Date.now() + 1000, role: 'super_god', via: 'password', actions: ['god_pet:use', 'admin:access'] } : { ok: true, expiresAt: Date.now() + 1000 });
  }
  if (url.pathname === '/never/api/god/me') {
    const auth = req.headers.authorization ?? '';
    const hasCookie = /(?:^|;\s*)nes_god=/.test(req.headers.cookie ?? '');
    if (auth) { bearerHits++; return json(res, 200, mode.bearerPet && hasCookie ? { ok: true, role: 'super_god', via: 'token', actions: ['god_pet:use'] } : { ok: true, role: 'player', via: 'token', actions: [] }); }
    if (!hasCookie) return json(res, 401, { ok: false, error: 'unauthorized' });
    cookieHits++;
    if (mode.cookieAlways500 || cookieHits <= mode.cookieFails) return json(res, 500, { ok: false, error: 'internal' });
    return json(res, 200, { ok: true, role: 'super_god', via: 'password', actions: ['god_pet:use', 'admin:access'] });
  }
  if (url.pathname.startsWith('/never/api/')) return json(res, 404, { ok: false });
  let rel = decodeURIComponent(url.pathname.replace(/^\/never\//, ''));
  if (!rel || rel.endsWith('/')) rel += 'index.html';
  const file = join(DIST, rel);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const BASE = `http://127.0.0.1:${port}/never/`;
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function loginAndTime(label, next, budgetMs) {
  mode = next; cookieHits = 0; bearerHits = 0;
  const ctx = await browser.newContext({ viewport: { width: 473, height: 1024 }, deviceScaleFactor: 1, hasTouch: true, locale: 'th-TH' });
  const page = await ctx.newPage();
  await page.addInitScript(([s, token]) => {
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId: 'e2e-088-god-float', nickname: 'Map' }));
    localStorage.setItem('nesg.playerToken.v1', token);
    sessionStorage.setItem('seeded', '1');
  }, [save, FAKE_PLAYER_TOKEN]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.lvwrap', { timeout: 30000 });
  const badge = page.locator('[data-testid="version-badge"]');
  await badge.waitFor({ timeout: 10000 });
  await page.waitForTimeout(700);
  assert.equal(await page.locator('[data-testid="god-float"]').count(), 0, `${label}: no float before login`);
  for (let i = 0; i < 8; i += 1) await badge.click({ timeout: 1000 });
  await page.locator('[data-testid="god-login-password"]').waitFor({ timeout: 5000 });
  await page.locator('[data-testid="god-login-password"]').fill('anything');
  cookieHits = 0;
  const t0 = Date.now();
  await page.locator('button[type=submit]').click();
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 15000 });
  const ms = Date.now() - t0;
  assert.ok(ms <= budgetMs, `${label}: float after ${ms}ms, budget ${budgetMs}ms`);
  await ctx.close();
  console.log(`  ${label}: float in ${ms}ms (cookie /me hits ${cookieHits}, bearer ${bearerHits})`);
}

// 1) Login answer carries role + actions: float at once, even though cookie /me is always 500.
await loginAndTime('login-actions+me-500', { loginActions: true, cookieAlways500: true, bearerPet: false }, 1500);
// 2) Older server (no actions in the login answer): cookie /me fails twice, the retry gets it.
await loginAndTime('retry-after-2x500', { loginActions: false, cookieFails: 2, bearerPet: false }, 3500);
// 3) Cookie /me never works: the player bearer path is the fallback.
await loginAndTime('bearer-fallback', { loginActions: false, cookieAlways500: true, bearerPet: true }, 4500);

console.log('godLoginFloat e2e ok');
await browser.close();
server.close();
