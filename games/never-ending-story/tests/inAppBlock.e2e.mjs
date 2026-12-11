// In-app browser block in real engines: WebKit with the LINE iOS user agent (iPhone emulation, 390x844) and
// Chromium with the LINE Android / Facebook user agents. LINE is blocked for every player (no flag). Checks the
// openExternalBrowser redirect keeps invite= and the hash, the loop guard shows the block screen, ?blockinapp=off
// does not skip LINE, Facebook without the flag still plays, normal browsers and the LINE login callback are left
// alone, the flag still follows the cached God access for the other apps, and the PWA manifest/service worker are
// installable.
//   npm run build && node tests/inAppBlock.e2e.mjs      (SHOTS=/dir to save screenshots)
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { chromium, webkit, devices } from 'playwright';

const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const DIST = new URL('../dist/', import.meta.url).pathname;
assert.ok(existsSync(join(DIST, 'index.html')), 'run `npm run build` first');

const UA = {
  lineIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.10.0',
  lineAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36 Line/14.10.0',
  facebook: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/460.0.0.0.0]',
  safari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
};

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json' };
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/never') { res.writeHead(301, { location: '/never/' }); return res.end(); }
  if (url.pathname.startsWith('/never/api/')) { res.writeHead(503); return res.end('down'); }
  let rel = decodeURIComponent(url.pathname.replace(/^\/never\//, ''));
  if (!rel || rel.endsWith('/') || rel === 'callback') rel = rel === 'callback' ? 'index.html' : rel + 'index.html';
  const file = join(DIST, rel);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;
const BASE = `${ORIGIN}/never/`;

const wk = await webkit.launch();
const cr = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });

async function open(engine, ua, path, { godCache = false, ctxOpts = {}, init } = {}) {
  const device = engine === 'webkit' ? devices['iPhone 14'] : devices['Pixel 7'];
  const ctx = await (engine === 'webkit' ? wk : cr).newContext({ ...device, userAgent: ua, serviceWorkers: 'block', locale: 'th-TH', ...ctxOpts });
  const page = await ctx.newPage();
  const requests = [];
  page.on('request', (r) => { if (r.isNavigationRequest()) requests.push(r.url()); });
  await page.route('**/api/**', (route) => route.abort());
  if (godCache) await page.addInitScript(() => localStorage.setItem('nesg.godAccess.v1', JSON.stringify({ role: 'god', actions: ['admin:access', 'feature:block-inapp-browser'] })));
  if (init) await init(page);
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded' });
  return { ctx, page, requests };
}
const blocked = (page) => page.locator('[data-testid="inapp-block"]');
const shot = (page, name) => SHOTS && page.screenshot({ path: join(SHOTS, `${name}.png`) });

// 1. LINE iOS (WebKit), flag forced on: redirect request carries invite + hash, then the block screen (no loop).
{
  const { ctx, page, requests } = await open('webkit', UA.lineIos, '?invite=ABCD-EFGH&blockinapp=on#/challenge/jig/easy/7');
  await blocked(page).waitFor({ timeout: 20000 });
  await page.waitForLoadState('domcontentloaded');
  const hit = requests.find((u) => u.includes('openExternalBrowser=1'));
  assert.ok(hit, `LINE iOS: a navigation with openExternalBrowser=1 was started (${requests.join(' | ')})`);
  const u = new URL(hit);
  assert.equal(u.pathname, '/never/', 'redirect keeps the path');
  assert.equal(u.searchParams.get('invite'), 'ABCD-EFGH', 'redirect keeps invite=');
  assert.equal(new URL(page.url()).hash, '#/challenge/jig/easy/7', 'hash kept');
  assert.equal(await page.locator('.phone').count(), 0, 'the game is not mounted');
  const link = await page.locator('[data-testid="iab-url"]').inputValue();
  assert.ok(link.includes('invite=ABCD-EFGH') && link.endsWith('#/challenge/jig/easy/7'), `copy link keeps invite and hash: ${link}`);
  assert.ok(!link.includes('openExternalBrowser') && !link.includes('blockinapp'), 'copy link has no helper params');
  assert.ok((await page.locator('[data-testid="iab-open-steps"]').innerText()).includes('Safari'), 'iOS steps mention Safari');
  assert.ok((await page.locator('[data-testid="iab-pwa-steps"]').innerText()).includes('หน้าจอโฮม'), 'iOS PWA step: Add to Home Screen');
  assert.ok((await page.evaluate(() => navigator.userAgent)).includes('Line/'), 'LINE UA is in effect');
  const sh = await page.evaluate(() => ({ y: scrollY, h: document.documentElement.scrollHeight, ih: innerHeight }));
  assert.ok(sh.h <= sh.ih + 1, `block screen does not scroll the document (${sh.h} > ${sh.ih})`);
  await ctx.close();
}

// 2. LINE iOS, no flag and no God cache: every player is still redirected, then the block screen (no loop).
{
  const { ctx, page, requests } = await open('webkit', UA.lineIos, '?invite=ABCD-EFGH#/room');
  await blocked(page).waitFor({ timeout: 20000 });
  assert.ok(requests.some((u) => u.includes('openExternalBrowser=1') && u.includes('invite=ABCD-EFGH')), 'LINE blocks without the flag');
  assert.equal(await page.locator('.phone').count(), 0, 'the game is not mounted');
  await ctx.close();
}

// 2b. ?blockinapp=off does not let a player skip the LINE block.
{
  const { ctx, page, requests } = await open('webkit', UA.lineIos, '?blockinapp=off');
  await blocked(page).waitFor({ timeout: 20000 });
  assert.ok(requests.some((u) => u.includes('openExternalBrowser=1')), 'blockinapp=off still redirects LINE');
  assert.equal(await page.locator('.phone').count(), 0, 'blockinapp=off does not start the game');
  await ctx.close();
}

// 2c. Facebook without the flag (and without ?blockinapp=on) still plays.
{
  const { ctx, page, requests } = await open('webkit', UA.facebook, '');
  await page.waitForSelector('.phone', { timeout: 30000 });
  assert.equal(await blocked(page).count(), 0, 'facebook flag off: no block screen');
  assert.ok(!requests.some((u) => u.includes('openExternalBrowser')), 'facebook flag off: no redirect');
  await ctx.close();
}

// 3. LINE iOS with cached God access: still redirects. LINE does not need the flag; a God session must not break it.
{
  const { ctx, page, requests } = await open('webkit', UA.lineIos, '?invite=ZZZZ-1111', { godCache: true });
  await blocked(page).waitFor({ timeout: 20000 });
  assert.ok(requests.some((u) => u.includes('openExternalBrowser=1') && u.includes('invite=ZZZZ-1111')), 'God cache does not stop the LINE redirect');
  await ctx.close();
}

// 4. Safari with helper params (the result of the redirect): the game starts, the address bar is tidied, invite kept.
{
  const { ctx, page } = await open('webkit', UA.safari, '?invite=ABCD-EFGH&openExternalBrowser=1&blockinapp=on#/room');
  await page.waitForSelector('.phone', { timeout: 30000 });
  assert.equal(await blocked(page).count(), 0, 'Safari is never blocked');
  await page.waitForTimeout(500);
  const loc = new URL(page.url());
  assert.ok(!loc.search.includes('openExternalBrowser') && !loc.search.includes('blockinapp'), `helper params removed: ${loc.search}`);
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => /invite/i.test(k)));
  assert.ok(stored.length > 0, 'invite code was captured on this device');
  await ctx.close();
}

// 5. Facebook in-app browser: no redirect, the block screen at once.
{
  const { ctx, page, requests } = await open('webkit', UA.facebook, '?invite=ABCD-EFGH&blockinapp=on');
  await blocked(page).waitFor({ timeout: 20000 });
  assert.ok(!requests.some((u) => u.includes('openExternalBrowser')), 'only LINE gets the redirect');
  assert.equal(await blocked(page).getAttribute('data-kind'), 'facebook');
  await ctx.close();
}

// 6. LINE Android (Chromium): redirect then block screen with Android steps, copy button, install button on the event.
{
  const { ctx, page, requests } = await open('chromium', UA.lineAndroid, '?invite=ABCD-EFGH&blockinapp=on#/room', { ctxOpts: { permissions: ['clipboard-read', 'clipboard-write'] } });
  await blocked(page).waitFor({ timeout: 20000 });
  assert.ok(requests.some((u) => u.includes('openExternalBrowser=1') && u.includes('invite=ABCD-EFGH')), 'LINE Android redirects');
  assert.ok((await page.locator('[data-testid="iab-open-steps"]').innerText()).includes('⋮'), 'Android steps');
  assert.equal(await page.locator('[data-testid="iab-install"]').count(), 0, 'no install button without beforeinstallprompt');
  await page.locator('[data-testid="iab-copy"]').click();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(clip.includes('invite=ABCD-EFGH') && !clip.includes('openExternalBrowser'), `clipboard has the clean link: ${clip}`);
  await page.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => Promise.resolve(); window.dispatchEvent(e); });
  await page.locator('[data-testid="iab-install"]').waitFor({ timeout: 3000 });
  await ctx.close();
}

// 7. The LINE login callback itself is never redirected or blocked (its state lives in this browser).
//    With no saved OAuth state the handler then leaves for the game; that next page is still inside LINE, so it blocks.
{
  const { ctx, page, requests } = await open('webkit', UA.lineIos, 'callback?code=x&state=y&blockinapp=on', {
    init: (p) => p.addInitScript(() => {
      const mark = () => {
        if (location.pathname.endsWith('/callback') && document.querySelector('[data-testid="inapp-block"]')) sessionStorage.setItem('nes-callback-blocked', '1');
      };
      const arm = () => new MutationObserver(mark).observe(document.documentElement, { childList: true, subtree: true });
      if (document.documentElement) arm();
      else document.addEventListener('DOMContentLoaded', arm);
    }),
  });
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => sessionStorage.getItem('nes-callback-blocked')), null, 'callback document never showed the block screen');
  assert.ok(!requests.some((u) => {
    const url = new URL(u);
    return url.pathname.endsWith('/callback') && url.searchParams.has('openExternalBrowser');
  }), `callback was not rewritten: ${requests.join(' | ')}`);
  assert.ok(!new URL(page.url()).pathname.endsWith('/callback'), 'callback handler still returns to the game');
  await blocked(page).waitFor({ timeout: 5000 });
  assert.equal(await page.locator('.phone').count(), 0, 'after the callback, LINE still does not run the game');
  await ctx.close();
}

// 7b. Block screen at 390x844, LINE iOS user agent, Thai and English (the fallback, param already present: no second redirect).
for (const [locale, name, title] of [
  ['th-TH', 'line-inapp-block-th', 'เปิดเกมในเบราว์เซอร์ปกติ'],
  ['en-US', 'line-inapp-block-en', 'Open the game in your browser'],
]) {
  const { ctx, page, requests } = await open('webkit', UA.lineIos, '?invite=ABCD-EFGH&openExternalBrowser=1#/room', {
    ctxOpts: { locale, viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 },
  });
  await blocked(page).waitFor({ timeout: 20000 });
  assert.equal(requests.length, 1, `${name}: no second redirect (${requests.join(' | ')})`);
  assert.ok(requests[0].includes('openExternalBrowser=1'), `${name}: opened on the already-external URL`);
  assert.equal(await blocked(page).getAttribute('data-kind'), 'line', `${name}: kind`);
  assert.equal(await page.locator('.phone').count(), 0, `${name}: game not mounted`);
  const vp = page.viewportSize();
  assert.deepEqual(vp, { width: 390, height: 844 }, `${name} viewport`);
  assert.ok((await page.locator('.iab-title').innerText()).includes(title), `${name} title: ${title}`);
  assert.ok((await page.locator('[data-testid="iab-open-steps"]').innerText()).includes('Safari'), `${name} mentions Safari`);
  const link = await page.locator('[data-testid="iab-url"]').inputValue();
  assert.ok(link.includes('invite=ABCD-EFGH') && !link.includes('openExternalBrowser'), `${name} copy link: ${link}`);
  await shot(page, name);
  await ctx.close();
}

// 8. PWA: manifest fields, icons, a fetch handler in sw.js, and Chromium reports no installability errors.
{
  const manifest = JSON.parse(readFileSync(join(DIST, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.name && manifest.short_name && manifest.start_url && manifest.scope, 'manifest has name, short_name, start_url, scope');
  for (const size of ['192x192', '512x512']) assert.ok(manifest.icons.some((i) => i.sizes === size && i.purpose === 'any'), `icon ${size}`);
  for (const i of manifest.icons) assert.ok(existsSync(join(DIST, i.src)), `icon file ${i.src}`);
  assert.match(readFileSync(join(DIST, 'sw.js'), 'utf8'), /addEventListener\('fetch'/, 'sw.js handles fetch');
  // A persistent profile: Chromium never reports installability in an incognito context.
  const profile = mkdtempSync(join(tmpdir(), 'nes-pwa-'));
  const ctx = await chromium.launchPersistentContext(profile, { executablePath: CHROME, args: ['--no-sandbox'], ...devices['Pixel 7'] });
  const page = await ctx.newPage();
  await page.route('**/api/**', (route) => route.abort());
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForFunction(() => navigator.serviceWorker?.controller || navigator.serviceWorker?.ready.then(() => true), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const cdp = await ctx.newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors.map((e) => e.errorId), [], `Chromium installability errors: ${JSON.stringify(installabilityErrors)}`);
  await ctx.close();
  rmSync(profile, { recursive: true, force: true });
}

await wk.close();
await cr.close();
server.close();
console.log('ok inAppBlock: LINE always redirects (flag or not, blockinapp=off included), block screen on loop, Facebook stays behind the flag, callback + Safari untouched, PWA installable');
