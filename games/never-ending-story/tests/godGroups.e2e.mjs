// nes-pbac God UI on a phone (412x915) and on desktop (1280x800): per-kind GDP list for a plain GOD vs an event-group member,
// per-row read-only state, the Groups page (X GOD grants a group, pending-link), the GitHub link card (unlinked, connect, OAuth callback, linked, unlink).
// The API is mocked in the page (no Worker, no D1); the real Worker rules are covered by tests/pbacHttp.test.mjs.
// Not in `npm test` (needs a browser). Example:
//   BASE=http://127.0.0.1:4377/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-pbac node tests/godGroups.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const VIEWPORTS = [
  { name: '412x915', width: 412, height: 915, mobile: true },
  { name: 'desktop-1280x800', width: 1280, height: 800, mobile: false },
];
const BASE_ACTIONS = ['admin:access', 'dashboard:read', 'users:read', 'wishes:read', 'games:read', 'modules:read', 'gdp:read', 'gdp:comment', 'feature:groups', 'feature:github-link'];
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const T0 = Date.parse('2026-12-06T09:00:00+07:00');
const row = (id, kind, title, status, edit) => ({ id, kind, legacyId: null, title, status, type: kind === 'event' ? 'event' : 'minigame', supersededBy: null, modules: [], gddModules: [], sourceWishIds: [], targetVersion: null, author: 'seed', createdAt: T0, updatedAt: T0, updatedBy: 'seed', seeded: true, access: { edit, status: edit, moderate: false, comment: true, secret: false } });
const ALL = (eventEdit) => [
  row('GAME-0003', 'game', 'กระรอกเก็บลูกไม้ในจำนวนก้าวจำกัด', 'proposed', true),
  row('GAME-0002', 'game', 'ข้ามแม่น้ำและบริหารทรัพยากร', 'accepted', true),
  row('FEATURE-0002', 'feature', 'ปุ่มฮินต์แบบสะสมแต้ม', 'proposed', false),
  row('EVENT-0002', 'event', 'อีเวนต์ฮาโลวีน: ตู้เซฟลับ', 'proposed', eventEdit),
  row('EVENT-0001', 'event', 'อีเวนต์คริสต์มาส', 'accepted', eventEdit),
];
const kindAcc = (read, create) => ({ read, create, edit: create, status: create, moderate: false, comment: read, secret: false });

const DOMAINS = ['game', 'event', 'feature'];
const LEVELS = ['read', 'write', 'admin'];
const PERM = { read: 'triage', write: 'push', admin: 'maintain' };
const REPO = { game: ['itio-co/nes-gdp-game', false], event: ['itio-co/nes-gdp-event', true], feature: ['itio-co/nes-gdp-feature', true] };

function mockStore(state) {
  const members = [
    { playerId: 'p-aaaaaaaa-0001', nickname: 'Mali', role: 'god', group: 'event:admin', scope: '', state: 'active', githubLogin: 'mali-dev', grantedAt: T0 },
    { playerId: 'p-bbbbbbbb-0002', nickname: 'Ton', role: 'god', group: 'event:write', scope: 'tag:halloween', state: 'pending-link', githubLogin: null, grantedAt: T0 },
    { playerId: 'p-cccccccc-0003', nickname: 'Nok', role: 'god', group: 'event:read', scope: '', state: 'active', githubLogin: 'nok-g', grantedAt: T0 },
  ];
  const audit = [{ at: T0, playerId: 'p-bbbbb', group: 'event:write', scope: 'tag:halloween', action: 'grant', actor: 'god', via: 'token', reason: 'halloween owner' }];
  return async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    const path = url.pathname.replace(/^.*\/api\/god\//, '');
    const body = r.postData() ? JSON.parse(r.postData()) : {};
    const p = state.persona;
    if (path === 'me') return json(route, { ok: true, role: 'god', via: 'token', playerId: 'p-me', actions: BASE_ACTIONS });
    if (path === 'dashboard') return json(route, { ok: true, counts: { players: 1, runs: 0, active24: 0, active7: 0, new7: 0 }, recentRuns: [], recentWins: [], recentPlayers: [], unreadWishes: 0, byGame: [] });
    if (path.startsWith('wishes')) return json(route, { ok: true, wishes: [], total: 0 });
    if (path === 'gdp' && r.method() === 'GET') {
      const eventRead = p !== 'plain';
      const rows = ALL(p === 'xgod').filter((g) => eventRead || g.kind !== 'event');
      const kinds = { game: 0, event: 0, feature: 0, infra: 0 };
      for (const g of rows) kinds[g.kind]++;
      const k = url.searchParams.get('kind');
      return json(route, {
        ok: true, gdps: rows.filter((g) => !k || g.kind === k), kinds, total: rows.length,
        counts: { proposed: rows.filter((g) => g.status === 'proposed').length, accepted: rows.filter((g) => g.status === 'accepted').length, rejected: 0, implemented: 0, superseded: 0 },
        access: { game: kindAcc(true, true), event: kindAcc(eventRead, p === 'xgod'), feature: kindAcc(true, false), infra: kindAcc(false, false) },
      });
    }
    if (path === 'gdp/pr-links') return json(route, { ok: true, links: {} });
    const pr = /^gdp\/([A-Z]+-\d{4})\/pr-comments$/.exec(path);
    if (pr) return json(route, { ok: true, status: 'no-pr', pr: null, comments: [], pullsUrl: 'https://github.com/itio-co/nes-gdp-event/pulls' });
    const one = /^gdp\/([A-Z]+-\d{4})(\/comments)?$/.exec(path);
    if (one) {
      const g = ALL(p === 'xgod').find((x) => x.id === one[1]);
      if (!g) return json(route, { ok: false, error: 'not-found' }, 404);
      if (one[2]) return json(route, { ok: true, comments: [] });
      return json(route, { ok: true, gdp: { ...g, body: '# ' + g.title + '\n\nรายละเอียด\n\n[secret redacted]' }, events: [], supersedes: [], redacted: g.kind === 'event', access: g.access });
    }
    if (path === 'groups' && r.method() === 'GET') {
      const catalog = DOMAINS.flatMap((d) => LEVELS.map((l) => ({ id: `${d}:${l}`, domain: d, level: l, repo: REPO[d][0], private: REPO[d][1], team: `${d}-${l}`, permission: PERM[l], aGodOnly: false, canManage: p === 'xgod' && d === 'event' && l !== 'admin' })));
      const mine = p === 'xgod' ? [{ id: 'event:admin', scope: '', state: state.linked ? 'active' : 'pending-link' }] : p === 'member' ? [{ id: 'event:read', scope: '', state: 'active' }] : [];
      return json(route, { ok: true, domains: DOMAINS, catalog, members, audit, mine, titles: p === 'xgod' ? [{ kind: 'x-god', domain: 'event' }] : [], githubLinked: state.linked, githubLogin: state.linked ? 'sang-dev' : null });
    }
    if (path === 'groups/grant') {
      members.push({ playerId: body.playerId, nickname: 'New', role: 'god', group: body.group, scope: body.scope, state: 'pending-link', githubLogin: null, grantedAt: T0 });
      return json(route, { ok: true, changed: true, state: 'pending-link' });
    }
    if (path === 'groups/revoke') { const i = members.findIndex((m) => m.playerId === body.playerId && m.group === body.group); if (i >= 0) members.splice(i, 1); return json(route, { ok: true, changed: i >= 0 }); }
    if (path === 'github/me') return json(route, { ok: true, configured: true, linked: state.linked, login: state.linked ? 'sang-dev' : null, linkedAt: T0, sync: 'off', canLink: true });
    if (path === 'github/start') { state.started++; return json(route, { ok: true, url: 'https://github.com/login/oauth/authorize?client_id=mock&state=s1' }); }
    if (path === 'github/link') { state.linkBody = body; state.linked = true; return json(route, { ok: true, login: 'sang-dev' }); }
    if (path === 'github/unlink') { state.linked = false; return json(route, { ok: true, changed: true }); }
    return json(route, { ok: true });
  };
}

async function noHorizontalOverflow(page, label) {
  const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
  assert.ok(o.sw <= o.w + 1, `${label}: horizontal overflow ${o.sw} > ${o.w}`);
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

for (const vp of VIEWPORTS) {
  const state = { persona: 'plain', linked: false, started: 0, linkBody: null };
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, hasTouch: vp.mobile, locale: 'th-TH' });
  const page = await ctx.newPage();
  const shot = async (name) => { if (SHOTS) { await page.waitForTimeout(200); await page.screenshot({ path: join(SHOTS, `${vp.name}-${name}.png`) }); } };
  await page.route('**/api/god/**', mockStore(state));
  await page.route('**/api/**', (route) => (route.request().url().includes('/api/god/') ? route.fallback() : route.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' })));
  const githubHits = [];
  await page.route('https://github.com/**', (route) => { githubHits.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>github</p>' }); });
  const open = async (hash) => { await page.goto('about:blank'); await page.goto(new URL(`god.html${hash}`, BASE).href, { waitUntil: 'domcontentloaded' }); };

  // 1. A plain GOD: game + feature GDPs, no event kind at all.
  await open('#/gdp');
  const rows = page.locator('[data-testid="gdp-row"]');
  await rows.first().waitFor({ timeout: 20000 });
  assert.equal(await rows.count(), 3, `${vp.name}: plain god sees game + feature only`);
  assert.equal(await page.locator('[data-testid="gdp-kind-event"]').count(), 0, `${vp.name}: no event chip for a plain god`);
  assert.equal(await page.locator('[data-testid="gdp-kind-game"]').count(), 1);
  assert.equal(await page.locator('[data-testid="gdp-kind-feature"]').count(), 1);
  assert.equal(await page.locator('[data-testid="gdp-new"]').count(), 1, `${vp.name}: can create a game GDP`);
  await noHorizontalOverflow(page, `${vp.name} plain list`);
  await shot('gdp-list-plain-god');
  await page.locator('[data-testid="gdp-kind-feature"]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="gdp-row"]').length === 1);
  await page.locator('[data-testid="gdp-row"]').click();
  await page.locator('[data-testid="gdp-detail-title"]').waitFor();
  assert.equal(await page.locator('[data-testid="gdp-edit"]').count(), 0, `${vp.name}: feature GDP is read-only for a plain god`);
  assert.equal(await page.locator('[data-testid="gdp-readonly"]').count(), 1);

  // 2. An event-group member: event GDPs appear, read-only (event:read), secrets hidden.
  state.persona = 'member';
  await open('#/gdp');
  await rows.first().waitFor({ timeout: 20000 });
  assert.equal(await rows.count(), 5, `${vp.name}: event member sees event GDPs too`);
  assert.equal(await page.locator('[data-testid="gdp-kind-event"]').count(), 1);
  assert.equal(await page.locator('[data-testid="gdp-row"][data-kind="event"][data-can-edit="1"]').count(), 0, `${vp.name}: event rows are read-only for event:read`);
  await noHorizontalOverflow(page, `${vp.name} member list`);
  await shot('gdp-list-event-member');
  await page.locator('[data-testid="gdp-kind-event"]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="gdp-row"]').length === 2);
  await page.locator('[data-testid="gdp-row"]', { hasText: 'EVENT-0002' }).click();
  await page.locator('[data-testid="gdp-redacted"]').waitFor();
  assert.equal(await page.locator('[data-testid="gdp-edit"]').count(), 0);
  await shot('gdp-detail-event-redacted');

  // 3. X GOD of event: Groups page, grant, pending-link.
  state.persona = 'xgod';
  await open('#/groups');
  await page.locator('[data-testid="groups-page"]').waitFor({ timeout: 20000 });
  await page.locator('[data-testid="groups-domain-event"]').waitFor();
  assert.equal(await page.locator('[data-testid="groups-domain-infra"]').count(), 0, `${vp.name}: infra is not listed for a non a_god`);
  assert.match(await page.locator('[data-testid="groups-title"]').innerText(), /อีเวนต์/);
  assert.equal(await page.locator('[data-testid="groups-pending-note"]').count(), 1, `${vp.name}: unlinked admin is told it is read-only`);
  assert.equal(await page.locator('[data-testid="groups-member"][data-state="pending-link"]').count(), 1);
  assert.equal(await page.locator('[data-testid="groups-group"] option').count(), 2, `${vp.name}: only event read/write are grantable by an X GOD`);
  await noHorizontalOverflow(page, `${vp.name} groups`);
  await shot('groups-top');
  await page.locator('[data-testid="groups-catalog"]').scrollIntoViewIfNeeded();
  await page.locator('[data-testid="groups-catalog"]').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await shot('groups-management');
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator('[data-testid="groups-player"]').fill('p-dddddddd-0004');
  await page.locator('[data-testid="groups-group"]').selectOption('event:write');
  await page.locator('[data-testid="groups-scope"]').fill('river');
  await page.locator('[data-testid="groups-submit"]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="groups-member"]').length === 4);
  assert.equal(await page.locator('[data-testid="groups-member"][data-state="pending-link"]').count(), 2);
  await noHorizontalOverflow(page, `${vp.name} groups after grant`);

  // 4. GitHub card: unlinked -> connect -> OAuth callback -> linked -> unlink.
  await page.reload();
  const card = page.locator('[data-testid="gh-card"]');
  await card.waitFor();
  assert.equal(await card.getAttribute('data-linked'), '0');
  await card.scrollIntoViewIfNeeded();
  await shot('github-card-unlinked');
  await page.locator('[data-testid="gh-connect"]').click();
  await page.waitForFunction(() => location.hostname === 'github.com');
  assert.ok(githubHits.some((u) => u.includes('/login/oauth/authorize')), `${vp.name}: connect goes to GitHub`);
  assert.equal(state.started, 1);
  // GitHub sends the player back to <app>/god/github?code&state; the Worker serves the god page there with absolute asset URLs.
  const godHtml = (await (await fetch(new URL('god.html', BASE))).text()).replaceAll('./assets/', new URL('assets/', BASE).href);
  await page.route((u) => u.pathname === '/god/github', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: godHtml }));
  await page.goto('about:blank');
  await page.goto(new URL('god/github?code=abc123&state=s1', BASE).href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('[data-testid="gh-card"]')?.getAttribute('data-linked') === '1', null, { timeout: 20000 });
  assert.deepEqual(state.linkBody, { code: 'abc123', state: 's1' });
  assert.ok(!page.url().includes('code='), `${vp.name}: the code is removed from the URL`);
  assert.match(await page.locator('[data-testid="gh-login"]').innerText(), /@sang-dev/);
  assert.equal(await page.locator('[data-testid="groups-pending-note"]').count(), 0, `${vp.name}: linked admin is no longer pending`);
  await card.scrollIntoViewIfNeeded();
  await noHorizontalOverflow(page, `${vp.name} github linked`);
  await shot('github-card-linked');
  page.once('dialog', (d) => d.accept());
  await page.locator('[data-testid="gh-unlink"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="gh-card"]')?.getAttribute('data-linked') === '0');
  console.log(`ok ${vp.name}: per-kind list (plain vs event member), read-only rows, redaction, groups grant, GitHub card`);
  await ctx.close();
}
await browser.close();
console.log('ok godGroups e2e');
