// Admin "merge players" in the browser at 412x915 and 1280x800: the God players page card (LINE duplicates + merge by id), the
// preview/confirm sheet, the confirmed POST and the blocked cases. The API is mocked; nothing reaches a server. Not in `npm test`:
//   BASE=http://127.0.0.1:4173/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-player-merge node tests/playerMerge.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
const PRIM = '1eebd11c-0000-4000-8000-00000000fake', SRC = '97b775f4-0000-4000-8000-00000000fake';
const side = (id, nick, o) => ({ playerId: id, nickname: nick, role: 'player', createdAt: 1_731_000_000_000, lastSeen: 1_733_000_000_000, mergedInto: null, activeNow: false, linked: false, hasProgress: false, runs: 0, bestScore: 0, events: 0, streak: 0, bestStreak: 0, items: 0, wallet: {}, achievements: 0, winReports: 0, shares: 0, devices: 1, tombstones: 0, ...o });
const previewBody = (blockers = [], warnings = ['source-active']) => ({
  ok: true,
  primary: side(PRIM, 'Nguan', {}),
  source: side(SRC, 'หงวน', { createdAt: 1_730_000_000_000, hasProgress: true, linked: true, runs: 53, bestScore: 2870, streak: 8, bestStreak: 8, wallet: { 'streak-coin': 10 }, achievements: 1, winReports: 19, shares: 8, devices: 3, tombstones: 2, activeNow: true }),
  result: { docBase: 'source', runs: 53, bestScore: 2870, streak: 8, bestStreak: 8, items: 12, wallet: { 'streak-coin': 10 }, achievements: 1, winReports: 19, shares: 8, role: 'player', createdAt: 1_730_000_000_000, nickname: 'Nguan', lineLink: 'from-source', tombstonesRetargeted: 2 },
  blockers, warnings, canMerge: blockers.length === 0,
});
const groups = [{ kind: 'pending', line: 'Ucab…c3d', suggestedPrimary: SRC, lastAt: 1_733_000_000_000, candidates: [
  { playerId: SRC, nickname: 'หงวน', role: 'player', createdAt: 1, lastSeen: 1, runs: 53, linked: true },
  { playerId: PRIM, nickname: 'Nguan', role: 'player', createdAt: 2, lastSeen: 2, runs: 0, linked: false }] }];

async function run(label, viewport, mobile) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: mobile, isMobile: mobile, locale: 'th-TH' });
  const page = await ctx.newPage();
  const posts = [];
  let canMerge = true, blocked = false, dupes = groups;
  const shot = async (name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, name), type: 'png' }); } };
  await page.route('**/api/god/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^.*\/api\/god\//, '');
    const actions = ['god_pet:use', 'admin:access', 'inspect:use', 'dashboard:read', 'users:read', 'users:rename', 'users:delete', ...(canMerge ? ['users:set_role', 'users:merge'] : [])];
    if (path === 'me') return json(route, { ok: true, role: canMerge ? 'super_god' : 'god', via: 'password', actions });
    if (path === 'players') return json(route, { ok: true, players: [
      { playerId: 'e2e-new-aaaa0001', nickname: 'มะลิ', created_at: 1, last_seen: 2, registered: 1, role: 'player', runs: 3, best: 2100, events: null, line_linked: 1 },
      { playerId: 'e2e-old-cccc0003', nickname: 'ลุงเมฆ', created_at: 1, last_seen: 1, registered: 1, role: 'player', runs: 30, best: 9000, events: null, line_linked: 0 },
    ], total: 2, page: 1, pageSize: 20, filter: 'all', sort: 'last_seen' });
    if (path === 'player-merge/duplicates') return json(route, { ok: true, groups: dupes });
    if (path === 'player-merge/preview') {
      const p = url.searchParams.get('primary'), s = url.searchParams.get('source');
      if (!p || !s) return json(route, { ok: false, error: 'bad-id' }, 400);
      if (p.startsWith('zzzz') || s.startsWith('zzzz')) return json(route, { ok: false, error: 'player-not-found' }, 404);
      const b = previewBody(blocked ? ['both-linked'] : []);
      return json(route, p === PRIM.slice(0, 8) || p === PRIM ? b : { ...b, primary: b.source, source: b.primary });
    }
    if (path === 'player-merge' && route.request().method() === 'POST') { posts.push(JSON.parse(route.request().postData() ?? '{}')); dupes = []; return json(route, { ok: true, mergeId: 'm-1', noop: false, primaryId: PRIM, sourceId: SRC }); }
    return json(route, { ok: false, error: 'no-such-endpoint' }, 404);
  });
  await page.goto(new URL('god.html#/players', BASE).href, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="merge-open"]').waitFor({ timeout: 20000 });
  const listSel = label === 'mobile' ? '[data-testid="player-card"]' : 'table.wide tbody tr';
  await page.locator(listSel).first().waitFor({ timeout: 20000 });
  assert.equal(await page.locator('[data-testid="merge-card"]').count(), 0, `${label}: merge panel is not open`);
  const listView = await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.top < window.innerHeight && r.bottom > 0 && r.height > 0;
  }, listSel);
  assert.ok(listView, `${label}: player list is on the first screen`);
  if (label === 'mobile') {
    assert.match(await page.locator('[data-testid="player-line"]').first().innerText(), /ผูก LINE/, 'LINE status on a card');
    assert.ok(await page.locator('[data-testid="player-id-copy"]').count() >= 1, 'copy id on a card');
  } else {
    assert.match(await page.locator('[data-testid="player-line"]').first().innerText(), /ผูก LINE/, 'LINE status in the table');
    assert.ok(await page.locator('[data-testid="player-id-copy"]').count() >= 1, 'copy id in the table');
  }
  await page.click('[data-testid="merge-open"]');
  await page.locator('[data-testid="merge-card"]').waitFor({ timeout: 20000 });
  assert.equal(await page.locator('[data-testid="merge-dupes"] li').count(), 1, `${label}: one duplicate group`);
  assert.match(await page.locator('[data-testid="merge-dupes"]').innerText(), /Ucab…c3d/, 'masked LINE id');
  await shot(`${label}-1-card.png`);
  // manual form: 8-character ids, preview opens the sheet
  await page.fill('[data-testid="merge-primary"]', PRIM.slice(0, 8));
  await page.fill('[data-testid="merge-source"]', SRC.slice(0, 8));
  await page.click('[data-testid="merge-preview-btn"]');
  await page.locator('[data-testid="merge-sheet"]').waitFor();
  assert.equal(await page.locator('[data-testid="merge-sides"] .pm-side').count(), 2);
  assert.match(await page.locator('[data-testid="merge-result"]').innerText(), /53/);
  assert.equal(await page.locator('[data-testid="merge-confirm"]').isDisabled(), true, 'confirm needs the acknowledgement');
  await shot(`${label}-2-sheet.png`);
  // no horizontal overflow on the sheet
  const over = await page.evaluate(() => { const s = document.querySelector('[data-testid="merge-sheet"]'); return s.scrollWidth - s.clientWidth; });
  assert.ok(over <= 1, `${label}: sheet overflows by ${over}px`);
  await page.check('[data-testid="merge-ack"]');
  await page.evaluate(() => { const s = document.querySelector('[data-testid="merge-sheet"]'); s.scrollTop = s.scrollHeight; });
  await shot(`${label}-2b-sheet-actions.png`);
  await page.uncheck('[data-testid="merge-ack"]');
  await page.click('[data-testid="merge-swap"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="merge-sides"] .pm-side b')?.textContent?.trim() === 'หงวน');
  await page.click('[data-testid="merge-swap"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="merge-sides"] .pm-side b')?.textContent?.trim() === 'Nguan');
  await page.check('[data-testid="merge-ack"]');
  await page.fill('[data-testid="merge-reason"]', 'same person, two accounts');
  await page.click('[data-testid="merge-confirm"]');
  await page.locator('[data-testid="merge-sheet"]').waitFor({ state: 'detached' });
  assert.deepEqual(posts, [{ primary: PRIM, source: SRC, confirm: true, nickname: 'primary', reason: 'same person, two accounts' }], `${label}: POST body`);
  await page.locator('[data-testid="merge-dupes-empty"]').waitFor();
  await shot(`${label}-3-done.png`);
  // unknown id: inline error, no sheet
  await page.fill('[data-testid="merge-primary"]', 'zzzzzzzz');
  await page.fill('[data-testid="merge-source"]', SRC.slice(0, 8));
  await page.click('[data-testid="merge-preview-btn"]');
  await page.locator('[data-testid="merge-error"]').waitFor();
  assert.equal(await page.locator('[data-testid="merge-sheet"]').count(), 0);
  // blocked: both linked -> confirm stays disabled
  blocked = true;
  await page.fill('[data-testid="merge-primary"]', PRIM.slice(0, 8));
  await page.click('[data-testid="merge-preview-btn"]');
  await page.locator('[data-testid="merge-blocker"]').waitFor();
  await page.check('[data-testid="merge-ack"]');
  assert.equal(await page.locator('[data-testid="merge-confirm"]').isDisabled(), true, 'blocker keeps confirm disabled');
  await shot(`${label}-4-blocked.png`);
  await ctx.close();
  // a plain god (no users:merge) never sees the card
  const ctx2 = await browser.newContext({ viewport, locale: 'th-TH' });
  const p2 = await ctx2.newPage();
  canMerge = false;
  await p2.route('**/api/god/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^.*\/api\/god\//, '');
    if (path === 'me') return json(route, { ok: true, role: 'god', via: 'password', actions: ['admin:access', 'users:read'] });
    if (path === 'players') return json(route, { ok: true, players: [], total: 0, page: 1, pageSize: 20 });
    return json(route, { ok: false, error: 'forbidden' }, 403);
  });
  await p2.goto(new URL('god.html#/players', BASE).href, { waitUntil: 'domcontentloaded' });
  await p2.waitForSelector('input[type="search"]', { timeout: 20000 });
  assert.equal(await p2.locator('[data-testid="merge-card"]').count(), 0, `${label}: no card without users:merge`);
  assert.equal(await p2.locator('[data-testid="merge-open"]').count(), 0, `${label}: no merge button without users:merge`);
  await ctx2.close();
  console.log('ok -', label);
}
await run('mobile', { width: 412, height: 915 }, true);
await run('desktop', { width: 1280, height: 800 }, false);
await browser.close();
console.log('playerMerge.e2e.mjs passed');
