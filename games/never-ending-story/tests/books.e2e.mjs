// Books 2.0.0 end to end: the old Book Mark list moves into the library and uploads to D1, a book is found through
// the Worker's Google Books search and added, shelves work, the library survives a reload, and the room shelf counts it.
// Serves dist + the real Worker (in process, node:sqlite). Not in `npm test` (needs a browser):
//   DIST=dist CHROME=/usr/bin/google-chrome-stable SHOTS=/path node tests/books.e2e.mjs
// Google is stubbed unless REAL_SEARCH=1 and GOOGLE_BOOKS_API_KEY is set (local runs only; the key is never printed).
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright';
import { rolldown } from 'rolldown';

const DIST = resolve(process.env.DIST ?? 'dist');
const SHOTS = process.env.SHOTS ?? '';
const REAL = process.env.REAL_SEARCH === '1' && !!process.env.GOOGLE_BOOKS_API_KEY;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const bundle = await rolldown({ input: 'worker/index.ts' });
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
const stmt = (sql) => {
  let args = [];
  const s = {
    bind(...a) { args = a.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v)); return s; },
    async first() { return sqlite.prepare(sql).get(...args) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...args) }; },
    async run() { const r = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
  };
  return s;
};
const db = { prepare: stmt, async batch(list) { const out = []; for (const s of list) out.push(await s.run()); return out; } };
const env = {
  APP_BASE: '/never',
  ASSETS_KV: { async getWithMetadata() { return { value: null, metadata: null }; }, async get() { return null; } },
  DB: db,
  GOOGLE_BOOKS_API_KEY: REAL ? process.env.GOOGLE_BOOKS_API_KEY : 'fake-e2e-key',
};
if (!REAL) {
  const v = (id, title, authors, year, pages) => ({ id, volumeInfo: { title, authors, publishedDate: year, pageCount: pages, maturityRating: 'NOT_MATURE', description: 'A test book.' } });
  const items = [
    v('e2evol00001', 'Harry Potter and the Philosopher\'s Stone', ['J.K. Rowling'], '1997', 223),
    v('e2evol00002', 'Harry Potter and the Chamber of Secrets', ['J.K. Rowling'], '1998', 251),
  ];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.hostname !== 'www.googleapis.com') return realFetch(input, init);
    const m = url.pathname.match(/\/volumes\/([^/]+)$/);
    if (m) return Response.json(items.find((i) => i.id === m[1]) ?? {}, { status: items.some((i) => i.id === m[1]) ? 200 : 404 });
    return Response.json({ totalItems: items.length, items });
  };
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/never/api/')) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const r = await worker.fetch(new Request(`http://${req.headers.host}${url.pathname}${url.search}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) }), env);
      res.writeHead(r.status, Object.fromEntries(r.headers));
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    let rel = decodeURIComponent(url.pathname.replace(/^\/never\//, ''));
    if (!rel || rel.endsWith('/')) rel += 'index.html';
    const file = join(DIST, rel);
    if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(readFileSync(file));
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/never/`;

const nav = { screen: 'player-room', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'hub', schema: 2, practice: false };
const legacy = [
  { id: '0b1c2d3e-1111-4000-8000-000000000001', title: 'แฮร์รี่ พอตเตอร์ กับศิลาอาถรรพ์', author: 'J.K. Rowling', category: 'fiction', status: 'reading', percent: 45, page: 120, totalPages: 267 },
  { id: '0b1c2d3e-1111-4000-8000-000000000002', title: 'เจ้าชายน้อย', author: 'Antoine de Saint-Exupéry', category: 'fiction', status: 'finished' },
  { id: '0b1c2d3e-1111-4000-8000-000000000003', title: 'Sapiens', author: 'Yuval Noah Harari', category: 'nonfiction', status: 'want' },
  { id: '0b1c2d3e-1111-4000-8000-000000000004', title: 'โดราเอมอน เล่ม 1', author: '', category: 'comics', status: 'want' },
];
const save = JSON.stringify({ version: 1, player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original' }, locale: 'th', localeSource: 'user', bookmark: { books: legacy } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 }, caseState: { facts: {} },
  flow: { evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false, difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], nav } });

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome-stable', args: ['--no-sandbox', '--use-gl=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 473, height: 1024 }, hasTouch: true, locale: 'th-TH', serviceWorkers: 'block' });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.error('pageerror', e.message));
await page.addInitScript(([s]) => {
  if (sessionStorage.getItem('seeded')) return;
  localStorage.setItem('nesg.player.v1', s);
  sessionStorage.setItem('seeded', '1');
}, [save]);
const shot = async (name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: join(SHOTS, name) }); } };
const rows = (sql, ...a) => sqlite.prepare(sql).all(...a);
async function until(fn, msg, ms = 15000) {
  const t0 = Date.now();
  for (;;) { if (await fn()) return; if (Date.now() - t0 > ms) throw new Error(`timeout: ${msg}`); await new Promise((r) => setTimeout(r, 200)); }
}

// 1. The old route still opens the library; the Book Mark list is there and uploads once.
await page.goto(BASE + '#/play/bookmark', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid="books-game"]', { timeout: 30000 });
for (const b of legacy) await page.locator(`[data-testid="books-item-${b.id}"]`).waitFor({ timeout: 10000 });
await until(() => rows("SELECT id FROM player_books WHERE source='legacy'").length === 4, 'legacy books uploaded to D1');
const owner = rows('SELECT DISTINCT player_id FROM player_books');
assert.equal(owner.length, 1);
assert.equal(rows('SELECT count(*) n FROM book_collections WHERE removed_at IS NULL')[0].n, 3, 'categories became shelves (fiction, nonfiction, comics)');
const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('nesg.player.v1')).player.bookmark.books.length);
assert.equal(kept, 4, 'the old bookmark list stays in the save for rollback');
await shot('after-list.png');

// 2. Search Google Books and add a book.
await page.locator('[data-testid="books-add"]').click();
await page.locator('[data-testid="books-search-input"]').fill('harry potter');
await page.locator('[data-testid="books-search-go"]').click();
await page.waitForSelector('[data-testid="books-results"] [data-testid^="books-result-"]', { timeout: 20000 });
await page.waitForTimeout(REAL ? 2500 : 300); // covers
await shot('after-search.png');
const first = page.locator('[data-testid^="books-result-"]').first();
const volumeId = (await first.getAttribute('data-testid')).replace('books-result-', '');
await first.click();
await page.waitForSelector('[data-testid="books-pick"]');
await shot('after-pick.png');
await page.locator('[data-testid="books-pick-add"]').click();
await until(() => rows('SELECT id FROM player_books WHERE volume_id=? AND removed_at IS NULL', volumeId).length === 1, 'searched book saved in D1');
await page.waitForSelector('[data-testid="books-list"]');
assert.equal(await page.locator('[data-testid^="books-item-"]').count(), 5);

// 3. Shelves screen.
await page.locator('[data-testid="books-manage-shelves"]').click();
await page.waitForSelector('[data-testid="books-shelves"]');
await page.locator('[data-testid="books-new-shelf"]').fill('อ่านก่อนนอน');
await page.locator('[data-testid="books-new-shelf-add"]').click();
await until(() => rows("SELECT id FROM book_collections WHERE name='อ่านก่อนนอน'").length === 1, 'new shelf saved');
await shot('after-shelves.png');
await page.goBack().catch(() => {});

// 4. Reload: the library comes back.
await page.goto(BASE + '#/play/books', { waitUntil: 'domcontentloaded' });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid="books-game"]', { timeout: 30000 });
await until(async () => (await page.locator('[data-testid^="books-item-"]').count()) === 5, 'library persists after reload');

// 5. Room shelf counts the library.
await page.locator('[data-testid="books-exit"]').click();
await page.waitForSelector('.room .backdrop', { timeout: 15000 });
await page.waitForTimeout(1200);
const label = await page.locator('[data-testid="hotspot-books"]').getAttribute('aria-label');
assert.ok(label.includes('5'), label);
await shot('after-room.png');

await browser.close();
server.close();
console.log(`books e2e ok (${REAL ? 'real Google search' : 'stubbed Google'})`);
