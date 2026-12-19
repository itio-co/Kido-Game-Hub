// God star rules (modules rules + star-rules) on a phone and on desktop, end to end with /api mocked (no Worker, no D1):
// the top-level menu is gone; River Crossing's own admin page lists only that game, with preview text; edit it (client validation first, then a valid save, audit row);
// the next River Crossing result follows the custom rule (5 trips = 3 stars instead of 1); reset goes back to the default;
// a role without minigame:configure, or without feature:rules-admin, does not get the page in the menu.
// Not in `npm test` (needs a browser and a static or Vite server). Example:
//   BASE=http://127.0.0.1:4417/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-star-rules-admin node tests/starRules.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const READ = ['admin:access', 'dashboard:read', 'users:read', 'wishes:read', 'games:read', 'modules:read', 'lab:view', 'inspect:use', 'god_pet:use', 'feature:rules-admin'];
const WRITE = [...READ, 'minigame:configure', 'rules:configure'];
const VIEWPORTS = [
  { name: '412x915', width: 412, height: 915, mobile: true },
  { name: 'desktop-1280x800', width: 1280, height: 800, mobile: false },
];
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
const seed = JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: { evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false, difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, screen: 'player-room', history: [], context: 'hub' } },
});

/** The Worker side in miniature: stored rule sets, audit, and what the page sent. */
function store(actions) {
  const rules = {};
  const audit = [];
  const log = [];
  const handler = async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    const path = url.pathname.replace(/^.*\/api\//, '');
    if (path === 'rules') return json(route, { ok: true, rules });
    if (path === 'god/me') return json(route, { ok: true, role: 'super_god', via: 'password', actions });
    if (path === 'god/dashboard') return json(route, { ok: true, counts: { players: 1, runs: 0, active24: 0, active7: 0, new7: 0 }, recentRuns: [], recentWins: [], recentPlayers: [], unreadWishes: 0, byGame: [] });
    if (path.startsWith('god/wishes')) return json(route, { ok: true, wishes: [], total: 0 });
    if (path === 'god/modules') return json(route, moduleRegistry());
    if (path === 'god/games' || path.startsWith('god/games/')) return json(route, { ok: true, games: ['cross', 'jig', 'slide', 'stirfry'], stats: [], byRuleset: [], rows: [] });
    if (path === 'god/star-rules' && r.method() === 'GET') return json(route, { ok: true, rules, audit });
    const m = /^god\/star-rules\/([a-z0-9-]+)$/.exec(path);
    if (m) {
      const scope = url.searchParams.get('scope');
      const key = `stars:${m[1]}${scope ? `@${scope}` : ''}`;
      if (r.method() === 'PUT') {
        const body = JSON.parse(r.postData() ?? '{}');
        log.push({ method: 'PUT', key, body });
        const ids = Object.keys(body.metrics);
        const leaf = (id, v) => ({ metric: id, op: body.metrics[id].better === 'lower' ? '<=' : '>=', value: v });
        rules[key] = {
          rules: [
            { when: { all: [...ids.filter((i) => body.metrics[i].three != null).map((i) => leaf(i, body.metrics[i].three)), ...(body.flags ?? []).map((f) => ({ metric: f, op: '==', value: true }))] }, then: 3 },
            { when: { all: ids.filter((i) => body.metrics[i].two != null).map((i) => leaf(i, body.metrics[i].two)) }, then: 2 },
          ],
          otherwise: 1,
        };
        audit.unshift({ at: Date.now(), key, action: 'set', actor: 'super_god:e2e' });
        return json(route, { ok: true, audit });
      }
      if (r.method() === 'DELETE') {
        log.push({ method: 'DELETE', key });
        delete rules[key];
        audit.unshift({ at: Date.now(), key, action: 'reset', actor: 'super_god:e2e' });
        return json(route, { ok: true, audit });
      }
    }
    return json(route, { ok: true });
  };
  return { handler, rules, log };
}

function moduleRegistry() {
  const one = (id, name) => ({ id, name, kind: 'feature', version: '0.1.0', description: name, dependsOn: [], hash: 'abc', size: 2048, files: 3, tags: { isLab: true }, history: [] });
  return { ok: true, registry: { appVersion: '0.12.13', generatedAt: '2026-12-19T00:00:00.000Z', modules: [one('river-crossing', 'River Crossing'), one('connecting-star', 'Connecting Star'), one('lantern-shadow', 'Lantern Shadow'), one('quiz-dash', 'Quiz Dash')] } };
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

async function newCtx(vp, st) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, hasTouch: vp.mobile, isMobile: vp.mobile, serviceWorkers: 'block', locale: 'th-TH' });
  await ctx.route('**/api/**', st.handler);
  await ctx.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId: 'e2e-star-rules', nickname: 'Tester' }));
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.92, y: 0.5 }));
    sessionStorage.setItem('seeded', '1');
  }, seed);
  return ctx;
}
const noOverflow = async (page, label) => {
  const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
  assert.ok(o.sw <= o.w + 1, `${label}: horizontal overflow ${o.sw} > ${o.w}`);
};
async function openStars(page, vp, expect = true) {
  await page.goto(new URL('god.html#/dashboard', BASE).href, { waitUntil: 'domcontentloaded' });
  if (vp.mobile) {
    await page.locator('[data-testid="god-tabs"]').waitFor({ timeout: 20000 });
    await page.locator('[data-testid="god-tab-more"]').click();
    await page.locator('[data-testid="god-drawer"]').waitFor();
  } else {
    await page.locator('[data-testid="god-nav-dashboard"]').first().waitFor({ timeout: 20000 });
  }
  assert.equal(await page.locator('[data-testid="god-nav-stars"]').count(), 0, `${vp.name}: Star rules is not a top-level menu`);
  assert.equal(await page.locator('[data-testid="god-nav-quiz-decks"]').count(), 0, `${vp.name}: Quiz decks is not a top-level menu`);
  await page.goto(new URL('god.html#/games/river-crossing/stars', BASE).href, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="mod-tab-overview"]').waitFor({ timeout: 15000 });
  if (!expect) {
    assert.equal(await page.locator('[data-testid="mod-tab-stars"]').count(), 0, `${vp.name}: no star tab without permission`);
    assert.equal(await page.locator('[data-testid="god-star-rules"]').count(), 0, `${vp.name}: no star panel without permission`);
    return;
  }
  await page.locator('[data-testid="god-star-rules"]').waitFor({ timeout: 10000 });
}
const card = (page, game) => page.locator(`[data-testid="star-game"][data-game="${game}"]`);

for (const vp of VIEWPORTS) {
  const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(200); await page.screenshot({ path: join(SHOTS, `${vp.name}-${name}.png`) }); } };
  const errors = [];
  const st = store(WRITE);
  const ctx = await newCtx(vp, st);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));

  // ---- this game's admin page: only River Crossing, preview text, nothing changed yet
  await openStars(page, vp);
  const games = await page.locator('[data-testid="star-game"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-game')));
  assert.deepEqual(games, ['river-crossing'], `${vp.name}: scoped to this game (${games.join(',')})`);
  assert.equal(await page.locator('[data-testid="god-star-rules"]').getAttribute('data-scope'), 'river-crossing');
  assert.equal(await page.locator('[data-testid="star-changed"]').count(), 0, `${vp.name}: nothing changed yet`);
  const riverLines = await card(page, 'river-crossing').locator('[data-testid="star-preview"] li').allInnerTexts();
  assert.match(riverLines[0], /ไม่เกิน 3 เที่ยว = 3 ดาว/, riverLines.join(' | '));
  assert.match(riverLines[1], /ไม่เกิน 4 เที่ยว = 2 ดาว/);
  assert.match(riverLines[2], /นอกนั้น = 1 ดาว/);
  await noOverflow(page, `${vp.name} list`);
  await shot(page, '1-star-rules-panel');

  // ---- edit River Crossing: client validation first (3-star limit above the 2-star limit), nothing is sent
  await card(page, 'river-crossing').locator('[data-testid="star-edit"]').click();
  const sheet = page.locator('[data-testid="star-sheet"] .srp-sheet');
  await sheet.waitFor();
  const box = await sheet.boundingBox();
  assert.ok(box.x >= -0.5 && box.x + box.width <= vp.width + 0.5 && box.y >= -0.5 && box.y + box.height <= vp.height + 0.5, `${vp.name}: sheet inside the viewport ${JSON.stringify(box)}`);
  const head = await page.locator('.srp-sheet header').first().evaluate((el) => [...el.children].map((c) => ({ tag: c.tagName, right: c.getBoundingClientRect().right })));
  assert.equal(head.at(-1).tag, 'BUTTON', `${vp.name}: close button is the last child of the sheet header`);
  assert.ok(head.at(-1).right >= Math.max(...head.map((h) => h.right)) - 0.5, `${vp.name}: close button is rightmost`);
  const metric = page.locator('[data-testid="star-metric"][data-metric="trips"]');
  assert.equal(await metric.locator('[data-testid="star-three"]').inputValue(), '3');
  assert.equal(await metric.locator('[data-testid="star-two"]').inputValue(), '4');
  await metric.locator('[data-testid="star-three"]').fill('6');
  await page.locator('[data-testid="star-save"]').click();
  await page.locator('[data-testid="star-error"]').waitFor();
  assert.equal(st.log.length, 0, `${vp.name}: a bad form is not sent`);
  await shot(page, '2-edit-river-crossing-error');
  await metric.locator('[data-testid="star-three"]').fill('5');
  await metric.locator('[data-testid="star-two"]').fill('7');
  assert.match(await page.locator('[data-testid="star-sheet-preview"]').innerText(), /ไม่เกิน 5 เที่ยว = 3 ดาว[\s\S]*ไม่เกิน 7 เที่ยว = 2 ดาว/, `${vp.name}: preview follows the numbers`);
  await shot(page, '3-edit-river-crossing');
  await page.locator('[data-testid="star-save"]').click();
  await page.locator('[data-testid="star-sheet"]').waitFor({ state: 'detached' });
  assert.equal(st.log.length, 1);
  assert.equal(st.log[0].method, 'PUT');
  assert.equal(st.log[0].key, 'stars:river-crossing');
  assert.deepEqual(st.log[0].body.metrics.trips, { three: 5, two: 7, better: 'lower' });
  assert.equal(await card(page, 'river-crossing').locator('[data-testid="star-changed"]').count(), 1, `${vp.name}: marked as changed`);
  assert.match(await card(page, 'river-crossing').locator('[data-testid="star-preview"]').innerText(), /ไม่เกิน 5 เที่ยว = 3 ดาว/);
  assert.equal(await page.locator('[data-testid="star-game"]').count(), 1, `${vp.name}: other games stay on their own pages`);
  assert.equal(await page.locator('[data-testid="star-audit-row"]').count(), 1, `${vp.name}: audit row`);
  await shot(page, '4-star-rules-changed');
  await noOverflow(page, `${vp.name} changed`);

  // ---- the next River Crossing result follows the custom rule: 5 trips = 3 stars (default would be 1)
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.location.hash = '#/play/river-crossing'; });
  const play = async (expectStars, label) => {
    const stage = page.locator('[data-testid="rc-stage"]');
    await page.locator('[data-testid="rc-intro"], [data-testid="rc-stage"]').first().waitFor({ timeout: 20000 });
    if (await page.locator('[data-testid="rc-intro"]').isVisible()) await page.locator('[data-testid="rc-accept"]').click();
    await stage.waitFor();
    const item = (id) => page.locator(`[data-testid="rc-item"][data-item="${id}"]`);
    const cross = page.locator('[data-testid="rc-cross"]');
    const sail = async () => { const t = Number(await stage.getAttribute('data-trips')); await cross.click(); await page.waitForFunction((n) => Number(document.querySelector('[data-testid="rc-stage"]').dataset.trips) === n && !document.querySelector('[data-testid="rc-cross"]').disabled, t + 1); };
    await item('basket').click(); await sail(); await sail(); // one wasted round trip: 5 trips in all
    await item('pot').click(); await item('box').click(); await sail(); await sail();
    await item('umbrella').click(); await cross.click();
    await page.locator('[data-testid="rc-stage"][data-phase="reveal"]').waitFor({ timeout: 5000 });
    assert.equal(Number(await stage.getAttribute('data-trips')), 5);
    assert.equal(await page.locator('[data-testid="rc-stars"] .on').count(), expectStars, `${vp.name}: ${label}`);
  };
  await play(3, 'custom rule: 5 trips = 3 stars');
  await shot(page, '5-result-custom-rule');
  await page.goto(BASE, { waitUntil: 'domcontentloaded' }); // fresh session: the rule comes from the cached copy, then the server

  // ---- reset to the default: 5 trips = 1 star again
  await openStars(page, vp);
  await card(page, 'river-crossing').locator('[data-testid="star-edit"]').click();
  await page.locator('[data-testid="star-reset"]').click();
  await page.locator('[data-testid="star-sheet"]').waitFor({ state: 'detached' });
  assert.deepEqual(st.log.at(-1), { method: 'DELETE', key: 'stars:river-crossing' });
  assert.equal(await page.locator('[data-testid="star-changed"]').count(), 0, `${vp.name}: back to default`);
  assert.match(await card(page, 'river-crossing').locator('[data-testid="star-preview"]').innerText(), /ไม่เกิน 3 เที่ยว = 3 ดาว/);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.location.hash = '#/play/river-crossing'; });
  await play(1, 'default again: 5 trips = 1 star');
  assert.deepEqual(errors, [], `${vp.name}: page errors`);
  await ctx.close();

  // ---- without minigame:configure, or without the flag feature:rules-admin, the page is not in the menu
  const ro = store(READ);
  const roCtx = await newCtx(vp, ro);
  await openStars(await roCtx.newPage(), vp, false);
  await roCtx.close();
  const nf = store(WRITE.filter((a) => a !== 'feature:rules-admin'));
  const nfCtx = await newCtx(vp, nf);
  await openStars(await nfCtx.newPage(), vp, false);
  await nfCtx.close();
  console.log(`ok ${vp.name}`);
}
await browser.close();
console.log('star rules e2e ok');
