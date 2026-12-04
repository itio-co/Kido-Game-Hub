// Offline play, end to end, against the real Worker code on a throwaway in-memory SQLite (D1 stand-in) + the built dist.
//   npm run build && CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-085-shots node tests/offlinePlay.e2e.mjs
// Covers: precache manifest (every mini game's code + assets, nothing admin), circuit breaker opening on a failing
// health check and closing again, going fully offline (reload from the service worker cache), indicator,
// server-only features disabled, a mini game (stir-fry) played offline, stats kept locally first (IndexedDB) and merged
// into the streak chip and the scoreboard, then reconnecting: the server receives every run exactly once.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright';
import { rolldown } from 'rolldown';

const SHOTS = process.env.SHOTS ?? '/tmp/nes-offline-shots';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const DIST = new URL('../dist/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
assert.ok(existsSync(join(DIST, 'sw.js')), 'run `npm run build` first');

// ---------- 1. precache manifest: every game file is there, the admin app is not ----------
const sw = readFileSync(join(DIST, 'sw.js'), 'utf8');
const manifest = JSON.parse(/const PRECACHE = (\[.*\]);/.exec(sw)[1]).map((u) => decodeURIComponent(u.split('?')[0].replace(/^\.\//, '')));
const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n).slice(DIST.length)]));
const dist = walk(DIST);
const ADMIN = (f) => f === 'sw.js' || f === 'god.html' || f === 'modules.json' || f.endsWith('.webmanifest') || /^assets\/god-[\w-]+\.(js|css)$/.test(f);
const missing = dist.filter((f) => !ADMIN(f) && !manifest.includes(f));
assert.deepEqual(missing, [], 'every non-admin dist file (code chunks, images, data, models, fonts) is precached');
assert.deepEqual(manifest.filter((f) => ADMIN(f)), [], 'admin chunks and the manifest stay out of the precache');
const chunks = manifest.filter((f) => /^assets\/.*\.js$/.test(f));
assert.ok(chunks.length >= 2, `code chunks precached: ${chunks.join(', ')}`);
const code = chunks.map((f) => readFileSync(join(DIST, f), 'utf8')).join('\n');
// Mini game code is in the precached chunks (the build has no lazily loaded game chunks; a future one would show up in `chunks`).
for (const marker of ['nesg.stirfry.v1', 'crossword', 'jigsaw', 'typist', 'piano', 'nesg.books-outbox.v1']) assert.ok(code.includes(marker), `${marker} code is in a precached chunk`);
assert.ok(manifest.some((f) => f.startsWith('data/')), 'game data json precached');
console.log(`precache ok: ${manifest.length} files, chunks ${chunks.join(', ')}`);

// ---------- 2. server: real Worker + SQLite ----------
const bundle = await rolldown({ input: 'worker/index.ts' });
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
const stmt = (sql) => {
  let args = [];
  return {
    bind(...a) { args = a; return this; },
    async first() { return sqlite.prepare(sql).get(...args) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...args) }; },
    async run() { const r = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    _run: () => sqlite.prepare(sql).run(...args),
  };
};
const db = { prepare: stmt, async batch(list) { return list.map((s) => ({ meta: { changes: Number(s._run().changes) } })); } };
const env = { APP_BASE: '/never', ASSETS_KV: { async getWithMetadata() { return { value: null, metadata: null }; }, async get() { return null; } }, DB: db };
const requests = [];
// "Network down" is enforced on the server too: Playwright's setOffline does not reliably cover requests that pass
// through the service worker, so while `down` every connection is dropped (a real outage), and the browser flag is
// set as well so navigator.onLine and the online/offline events fire.
let down = false;
let dropped = 0;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  try {
    if (down) { dropped++; return req.socket.destroy(); }
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/never') { res.writeHead(301, { location: '/never/' }); return res.end(); }
    if (url.pathname.startsWith('/never/api/')) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      requests.push(`${req.method} ${url.pathname.slice('/never'.length)}`);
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
const ORIGIN = `http://127.0.0.1:${server.address().port}`;
const BASE = `${ORIGIN}/never/`;

// ---------- 3. browser ----------
const PLAYER = 'e2e-offline-play';
const nav = { screen: 'player-room', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'hub', schema: 2, practice: false };
const save = JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original' }, locale: 'th', localeSource: 'user' },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 }, caseState: { facts: {} },
  flow: { evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false, difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], nav },
});
const stirfryAlmostDone = (score, seed) => JSON.stringify({ phase: 'play', timeLeft: 3, score, combo: 3, heat: 50, progress: 40, stirBeat: 0, ingredientDue: null, ingredientHits: 2, ingredientMiss: 0, startedAt: Date.now() - 57000, bestScore: 0, bestStars: 0, endReason: null, difficulty: 'normal', seed, cue: 0, bests: {} });

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, locale: 'th-TH' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.addInitScript(([s, id]) => {
  if (sessionStorage.getItem('seeded')) return;
  localStorage.setItem('nesg.player.v1', s);
  localStorage.setItem('nesg.playerId.v1', id);
  sessionStorage.setItem('seeded', '1');
}, [save, JSON.stringify({ playerId: PLAYER, nickname: 'Offline' })]);
const tid = (id) => page.locator(`[data-testid="${id}"]`);
const ledger = () => page.evaluate(() => new Promise((resolve) => {
  const open = indexedDB.open('nesg-stats', 1);
  open.onsuccess = () => { const r = open.result.transaction('ledger').objectStore('ledger').getAll(); r.onsuccess = () => resolve(r.result); };
  open.onerror = () => resolve(null);
}));
const queued = () => page.evaluate(() => JSON.parse(localStorage.getItem('nesg.runQueue.v1') ?? '[]').length);
const waitFor = async (fn, what, ms = 30000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`timeout: ${what}`); await new Promise((r) => setTimeout(r, 250)); } };
const runRows = () => sqlite.prepare('SELECT sessionId, score, verified FROM runs WHERE playerId=?').all(PLAYER);

// ---- online first visit: precache fills, health answers, breaker idle
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid="hud-settings"]', { timeout: 30000 });
await page.evaluate(() => navigator.serviceWorker.ready);
const cached = await waitFor(async () => page.evaluate(async () => { const k = (await caches.keys()).find((n) => n.startsWith('nesg-')); return k ? (await (await caches.open(k)).keys()).length : 0; }), 'precache filled');
assert.equal(cached, manifest.length, 'the cache holds the whole manifest');
assert.equal(await tid('offline-badge').count(), 0, 'no indicator while online');
const health = await page.evaluate(async () => (await fetch('api/health', { cache: 'no-store' })).json());
assert.deepEqual(health, { ok: true });
await page.screenshot({ path: join(SHOTS, '1-online-room.png') });
// cache the stir-fry board while online (the offline board shows this saved copy)
await page.goto(`${BASE}#/leaderboard`);
await page.waitForSelector('[data-testid="leaderboard"]');
await page.locator('.tabs:not(.small):not(.two) button').last().click();
await waitFor(async () => (await tid('board-online').count()) === 1 && !(await page.locator('.list .empty').innerText().catch(() => '')).includes('โหลด'), 'online board loaded');
await page.goto(BASE);
await page.waitForSelector('[data-testid="hud-settings"]');

// ---- circuit breaker: health check failing (network up) -> offline after N consecutive failures, then recovers
let probes = 0;
await page.route('**/api/health', (route) => { probes++; return route.fulfill({ status: 503, contentType: 'text/plain', body: 'down' }); });
await page.evaluate(() => window.dispatchEvent(new Event('online'))); // hint: probe now
await tid('offline-badge').waitFor({ timeout: 15000 });
assert.ok(probes >= 3, `breaker needed ${probes} consecutive failures (expected at least 3)`);
const probesAtOpen = probes;
console.log(`breaker opened after ${probesAtOpen} failed health checks`);
await page.unroute('**/api/health');
await tid('offline-badge').waitFor({ state: 'detached', timeout: 20000 }); // half-open probe passes -> closed
console.log('breaker closed again after the health check passed');

// ---- real offline: indicator at once, then reload from the service worker cache
down = true;
await context.setOffline(true);
await tid('offline-badge').waitFor({ timeout: 10000 });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid="hud-settings"]', { timeout: 30000 });
await tid('offline-badge').waitFor({ timeout: 10000 });
const badge = tid('offline-badge');
assert.ok(((await badge.getAttribute('aria-label')) ?? '').includes('ออฟไลน์'), 'Thai offline label');
assert.equal((await badge.innerText()).trim(), '', 'icon only, no visible text');
await page.screenshot({ path: join(SHOTS, '2-offline-room.png') });

// server-only features: LINE login disabled with a message
await tid('hud-settings').click();
await tid('settings-line-offline').waitFor({ timeout: 5000 });
assert.equal(await tid('settings-line-login').count(), 0, 'no LINE login button offline');
assert.ok((await tid('settings-line-offline').innerText()).includes('ออนไลน์'));
await page.waitForTimeout(700);
await page.screenshot({ path: join(SHOTS, '3-offline-settings.png') });

// ---- play stir-fry offline, twice (two seeded rounds that end by themselves)
const before = requests.length;
async function playRound(score, seed) {
  await page.evaluate(([v]) => localStorage.setItem('nesg.stirfry.v1', v), [stirfryAlmostDone(score, seed)]);
  await page.goto(`${BASE}#/play/stirfry`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.play').waitFor({ timeout: 20000 });
  await tid('minigame-win-dialog').waitFor({ timeout: 20000 });
  const got = Number((await tid('minigame-win-score').innerText()).trim());
  assert.ok(got >= score && got < score + 200, `score ${got} (seeded ${score}, a few cues land while it finishes)`);
  return got;
}
const low = await playRound(1200, 4242);
await page.screenshot({ path: join(SHOTS, '4-offline-stirfry-win.png') });
const high = await playRound(1500, 4243);
assert.equal(requests.length, before, `no API request reached the server while offline: ${requests.slice(before).join(', ')}`);
let entries = await ledger();
const mine = entries.filter((e) => e.kind === 'run');
assert.equal(mine.length, 2, 'both runs are in the local ledger (IndexedDB)');
assert.ok(mine.every((e) => e.synced === false && e.score > 0), 'both waiting for the server');
assert.equal(await queued(), 2, 'both runs in the delivery queue');

// stats merged locally: streak chip and scoreboard
await page.goto(BASE);
await page.reload({ waitUntil: 'domcontentloaded' });
await tid('streak-btn').waitFor({ timeout: 20000 });
const chipOffline = await tid('streak-btn').getAttribute('aria-label');
assert.match(chipOffline, /1/, `streak chip counts the offline win: ${chipOffline}`);
await page.goto(`${BASE}#/leaderboard`);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.locator('.tabs:not(.small):not(.two) button').last().click();
// The run was played under the ruleset recorded in the ledger; open that board.
const rs = (await ledger()).find((e) => e.kind === 'run').ruleset;
await page.locator(`[data-testid="board-ruleset-pick"] button:text-is("${rs}")`).click();
await tid('board-pending').waitFor({ timeout: 10000 }).catch(async (e) => {
  console.log('DEBUG cache', await page.evaluate(() => localStorage.getItem('nesg.boardCache.v1')), 'body', (await page.locator('.lb').innerText()).slice(0, 400), 'ledger', JSON.stringify(await ledger()).slice(0, 600));
  await page.screenshot({ path: join(SHOTS, 'debug-board.png') });
  throw e;
});
const rowText = await page.locator('[data-testid="board-online"] li.me').innerText();
assert.ok(rowText.includes(String(high)) && !rowText.includes(String(low)), `board shows the best pending run: ${rowText}`);
await tid('board-offline-note').waitFor();
await tid('board-online').scrollIntoViewIfNeeded();
await page.screenshot({ path: join(SHOTS, '5-offline-board.png') });
assert.equal(runRows().length, 0, 'server has nothing yet');

// ---- reconnect: breaker closes, queue delivered once
await page.goto(BASE);
await page.reload({ waitUntil: 'domcontentloaded' });
await tid('offline-badge').waitFor();
assert.ok(dropped > 0, 'the server really was unreachable (connections dropped)');
down = false;
await context.setOffline(false);
await tid('offline-badge').waitFor({ state: 'detached', timeout: 20000 });
await waitFor(() => runRows().length === 2, 'server received both runs');
await waitFor(async () => (await ledger()).filter((e) => e.kind === 'run').every((e) => e.synced), 'ledger marked delivered');
assert.equal(await queued(), 0, 'queue drained');
assert.deepEqual(runRows().map((r) => [r.score, r.verified]).sort(), [[low, 1], [high, 1]].sort());
const runPosts = () => requests.filter((r) => r === 'POST /api/runs').length;
assert.equal(runPosts(), 2, 'each run was sent exactly once');
// nudging sync again must not resend or double count
await page.evaluate(() => { window.dispatchEvent(new Event('online')); document.dispatchEvent(new Event('visibilitychange')); });
await page.waitForTimeout(2500);
assert.equal(runPosts(), 2, 'no duplicate delivery after another sync nudge');
assert.equal(runRows().length, 2);
const streak = sqlite.prepare('SELECT record_json FROM player_streak WHERE playerId=?').get(PLAYER);
const rec = JSON.parse(streak.record_json);
assert.equal(rec.count, 1, 'streak counts one day');
assert.equal(rec.totalWins, 2, 'both wins counted on the server, once each');
// the merged chip did not double count after delivery
await page.goto(BASE);
await page.reload({ waitUntil: 'domcontentloaded' });
await tid('streak-btn').waitFor();
assert.equal(await tid('streak-btn').getAttribute('aria-label'), chipOffline, 'chip unchanged after the server confirmed (no double count)');
await page.screenshot({ path: join(SHOTS, '6-back-online.png') });
assert.deepEqual(errors, [], 'no page errors');
console.log('offlinePlay e2e ok: offline play, breaker, indicator, queue sync exactly once');
await browser.close();
server.close();
