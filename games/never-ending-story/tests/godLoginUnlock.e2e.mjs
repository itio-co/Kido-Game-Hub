// Version-badge God unlock: cookie-first /me skips the password form; no cookie shows it.
// Offline 8-tap is covered in levelMapNodes.e2e.mjs (API down).
//   npm run build && CHROME=/usr/bin/google-chrome-stable node tests/godLoginUnlock.e2e.mjs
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

const meHits = [];
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/never') { res.writeHead(301, { location: '/never/' }); return res.end(); }
  if (url.pathname === '/never/api/health') return json(res, 200, { ok: true });
  if (url.pathname === '/never/api/god/me') {
    const auth = req.headers.authorization ?? '';
    const cookie = req.headers.cookie ?? '';
    const cookieOnly = /(?:^|;\s*)nes_god=/.test(cookie) && !/^Bearer\s+/i.test(auth);
    meHits.push(cookieOnly ? 'cookie' : auth ? 'bearer' : 'none');
    if (cookieOnly) return json(res, 200, { ok: true, role: 'super_god', via: 'password', actions: ['god_pet:use', 'admin:access'] });
    if (auth) return json(res, 200, { ok: true, role: 'player', via: 'token', actions: [] });
    return json(res, 401, { ok: false, error: 'unauthorized' });
  }
  if (url.pathname.startsWith('/never/api/')) return json(res, 404, { ok: false });
  let rel = decodeURIComponent(url.pathname.replace(/^\/never\//, ''));
  if (!rel || rel.endsWith('/')) rel += 'index.html';
  const file = join(DIST, rel);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404); return res.end('not found');
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const BASE = `http://127.0.0.1:${port}/never/`;

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });

const levelSave = (page) => page.addInitScript(([s, token]) => {
  localStorage.setItem('nesg.player.v1', s);
  localStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId: 'e2e-087-god-login', nickname: 'Map' }));
  localStorage.setItem('nesg.playerToken.v1', token);
  sessionStorage.setItem('seeded', '1');
}, [save, FAKE_PLAYER_TOKEN]);

async function openMap(context) {
  const page = await context.newPage();
  await levelSave(page);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.lvwrap', { timeout: 30000 });
  await page.waitForSelector('[data-testid="version-badge"]', { timeout: 10000 });
  return page;
}

async function eightTap(page) {
  const badge = page.locator('[data-testid="version-badge"]');
  for (let i = 0; i < 8; i += 1) await badge.click({ timeout: 1000 });
}

// 1) No admin cookie: 8-tap opens the password form; Android back (history) closes it.
meHits.length = 0;
const noCookie = await browser.newContext({ viewport: { width: 473, height: 1024 }, deviceScaleFactor: 2, hasTouch: true, locale: 'th-TH' });
const loginPage = await openMap(noCookie);
await eightTap(loginPage);
await loginPage.locator('[data-testid="god-login-password"]').waitFor({ timeout: 5000 });
assert.equal(await loginPage.locator('[data-testid="god-login"]').getAttribute('data-mode'), 'login', 'password form mode');
assert.equal(await loginPage.locator('[data-testid="god-login-password"]').getAttribute('autocomplete'), 'new-password', 'new-password autocomplete');
assert.equal(await loginPage.locator('[data-testid="god-float"]').count(), 0, 'no bubble before login');
await loginPage.goBack();
await loginPage.locator('[data-testid="god-login"]').waitFor({ state: 'detached', timeout: 5000 });
await noCookie.close();

// 2) Live admin cookie + a player bearer that has no god_pet: cookie-only /me wins, no form.
meHits.length = 0;
const withCookie = await browser.newContext({ viewport: { width: 473, height: 1024 }, deviceScaleFactor: 2, hasTouch: true, locale: 'th-TH' });
await withCookie.addCookies([{ name: 'nes_god', value: 'e2e-session', url: `http://127.0.0.1:${port}/never/` }]);
const bubblePage = await openMap(withCookie);
// Startup refresh also cookie-probes when the cache has no pet, so the bubble may already be on.
await bubblePage.waitForTimeout(500);
if (await bubblePage.locator('[data-testid="god-float"]').count() === 0) {
  await eightTap(bubblePage);
  await bubblePage.locator('[data-testid="god-float"]').waitFor({ timeout: 5000 });
}
assert.equal(await bubblePage.locator('[data-testid="god-login"]').count(), 0, 'cookie session does not open the password form');
assert.ok(meHits.includes('cookie'), `cookie-only /me was called (hits: ${meHits.join(',')})`);
await withCookie.close();

console.log(`godLoginUnlock e2e ok: form+back, cookie-first skip; meHits ended with ${meHits.join(',')}`);
await browser.close();
server.close();
