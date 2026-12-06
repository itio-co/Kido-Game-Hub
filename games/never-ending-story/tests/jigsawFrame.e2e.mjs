// Practice jigsaw map + play: the shared status bar stays in view and the
// document / .phone frame do not scroll.
//   npm run build && CHROME=/usr/bin/google-chrome-stable node tests/jigsawFrame.e2e.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const DIST = new URL('../dist/', import.meta.url).pathname;
assert.ok(existsSync(join(DIST, 'index.html')), 'run `npm run build` first');

const VIEWPORTS = [
  { width: 412, height: 915, label: '412x915' },
  { width: 360, height: 740, label: '360x740' },
  { width: 390, height: 844, label: '390x844' },
  { width: 1280, height: 800, label: '1280x800' },
];

function seed(lvGame = 'jig') {
  return JSON.stringify({
    version: 1,
    player: {
      onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false,
      calendarTheme: null, decor: {}, room: { calendar: 'original' }, locale: 'th', localeSource: 'user',
    },
    knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
    caseState: { facts: {} },
    flow: {
      evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false,
      mapUnlocked: false, difficulty: 'ง่าย', played: [`flow/practice/${lvGame}`], seen: [`flow/practice/${lvGame}`],
      levels: { cross: [], jig: [], slide: [] }, bag: [],
      nav: {
        screen: 'level-map', history: ['player-room', 'practice'], slot: 'now', page: 0,
        talkSlug: null, context: 'practice', practice: true, lvGame, lvN: 1, schema: 2,
      },
    },
  });
}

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

function inView(r, innerH, innerW) {
  return !!r && r.bottom > 0 && r.top < innerH && r.right > 0 && r.left < innerW;
}

async function frame(page) {
  return page.evaluate(() => {
    const se = document.scrollingElement;
    const phone = document.querySelector('.phone');
    const bar = document.querySelector('[data-testid="game-status-bar"]');
    const br = bar?.getBoundingClientRect();
    return {
      innerH: window.innerHeight,
      innerW: window.innerWidth,
      doc: { scrollTop: se?.scrollTop ?? 0, scrollLeft: se?.scrollLeft ?? 0, scrollHeight: se?.scrollHeight ?? 0 },
      phone: phone ? { scrollTop: phone.scrollTop, scrollLeft: phone.scrollLeft, scrollWidth: phone.scrollWidth, clientWidth: phone.clientWidth } : null,
      bar: br ? { top: br.top, bottom: br.bottom, left: br.left, right: br.right, height: br.height } : null,
    };
  });
}

function assertFrame(m, label) {
  assert.ok(m.bar, `${label}: status bar is in the DOM`);
  assert.ok(inView(m.bar, m.innerH, m.innerW), `${label}: status bar in view (top=${m.bar.top})`);
  assert.ok(m.bar.top >= 0, `${label}: status bar top is on screen, got ${m.bar.top}`);
  assert.ok(m.doc.scrollHeight <= m.innerH, `${label}: document.scrollHeight ${m.doc.scrollHeight} > innerHeight ${m.innerH}`);
  assert.equal(m.doc.scrollTop, 0, `${label}: document.scrollTop`);
  assert.equal(m.doc.scrollLeft, 0, `${label}: document.scrollLeft`);
  assert.ok(m.phone, `${label}: .phone exists`);
  assert.equal(m.phone.scrollTop, 0, `${label}: .phone.scrollTop`);
  assert.equal(m.phone.scrollLeft, 0, `${label}: .phone.scrollLeft`);
  assert.ok(m.phone.scrollWidth <= m.phone.clientWidth + 1, `${label}: no horizontal overflow (${m.phone.scrollWidth} > ${m.phone.clientWidth})`);
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function open(viewport, lvGame = 'jig') {
  const wide = viewport.width >= 1000;
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: wide ? 1 : 2,
    hasTouch: !wide,
    isMobile: !wide,
    serviceWorkers: 'block',
    locale: 'th-TH',
  });
  const page = await ctx.newPage();
  await page.route('**/api/**', (route) => route.abort());
  await page.addInitScript((s) => {
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId: 'e2e-jig-frame', nickname: 'Frame' }));
    sessionStorage.setItem('seeded', '1');
  }, seed(lvGame));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  return { ctx, page };
}

for (const vp of VIEWPORTS) {
  {
    const { ctx, page } = await open(vp, 'jig');
    await page.waitForSelector('.lvwrap', { timeout: 30000 });
    await page.waitForSelector('.lvn.open', { timeout: 10000 });
    await page.waitForTimeout(700);
    assertFrame(await frame(page), `jigsaw map ${vp.label}`);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(vp, 'jig');
    await page.waitForSelector('.lvwrap', { timeout: 30000 });
    await page.waitForTimeout(400);
    await page.locator('.lvn.open').first().click();
    await page.waitForSelector('[data-testid="jigsaw-board"]', { timeout: 20000 });
    await page.waitForTimeout(700);
    assertFrame(await frame(page), `jigsaw play ${vp.label}`);
    await ctx.close();
  }
}

{
  const { ctx, page } = await open({ width: 412, height: 915 }, 'cross');
  await page.waitForSelector('.lvwrap', { timeout: 30000 });
  await page.waitForSelector('.lvn.open', { timeout: 10000 });
  await page.waitForTimeout(700);
  assertFrame(await frame(page), 'crossword map 412x915');
  await ctx.close();
}

await browser.close();
server.close();
console.log('ok jigsawFrame: status bar stays in view; no document or phone-frame scroll');
