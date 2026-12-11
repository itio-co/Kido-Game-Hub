// God admin players list: new-player (7 day) filter and server-side sort.
// The API is mocked; nothing reaches a server. Not in `npm test` (needs a browser):
//   BASE=http://127.0.0.1:4193/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-admin-player-filter node tests/adminPlayerFilter.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const NOW = Date.now();

const ACTIONS = [
  'god_pet:use', 'admin:access', 'inspect:use', 'dashboard:read', 'users:read', 'users:rename',
  'users:delete', 'users:set_role', 'users:merge', 'audit:read', 'accounts:manage', 'rbac:manage', 'wishes:create',
  'wishes:read', 'wishes:moderate', 'wishes:mark_read', 'wishes:set_progress', 'wishes:set_released',
  'games:read', 'events:read', 'modules:read', 'runs:delete', 'snapshots:read', 'snapshots:write', 'shares:read',
];

const PLAYERS = [
  { playerId: 'e2e-new-aaaa0001', nickname: 'มะลิ', created_at: NOW - 2 * 86400e3, last_seen: NOW - 3600e3, registered: 1, role: 'player', runs: 3, best: 2100, events: null },
  { playerId: 'e2e-new-bbbb0002', nickname: 'ข้าวเหนียว', created_at: NOW - 1 * 86400e3, last_seen: NOW - 10 * 60e3, registered: 1, role: 'god', runs: 12, best: 4800, events: null },
  { playerId: 'e2e-old-cccc0003', nickname: 'ลุงเมฆ', created_at: NOW - 40 * 86400e3, last_seen: NOW - 20 * 86400e3, registered: 1, role: 'player', runs: 30, best: 9000, events: null },
  { playerId: 'e2e-new-dddd0004', nickname: 'แขกไม่ลงชื่อ', created_at: NOW - 5 * 86400e3, last_seen: NOW - 2 * 86400e3, registered: 0, role: 'player', runs: 1, best: 100, events: null },
];

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

function applyQuery(url) {
  const filter = url.searchParams.get('filter') ?? 'all';
  const sort = url.searchParams.get('sort') ?? 'last_seen';
  const cutoff = NOW - 7 * 86400e3;
  let list = PLAYERS.slice();
  if (filter === 'new') list = list.filter((p) => p.created_at >= cutoff);
  if (filter === 'god') list = list.filter((p) => p.role === 'god' || p.role === 'super_god');
  const key = sort === 'created' ? 'created_at' : sort === 'runs' ? 'runs' : sort === 'best' ? 'best' : 'last_seen';
  list.sort((a, b) => (b[key] ?? 0) - (a[key] ?? 0) || a.playerId.localeCompare(b.playerId));
  return { filter, sort, players: list, total: list.length, page: 1, pageSize: 20, ok: true };
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

async function open(width, height) {
  const queries = [];
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    hasTouch: width < 900,
    locale: 'th-TH',
    serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  await page.route('**/api/god/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^.*\/api\/god\//, '');
    if (path === 'me') return json(route, { ok: true, role: 'super_god', via: 'password', actions: ACTIONS });
    if (path.startsWith('wishes')) return json(route, { ok: true, wishes: [], unread: 0, total: 0 });
    if (path === 'players') {
      const body = applyQuery(url);
      queries.push({ filter: body.filter, sort: body.sort, q: url.searchParams.get('q') ?? '' });
      return json(route, body);
    }
    if (path === 'player-merge/duplicates') return json(route, { ok: true, groups: [] });
    return json(route, { ok: false, error: 'no-such-endpoint' }, 404);
  });
  await page.goto(new URL('god.html#/players', BASE).href, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="player-filters"]').waitFor({ timeout: 20000 });
  return { ctx, page, queries };
}

async function shot(page, name) {
  if (!SHOTS) return;
  await page.screenshot({ path: join(SHOTS, name), type: 'png', fullPage: false });
}

async function overflow(page) {
  return page.evaluate(() => {
    const chips = document.querySelector('[data-testid="player-filters"]');
    return {
      doc: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      inner: window.innerWidth,
      chipsScroll: chips?.scrollWidth ?? 0,
      chipsClient: chips?.clientWidth ?? 0,
    };
  });
}

{
  const { ctx, page, queries } = await open(412, 915);
  await page.locator('[data-testid="player-card"]').first().waitFor();
  assert.equal(await page.locator('[data-testid="merge-open"]').count(), 1, 'merge is a button');
  assert.equal(await page.locator('[data-testid="merge-card"]').count(), 0, 'merge panel stays closed');
  const listOnScreen = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="player-card"]');
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.top < window.innerHeight && r.bottom > 0;
  });
  assert.ok(listOnScreen, 'player list is on the first screen even when merge is allowed');
  assert.equal(await page.locator('[data-testid="player-card"]').count(), 4, 'all players on the default list');
  assert.equal(await page.locator('[data-testid="player-joined"]').count(), 4, 'join date on each card');
  assert.match(await page.locator('[data-testid="player-joined"]').first().innerText(), /สมัครเมื่อ/, 'join label');
  assert.equal(await page.locator('[data-testid="player-filter-new"]').innerText(), 'ผู้เล่นใหม่ (7 วัน)', 'new chip label');
  assert.equal(await page.locator('[data-testid="player-sort"]').inputValue(), 'last_seen', 'default sort');

  const beforeClick = await overflow(page);
  assert.ok(beforeClick.doc <= beforeClick.inner, `page overflow before: ${JSON.stringify(beforeClick)}`);
  assert.ok(beforeClick.chipsScroll > beforeClick.chipsClient, `chips should scroll: ${JSON.stringify(beforeClick)}`);

  await page.locator('[data-testid="player-filters"]').evaluate((el) => { el.scrollLeft = el.scrollWidth; });
  await page.locator('[data-testid="player-filter-new"]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="player-card"]').length === 3);
  assert.equal(queries.at(-1).filter, 'new', 'new chip asks filter=new');
  assert.equal(await page.locator('[data-testid="player-card"]').count(), 3, 'old player dropped by the 7-day filter');
  const names = await page.locator('[data-testid="player-card"] .t b').allInnerTexts();
  assert.equal(names.some((n) => n.includes('ลุงเมฆ')), false, 'ลุงเมฆ is older than 7 days');

  await page.locator('[data-testid="player-sort"]').selectOption('runs');
  await page.waitForFunction(() => document.querySelector('[data-testid="player-sort"]')?.value === 'runs' && document.querySelectorAll('[data-testid="player-card"]').length === 3);
  assert.equal(queries.at(-1).filter, 'new', 'sort keeps the new filter');
  assert.equal(queries.at(-1).sort, 'runs', 'sort=runs is sent');
  const afterSort = await page.locator('[data-testid="player-card"] .t b').allInnerTexts();
  assert.ok(afterSort[0].includes('ข้าวเหนียว'), `runs desc leads with 12-run player, got ${afterSort[0]}`);

  const after = await overflow(page);
  assert.ok(after.doc <= after.inner, `page overflow after: ${JSON.stringify(after)}`);
  await shot(page, 'after-mobile-412x915.png');
  await ctx.close();
}

{
  const { ctx, page, queries } = await open(1280, 800);
  await page.locator('table.wide').waitFor();
  await page.locator('[data-testid="god-sidebar"]').waitFor();
  await page.locator('[data-testid="player-filter-new"]').click();
  await page.waitForFunction(() => document.querySelectorAll('table.wide tbody tr').length === 3);
  await page.locator('[data-testid="player-sort"]').selectOption('created');
  await page.waitForFunction(() => document.querySelector('[data-testid="player-sort"]')?.value === 'created' && document.querySelectorAll('table.wide tbody tr').length === 3);
  assert.deepEqual(queries.at(-1), { filter: 'new', sort: 'created', q: '' }, 'desktop sends filter+sort');
  const rows = await page.locator('table.wide tbody tr').count();
  assert.equal(rows, 3, 'desktop table also drops the old player');
  await shot(page, 'after-desktop-1280x800.png');
  await ctx.close();
}

await browser.close();
console.log('adminPlayerFilter: all e2e passed');
