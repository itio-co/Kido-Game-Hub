// God admin GDP page (gdp module) on a phone and on desktop: list + status filter, detail with markdown,
// status change, comments, create; GDP sits in the drawer (not a 5th bottom tab); no horizontal overflow;
// the comment box is not hidden under the bottom tabs. API is mocked in the page (no Worker, no D1).
// Not in `npm test` (needs a browser). Example:
//   BASE=http://127.0.0.1:4191/ CHROME=/usr/bin/google-chrome-stable SHOTS=/tmp/gdp-shots node tests/godGdp.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { seedOf } from '../scripts/gdp-seeds.mjs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SEEDS = readdirSync(join(ROOT, 'docs/gdp')).filter((f) => /^GDP-\d{4}-.+\.md$/.test(f)).sort()
  .map((f) => seedOf(f, readFileSync(join(ROOT, 'docs/gdp', f), 'utf8')));
const ACTIONS = ['admin:access', 'dashboard:read', 'users:read', 'wishes:read', 'games:read', 'modules:read', 'gdp:read', 'gdp:write', 'gdp:comment'];
const VIEWPORTS = [
  { name: '412x915', width: 412, height: 915, mobile: true },
  { name: '360x740', width: 360, height: 740, mobile: true },
  { name: 'desktop-1280x800', width: 1280, height: 800, mobile: false },
];
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

function mockStore() {
  const now = Date.parse('2026-12-05T15:00:00+07:00');
  const gdps = SEEDS.map((s) => ({ ...s, updatedAt: s.createdAt, updatedBy: 'seed', seeded: true }));
  const comments = new Map([['GDP-0001', [
    { id: 1, body: 'ลิ้นชักหมายเลข 7 ปูเรื่องไปฮาโลวีนเดือนธันวาคม', authorName: 'Sanguansak', authorRole: 'super_god', createdAt: now - 3600_000, mine: true },
    { id: 2, body: 'เห็นด้วย ใช้ **ห้องทำงานเดิม** โหมดกลางคืน', authorName: 'ทีมออกแบบ', authorRole: 'god', createdAt: now - 600_000, mine: false },
  ]]]);
  let nextComment = 3;
  const pub = (g, withBody) => { const { body, seedRev, ...rest } = g; return withBody ? { ...rest, body } : rest; };
  return async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    const path = url.pathname.replace(/^.*\/api\/god\//, '');
    const body = r.postData() ? JSON.parse(r.postData()) : {};
    if (path === 'me') return json(route, { ok: true, role: 'super_god', via: 'password', actions: ACTIONS });
    if (path === 'dashboard') return json(route, { ok: true, counts: { players: 1, runs: 0, active24: 0, active7: 0, new7: 0 }, recentRuns: [], recentWins: [], recentPlayers: [], unreadWishes: 0, byGame: [] });
    if (path.startsWith('wishes')) return json(route, { ok: true, wishes: [], total: 0 });
    if (path === 'gdp' && r.method() === 'GET') {
      const st = url.searchParams.get('status');
      const counts = Object.fromEntries(['proposed', 'accepted', 'rejected', 'implemented', 'superseded'].map((s) => [s, gdps.filter((g) => g.status === s).length]));
      return json(route, { ok: true, gdps: gdps.filter((g) => !st || g.status === st).sort((a, b) => b.id.localeCompare(a.id)).map((g) => pub(g, false)), counts, total: gdps.length });
    }
    if (path === 'gdp' && r.method() === 'POST') {
      const id = `GDP-${String(gdps.length + 1).padStart(4, '0')}`;
      const g = { id, title: body.title, status: 'proposed', type: body.type || null, supersededBy: null, modules: String(body.modules || '').split(/[\s,]+/).filter(Boolean), gddModules: [], sourceWishIds: String(body.sourceWishIds || '').split(/[\s,]+/).filter(Boolean), targetVersion: body.targetVersion || null, author: body.author || 'super_god', createdAt: now, updatedAt: now, updatedBy: 'password', seeded: false, body: body.body || '' };
      gdps.push(g);
      return json(route, { ok: true, gdp: pub(g, true) }, 201);
    }
    const m = /^gdp\/(GDP-\d{4})(?:\/(status|comments))?$/.exec(path);
    if (m) {
      const g = gdps.find((x) => x.id === m[1]);
      if (!g) return json(route, { ok: false, error: 'not-found' }, 404);
      if (m[2] === 'status') { g.status = body.status; g.supersededBy = body.supersededBy ?? null; g.seeded = false; g.updatedAt = now; return json(route, { ok: true, gdp: pub(g, true) }); }
      if (m[2] === 'comments') {
        const list = comments.get(g.id) ?? [];
        if (r.method() === 'POST') { list.push({ id: nextComment++, body: body.body, authorName: 'Super God', authorRole: 'password', createdAt: now, mine: true }); comments.set(g.id, list); return json(route, { ok: true, comment: list.at(-1) }, 201); }
        return json(route, { ok: true, comments: list });
      }
      return json(route, { ok: true, gdp: pub(g, true), events: [{ at: g.createdAt, actor: 'seed', action: 'seed', from: null, to: g.status, note: 'seed_rev 1' }], supersedes: [] });
    }
    return json(route, { ok: true });
  };
}

async function noHorizontalOverflow(page, label) {
  const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
  assert.ok(o.sw <= o.w + 1, `${label}: horizontal overflow ${o.sw} > ${o.w}`);
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page, name, fullPage = false) => { if (SHOTS) { await page.waitForTimeout(150); await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage }); } };

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, hasTouch: vp.mobile, locale: 'th-TH' });
  const page = await ctx.newPage();
  await page.route('**/api/god/**', mockStore());
  await page.route('**/api/**', (route) => (route.request().url().includes('/api/god/') ? route.fallback() : route.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' })));
  await page.goto(new URL('god.html#/dashboard', BASE).href, { waitUntil: 'domcontentloaded' });

  // Navigation: mobile opens the drawer (GDP is not a bottom tab); desktop uses the sidebar.
  if (vp.mobile) {
    await page.locator('[data-testid="god-tabs"]').waitFor({ timeout: 20000 });
    assert.equal(await page.locator('[data-testid="god-tab-gdp"]').count(), 0, `${vp.name}: GDP is not a bottom tab`);
    const tabs = await page.locator('[data-testid="god-tabs"] a, [data-testid="god-tabs"] button').evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return b.left >= -0.5 && b.right <= innerWidth + 0.5; }));
    assert.ok(tabs.every(Boolean), `${vp.name}: bottom tabs stay on screen`);
    await page.locator('[data-testid="god-tab-more"]').click();
    await page.locator('[data-testid="god-drawer"] [data-testid="god-nav-gdp"]').click();
  } else {
    await page.locator('[data-testid="god-nav-gdp"]').first().click({ timeout: 20000 });
  }

  // List + filter
  const rows = page.locator('[data-testid="gdp-row"]');
  await rows.first().waitFor({ timeout: 10000 });
  assert.equal(await rows.count(), SEEDS.length, `${vp.name}: all seeds listed`);
  assert.match(await rows.first().innerText(), /GDP-0009/);
  const firstText = await rows.first().innerText();
  assert.match(firstText, /โหมด/);
  assert.doesNotMatch(firstText, /minigame-core|event-core|jigsaw/);
  assert.equal(await rows.first().locator('[data-testid="gdp-type"]').innerText(), 'โหมด');
  await noHorizontalOverflow(page, `${vp.name} list`);
  await shot(page, `${vp.name}-gdp-list`);
  await page.locator('[data-testid="gdp-filter-accepted"]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="gdp-row"]').length === 0);
  await page.locator('[data-testid="gdp-filter-all"]').click();
  await rows.nth(SEEDS.length - 1).waitFor();

  // Detail
  await page.locator('[data-testid="gdp-row"]', { hasText: 'GDP-0001' }).click();
  await page.locator('[data-testid="gdp-detail-title"]').waitFor();
  assert.match(await page.locator('[data-testid="gdp-detail-title"]').innerText(), /คริสต์มาส/);
  assert.equal(await page.locator('[data-testid="gdp-type"]').innerText(), 'อีเวนต์');
  assert.match(await page.locator('[data-testid="gdp-panel"]').innerText(), /event-core/);
  assert.ok(await page.locator('[data-testid="gdp-body"] h2, [data-testid="gdp-body"] h3').count() > 3, `${vp.name}: markdown headings render`);
  assert.ok(await page.locator('[data-testid="gdp-body"] table').count() >= 1, `${vp.name}: markdown table renders`);
  assert.equal(await page.locator('[data-testid="gdp-body"] script').count(), 0);
  await noHorizontalOverflow(page, `${vp.name} detail`);
  // Global app.css classes (.status, .back, .row) must not leak into the panel (0.9.0 regression: a full-screen overlay).
  const pos = await page.locator('[data-testid="gdp-status-form"], [data-testid="gdp-back"]').evaluateAll((els) => els.map((e) => getComputedStyle(e).position));
  assert.deepEqual(pos, ['static', 'static'], `${vp.name}: status form and back link stay in flow (${pos})`);
  await page.evaluate(() => scrollTo(0, 0));
  await shot(page, `${vp.name}-gdp-detail`);

  // Comments: thread renders, the box is reachable above the tabs, posting appends.
  const thread = page.locator('[data-testid="gdp-comments"]');
  await page.locator('[data-testid="gdp-comment"]').first().waitFor();
  assert.equal(await page.locator('[data-testid="gdp-comment"]').count(), 2);
  const input = page.locator('[data-testid="gdp-comment-input"]');
  await input.scrollIntoViewIfNeeded();
  await input.fill('ทดสอบความเห็นจาก e2e');
  await page.locator('[data-testid="gdp-comment-send"]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="gdp-comment"]').length === 3);
  await page.locator('[data-testid="gdp-comment-send"]').scrollIntoViewIfNeeded();
  if (vp.mobile) {
    const send = await page.locator('[data-testid="gdp-comment-send"]').boundingBox();
    const nav = await page.locator('[data-testid="god-tabs"]').boundingBox();
    assert.ok(send.y + send.height <= nav.y + 0.5, `${vp.name}: send button ${send.y + send.height} under tabs ${nav.y}`);
  }
  await thread.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await noHorizontalOverflow(page, `${vp.name} comments`);
  await shot(page, `${vp.name}-gdp-comments`);

  // Status change -> accepted
  await page.locator('[data-testid="gdp-status-select"]').selectOption('accepted');
  await page.locator('[data-testid="gdp-status-apply"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="gdp-detail"] [data-testid="gdp-status"]')?.textContent?.includes('รับแล้ว'));

  // Create
  await page.locator('[data-testid="gdp-back"]').click();
  await page.locator('[data-testid="gdp-new"]').click();
  await page.locator('[data-testid="gdp-form-title"]').fill('ข้อเสนอใหม่จาก e2e');
  await page.locator('[data-testid="gdp-form-wishes"]').fill('wish-abc-12345678');
  await page.locator('[data-testid="gdp-form-save"]').click();
  await page.waitForFunction(() => location.hash.startsWith('#/gdp/GDP-0010'));
  await page.locator('[data-testid="gdp-wish-ids"]', { hasText: 'wish-abc-12345678' }).waitFor();
  console.log(`ok ${vp.name}: list, filter, detail, comments, status, create`);
  await ctx.close();
}
await browser.close();
console.log('ok godGdp e2e');
