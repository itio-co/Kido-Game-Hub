// Level-map node labels (number and Thai «ล็อก») sit in the centre of the circle.
//   npm run build && CHROME=/usr/bin/google-chrome-stable node tests/levelMapNodes.e2e.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const DIST = new URL('../dist/', import.meta.url).pathname;
assert.ok(existsSync(join(DIST, 'index.html')), 'run `npm run build` first');

const CENTER_TOL = 4; // px, CSS pixels — Thai tone marks sit inside a 1.25 line-box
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
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/never') { res.writeHead(301, { location: '/never/' }); return res.end(); }
  if (url.pathname.startsWith('/never/api/')) { res.writeHead(503); return res.end('down'); }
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
const BASE = `http://127.0.0.1:${server.address().port}/never/`;

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });
const context = await browser.newContext({
  viewport: { width: 473, height: 1024 },
  deviceScaleFactor: 2,
  hasTouch: true,
  locale: 'th-TH',
});
const page = await context.newPage();
await page.addInitScript((s) => {
  localStorage.setItem('nesg.player.v1', s);
  localStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId: 'e2e-087-lvn', nickname: 'Map' }));
  sessionStorage.setItem('seeded', '1');
}, save);
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.lvwrap', { timeout: 30000 });
await page.waitForSelector('.lvn.open', { timeout: 10000 });
await page.waitForSelector('.lvn.lock', { timeout: 10000 });
await page.evaluate(() => { const phone = document.querySelector('.phone'); if (phone) phone.scrollTop = 0; });

function offset(box, label) {
  const mid = (r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
  const a = mid(box.node);
  const b = mid(box.label);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  assert.ok(Math.abs(dx) <= CENTER_TOL, `${label} horizontal offset ${dx.toFixed(2)}px`);
  assert.ok(Math.abs(dy) <= CENTER_TOL, `${label} vertical offset ${dy.toFixed(2)}px`);
  assert.ok(box.label.y >= box.node.y - 1, `${label} clipped at the top`);
  assert.ok(box.label.y + box.label.height <= box.node.y + box.node.height + 1, `${label} clipped at the bottom`);
  return { dx, dy };
}

const measure = (loc) => loc.evaluate((el) => {
  const node = el.getBoundingClientRect();
  const label = el.querySelector('b')?.getBoundingClientRect();
  return {
    text: el.querySelector('b')?.textContent ?? '',
    node: { x: node.x, y: node.y, width: node.width, height: node.height },
    label: label ? { x: label.x, y: label.y, width: label.width, height: label.height } : null,
  };
});

const open = await measure(page.locator('.lvn.open'));
assert.equal(open.text, '1');
assert.ok(open.label, 'open node has a label');
const openOff = offset(open, 'open node 1');

const lock = await measure(page.locator('.lvn.lock').first());
assert.equal(lock.text, 'ล็อก');
assert.ok(lock.label, 'locked node has a label');
const lockOff = offset(lock, 'locked node');


function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

const badgeBox = await page.locator('[data-testid="version-badge"]').boundingBox();
const hudBox = await page.locator('[data-testid="game-status-bar"]').boundingBox();
assert.ok(badgeBox && hudBox, 'version badge and HUD are on screen');
assert.ok(badgeBox.y + 1 >= hudBox.y && badgeBox.y + badgeBox.height <= hudBox.y + hudBox.height + 1, 'badge sits inside the HUD band');
const nodes = await page.locator('.lvn').all();
assert.ok(nodes.length >= 2, 'level nodes are on the map');
const playBox = await page.locator('[data-testid="game-play-header"]').boundingBox();
assert.ok(playBox, 'play header is on screen');
for (const node of nodes) {
  const box = await node.boundingBox();
  if (!box || box.width === 0) continue;
  assert.ok(!overlaps(badgeBox, box), `version badge overlaps a level node at y=${box.y.toFixed(1)}`);
  assert.ok(!overlaps(playBox, box), `play header overlaps a level node at y=${box.y.toFixed(1)}`);
}

await page.evaluate(() => window.dispatchEvent(new Event('online')));
await page.locator('[data-testid="offline-badge"]').waitFor({ timeout: 15000 });
const offlineBox = await page.locator('[data-testid="offline-badge"]').boundingBox();
assert.ok(offlineBox, 'offline icon is visible');
assert.ok(!overlaps(badgeBox, offlineBox), 'version badge overlaps the offline icon');

const badge = page.locator('[data-testid="version-badge"]');
for (let i = 0; i < 8; i += 1) await badge.click({ timeout: 1000 });
await page.locator('[data-testid="god-login-offline"]').waitFor({ timeout: 5000 });
assert.equal(await page.locator('[data-testid="god-login-password"]').count(), 0, 'offline 8-tap does not open the password form');
assert.ok((await page.locator('[data-testid="god-login-offline"]').innerText()).includes('ออนไลน์'), 'needs-online message');
await page.locator('[data-testid="god-login"] .close').click();
await page.locator('[data-testid="god-login"]').waitFor({ state: 'detached', timeout: 5000 });

console.log(`levelMapNodes e2e ok: open dx=${openOff.dx.toFixed(2)} dy=${openOff.dy.toFixed(2)}; lock dx=${lockOff.dx.toFixed(2)} dy=${lockOff.dy.toFixed(2)}`);
await browser.close();
server.close();
