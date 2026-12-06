// God "Achievements & rewards" page (gamification 1.3.0) on a phone and on desktop: tiers per metric with condition, reward,
// grants and an active switch; edit sheet (client validation, close button rightmost); new tier; API errors; metric values
// per player; read-only role; migration-missing banner; no horizontal overflow. /api is mocked in the page (no Worker, no D1).
// Not in `npm test` (needs a browser). Example:
//   BASE=http://127.0.0.1:4195/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-achievement-admin node tests/achievementAdmin.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const READ = ['admin:access', 'dashboard:read', 'users:read', 'wishes:read', 'games:read', 'modules:read', 'achievements:read'];
const WRITE = [...READ, 'achievements:write'];
const VIEWPORTS = [
  { name: '412x915', width: 412, height: 915, mobile: true },
  { name: 'desktop-1280x800', width: 1280, height: 800, mobile: false },
];
const METRICS = [{ key: 'streak_in_a_row', label: 'Streak in a row', description: 'x', unit: 'days' }];
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

function store({ actions, ready = true }) {
  const rows = [7, 14, 30, 60, 90].map((d, i) => ({
    id: i + 1, key: `streak-${d}-row`, metricKey: 'streak_in_a_row', operator: '>=', threshold: d, tier: i + 1, scope: 'player', scopeKey: null, period: 'none',
    repeatable: true, uniqueWinner: false, reward: d === 7 ? { type: 'streak_coin', amount: 1 } : null, active: true, sort: (i + 1) * 10, updatedBy: null, updatedAt: null,
  }));
  const log = [];
  const handler = async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    const path = url.pathname.replace(/^.*\/api\/god\//, '');
    const body = r.postData() ? JSON.parse(r.postData()) : {};
    if (path === 'me') return json(route, { ok: true, role: 'super_god', via: 'password', actions });
    if (path === 'dashboard') return json(route, { ok: true, counts: { players: 1, runs: 0, active24: 0, active7: 0, new7: 0 }, recentRuns: [], recentWins: [], recentPlayers: [], unreadWishes: 0, byGame: [] });
    if (path.startsWith('wishes')) return json(route, { ok: true, wishes: [], total: 0 });
    if (path === 'achievements' && r.method() === 'GET') return json(route, { ok: true, ready, rows, metrics: METRICS, operators: ['>='], rewardTypes: [{ type: 'streak_coin', currency: 'streak-coin' }] });
    if (path === 'achievements/stats') return json(route, { ok: true, stats: rows.map((x) => ({ key: x.key, grants: x.key === 'streak-7-row' ? 42 : 0, players: x.key === 'streak-7-row' ? 17 : 0, reversed: 0, lastAt: null, defined: true })) });
    if (path.startsWith('achievements/metrics/values')) {
      const p = url.searchParams.get('player');
      const all = [{ playerId: 'p-aaaaaaaa-0001', nickname: 'มะลิ', value: 41, runKey: '2026-10-30', updatedAt: Date.parse('2026-12-05T21:00:00+07:00') }, { playerId: 'p-bbbbbbbb-0002', nickname: 'Beam', value: 9, runKey: '2026-11-27', updatedAt: Date.parse('2026-12-05T20:10:00+07:00') }];
      return json(route, { ok: true, ready: true, metric: 'streak_in_a_row', rows: p ? all.filter((x) => x.playerId.startsWith(p)) : all });
    }
    if (path === 'achievements' && r.method() === 'POST') {
      log.push({ method: 'POST', body });
      if (rows.some((x) => x.key === body.key)) return json(route, { ok: false, error: 'key-exists' }, 409);
      const row = { id: rows.length + 1, ...body, scopeKey: body.scopeKey ?? null, updatedBy: 'super_god:e2e', updatedAt: Date.now() };
      rows.push(row);
      return json(route, { ok: true, row }, 201);
    }
    const m = /^achievements\/([a-z0-9-]+)$/.exec(path);
    if (m && r.method() === 'PUT') {
      log.push({ method: 'PUT', key: m[1], body });
      const row = rows.find((x) => x.key === m[1]);
      if (!row) return json(route, { ok: false, error: 'not-found' }, 404);
      Object.assign(row, { ...body, reward: body.reward === undefined ? row.reward : body.reward && body.reward.type ? body.reward : null });
      return json(route, { ok: true, row });
    }
    return json(route, { ok: true });
  };
  return { handler, rows, log };
}

async function noHorizontalOverflow(page, label) {
  const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
  assert.ok(o.sw <= o.w + 1, `${label}: horizontal overflow ${o.sw} > ${o.w}`);
}
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(150); await page.screenshot({ path: join(SHOTS, `${name}.png`) }); } };

async function openPage(vp, st) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, hasTouch: vp.mobile, locale: 'th-TH' });
  const page = await ctx.newPage();
  await page.route('**/api/god/**', st.handler);
  await page.route('**/api/**', (route) => (route.request().url().includes('/api/god/') ? route.fallback() : route.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' })));
  await page.goto(new URL('god.html#/dashboard', BASE).href, { waitUntil: 'domcontentloaded' });
  if (vp.mobile) {
    await page.locator('[data-testid="god-tabs"]').waitFor({ timeout: 20000 });
    assert.equal(await page.locator('[data-testid="god-tab-achievements"]').count(), 0, `${vp.name}: not a bottom tab`);
    await page.locator('[data-testid="god-tab-more"]').click();
    await page.locator('[data-testid="god-drawer"] [data-testid="god-nav-achievements"]').click();
  } else {
    await page.locator('[data-testid="god-nav-achievements"]').first().click({ timeout: 20000 });
  }
  await page.locator('[data-testid="achad-row"]').first().waitFor({ timeout: 10000 });
  return { ctx, page };
}
const row = (page, key) => page.locator(`[data-testid="achad-row"][data-key="${key}"]`);

for (const vp of VIEWPORTS) {
  // ---- writer
  const st = store({ actions: WRITE });
  const { ctx, page } = await openPage(vp, st);
  assert.equal(await page.locator('[data-testid="achad-row"]').count(), 5, `${vp.name}: five tiers`);
  assert.equal(await page.locator('[data-testid="achad-metric"]').count(), 1, `${vp.name}: one metric group`);
  assert.match(await row(page, 'streak-7-row').innerText(), /1 × เหรียญสตรีค/);
  assert.match(await row(page, 'streak-7-row').innerText(), /≥ 7 วัน/);
  assert.match(await row(page, 'streak-7-row').locator('[data-testid="achad-grants"]').innerText(), /42 ครั้ง · 17 คน/);
  assert.match(await row(page, 'streak-14-row').locator('[data-testid="achad-reward"]').innerText(), /ยังไม่มีรางวัล/, `${vp.name}: 14 has no reward (not seeded)`);
  await noHorizontalOverflow(page, `${vp.name} list`);
  await shot(page, `${vp.name}-achievements-list`);

  // active switch
  const sw = row(page, 'streak-60-row').locator('[data-testid="achad-active"]');
  assert.equal(await sw.getAttribute('aria-checked'), 'true');
  await sw.click();
  await page.waitForFunction(() => document.querySelector('[data-testid="achad-row"][data-key="streak-60-row"]')?.getAttribute('data-active') === 'false');
  assert.equal(st.log.at(-1).method, 'PUT');
  assert.equal(st.log.at(-1).body.active, false);
  await sw.click();
  await page.waitForFunction(() => document.querySelector('[data-testid="achad-row"][data-key="streak-60-row"]')?.getAttribute('data-active') === 'true');

  // edit sheet: layout, close button rightmost, client validation first, then a valid save
  await row(page, 'streak-14-row').locator('[data-testid="achad-edit"]').click();
  const sheet = page.locator('.achad-sheet');
  await sheet.waitFor();
  const box = await sheet.boundingBox();
  assert.ok(box.x >= -0.5 && box.x + box.width <= vp.width + 0.5, `${vp.name}: sheet inside the viewport`);
  const head = await page.locator('.achad-shead').evaluate((el) => [...el.children].map((c) => { const b = c.getBoundingClientRect(); return { tag: c.tagName, right: b.right }; }));
  assert.equal(head.at(-1).tag, 'BUTTON', `${vp.name}: close button is the last child`);
  assert.ok(head.at(-1).right >= Math.max(...head.map((h) => h.right)) - 0.5, `${vp.name}: close button is rightmost`);
  assert.equal(await page.locator('[data-testid="achad-f-key"]').getAttribute('readonly'), '', 'key is read-only when editing');
  assert.equal(await page.locator('[data-testid="achad-f-metric"]').isDisabled(), true, 'metric cannot change when editing');
  await page.locator('[data-testid="achad-f-reward-type"]').selectOption('streak_coin');
  await page.locator('[data-testid="achad-save"]').click();
  await page.locator('[data-testid="achad-f-reward-err"]').waitFor();
  assert.match(await page.locator('[data-testid="achad-f-reward-err"]').innerText(), /ต้องใส่ทั้งชนิดและจำนวน/);
  assert.equal(st.log.filter((l) => l.method === 'PUT' && l.key === 'streak-14-row').length, 0, `${vp.name}: a bad form is not sent`);
  await shot(page, `${vp.name}-achievements-edit-error`);
  await page.locator('[data-testid="achad-f-reward-amount"]').fill('2');
  await page.locator('[data-testid="achad-f-reason"]').fill('เจ้าของกำหนดรางวัลวันที่ 14');
  await page.locator('[data-testid="achad-save"]').scrollIntoViewIfNeeded();
  await page.locator('[data-testid="achad-save"]').click();
  await sheet.waitFor({ state: 'detached' });
  assert.match(await row(page, 'streak-14-row').locator('[data-testid="achad-reward"]').innerText(), /2 × เหรียญสตรีค/);
  const put = st.log.find((l) => l.method === 'PUT' && l.key === 'streak-14-row');
  assert.deepEqual(put.body.reward, { type: 'streak_coin', amount: 2 });
  assert.ok(!('key' in put.body) && !('metricKey' in put.body), 'key and metricKey are not sent on update');
  assert.equal(put.body.reason, 'เจ้าของกำหนดรางวัลวันที่ 14');

  // new tier: prefilled with the next tier and order; unique winner needs the global scope; API conflict shows as a form error
  await page.locator('[data-testid="achad-new"]').click();
  await sheet.waitFor();
  assert.equal(await page.locator('[data-testid="achad-f-tier"]').inputValue(), '6');
  await page.locator('[data-testid="achad-f-key"]').fill('streak-7-row');
  await page.locator('[data-testid="achad-f-threshold"]').fill('120');
  await page.locator('[data-testid="achad-save"]').click();
  await page.locator('[data-testid="achad-form-err"]').waitFor();
  assert.match(await page.locator('[data-testid="achad-form-err"]').innerText(), /รหัสนี้มีอยู่แล้ว/);
  await page.locator('summary', { hasText: 'ตั้งค่าขั้นสูง' }).click();
  assert.equal(await page.locator('[data-testid="achad-f-unique"]').isDisabled(), true, 'unique winner is disabled for the player scope');
  await page.locator('[data-testid="achad-f-key"]').fill('streak-120-row');
  await page.locator('[data-testid="achad-f-threshold"]').fill('0');
  await page.locator('[data-testid="achad-save"]').click();
  await page.locator('.achad-sheet small.achad-err').first().waitFor();
  assert.match(await page.locator('.achad-sheet').innerText(), /ค่าเป้าหมายต้องเป็นจำนวนเต็ม 1 ขึ้นไป/);
  await page.locator('[data-testid="achad-f-threshold"]').fill('120');
  await page.locator('[data-testid="achad-f-reward-type"]').selectOption('streak_coin');
  await page.locator('[data-testid="achad-f-reward-amount"]').fill('3');
  await shot(page, `${vp.name}-achievements-new`);
  await page.locator('[data-testid="achad-save"]').click();
  await sheet.waitFor({ state: 'detached' });
  assert.equal(await page.locator('[data-testid="achad-row"]').count(), 6);
  assert.match(await row(page, 'streak-120-row').innerText(), /3 × เหรียญสตรีค/);
  const post = st.log.find((l) => l.method === 'POST' && l.body.key === 'streak-120-row');
  assert.equal(post.body.metricKey, 'streak_in_a_row');
  assert.equal(post.body.tier, 6);

  // close button and the scrim cancel without saving
  await row(page, 'streak-30-row').locator('[data-testid="achad-edit"]').click();
  await sheet.waitFor();
  const writes = st.log.length;
  await page.locator('[data-testid="achad-close"]').click();
  await sheet.waitFor({ state: 'detached' });
  assert.equal(st.log.length, writes);
  await noHorizontalOverflow(page, `${vp.name} after edits`);

  // metric values per player
  await page.locator('[data-testid="achad-tab-values"]').click();
  await page.locator('[data-testid="achad-value-row"]').first().waitFor();
  assert.equal(await page.locator('[data-testid="achad-value-row"]').count(), 2);
  assert.match(await page.locator('[data-testid="achad-value-row"]').first().innerText(), /มะลิ/);
  assert.match(await page.locator('[data-testid="achad-value-row"]').first().innerText(), /41/);
  assert.match(await page.locator('[data-testid="achad-value-row"]').first().innerText(), /5 ธ\.ค\.|5 Dec|05\/12|5\/12/, `${vp.name}: time shown in Asia/Bangkok`);
  await page.locator('[data-testid="achad-values-player"]').fill('p-bbbb');
  await page.locator('.achad-values-bar button[type="submit"]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="achad-value-row"]').length === 1);
  await noHorizontalOverflow(page, `${vp.name} values`);
  await shot(page, `${vp.name}-achievements-values`);
  await ctx.close();

  // ---- read-only role: no edit / new buttons, switches disabled
  const ro = store({ actions: READ });
  const r2 = await openPage(vp, ro);
  assert.equal(await r2.page.locator('[data-testid="achad-edit"]').count(), 0);
  assert.equal(await r2.page.locator('[data-testid="achad-new"]').count(), 0);
  assert.equal(await r2.page.locator('[data-testid="achad-active"]').first().isDisabled(), true);
  await shot(r2.page, `${vp.name}-achievements-readonly`);
  await r2.ctx.close();

  // ---- migration 021 missing: banner, buttons disabled
  const nm = store({ actions: WRITE, ready: false });
  const r3 = await openPage(vp, nm);
  await r3.page.locator('[data-testid="achad-not-ready"]').waitFor();
  assert.equal(await r3.page.locator('[data-testid="achad-new"]').first().isDisabled(), true);
  assert.equal(await r3.page.locator('[data-testid="achad-edit"]').first().isDisabled(), true);
  await shot(r3.page, `${vp.name}-achievements-not-ready`);
  await r3.ctx.close();
}
await browser.close();
console.log('achievement admin e2e: ok');
