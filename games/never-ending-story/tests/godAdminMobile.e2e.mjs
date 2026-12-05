// God admin on a phone: pull-to-refresh allowed, compact bottom tabs stay on screen,
// the end of a module GDD is not hidden behind the tab bar, and the menu has a back-to-game link.
// Not in `npm test` (needs a browser). Example:
//   BASE=http://127.0.0.1:4188/ CHROME=/usr/bin/google-chrome-stable SHOTS=/tmp/god-admin-shots node tests/godAdminMobile.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const gddMarkdown = readFileSync(join(ROOT, 'src/modules/god/GDD.md'), 'utf8');
const LAST_HEADING = 'การแยก deployment space';
const LAST_PHRASE = 'ต้องตั้ง secret แยกกัน';

const ACTIONS = [
  'god_pet:use', 'admin:access', 'inspect:use', 'dashboard:read', 'users:read', 'users:rename',
  'users:delete', 'users:set_role', 'audit:read', 'accounts:manage', 'rbac:manage', 'wishes:create',
  'wishes:read', 'wishes:moderate', 'wishes:mark_read', 'wishes:set_progress', 'wishes:set_released',
  'games:read', 'events:read', 'modules:read', 'runs:delete', 'snapshots:read', 'snapshots:write', 'shares:read',
];

const VIEWPORTS = [
  { name: '412x915', width: 412, height: 915 },
  { name: '360x740', width: 360, height: 740 },
];

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const registry = {
  appVersion: '0.8.8',
  builtAt: '2026-12-05T00:00:00.000Z',
  modules: [{
    id: 'god', name: 'God admin', kind: 'admin', version: '2.14.1',
    description: 'Admin console', gdd: 'src/modules/god/GDD.md', gddMarkdown,
    dependsOn: [], history: [
      { version: '2.14.1', app: '0.8.8', date: '2026-12-05' },
      { version: '2.14.0', app: '0.8.7', date: '2026-12-04' },
    ],
    files: 1, size: 1, hash: 'abc', lastCommit: { sha: 'fafa011', date: '2026-12-04', subject: 'release' },
  }],
};

async function mock(page) {
  await page.route('**/api/god/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^.*\/api\/god\//, '');
    if (path === 'me') return json(route, { ok: true, role: 'super_god', via: 'password', actions: ACTIONS });
    if (path === 'modules') return json(route, { ok: true, registry });
    if (path === 'games') return json(route, { ok: true, stats: [], byRuleset: [], games: [] });
    if (path === 'dashboard') return json(route, {
      ok: true,
      counts: { players: 1, runs: 1, active24: 1, active7: 1, new7: 0 },
      recentRuns: [], recentWins: [], recentPlayers: [], unreadWishes: 0, byGame: [],
    });
    if (path.startsWith('wishes')) return json(route, { ok: true, wishes: [], unread: 0, total: 0 });
    if (path === 'players') return json(route, { ok: true, players: [], total: 0, page: 1, pageSize: 20 });
    return json(route, { ok: true });
  });
  await page.route('**/api/**', (route) => {
    if (route.request().url().includes('/api/god/')) return route.fallback();
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' });
  });
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });
const summary = {};
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 2,
    hasTouch: true,
    locale: 'th-TH',
  });
  const page = await ctx.newPage();
  await mock(page);
  await page.goto(new URL('god.html#/modules/god', BASE).href, { waitUntil: 'domcontentloaded' });
  const tabs = page.locator('[data-testid="god-tabs"]');
  await tabs.waitFor({ timeout: 20000 });
  await page.locator('[data-testid="mod-tab-gdd"]').click();
  const gdd = page.locator('[data-testid="god-gdd"]');
  await gdd.waitFor({ timeout: 10000 });
  await page.waitForTimeout(300);

  const metrics = await page.evaluate(({ lastHeading, lastPhrase }) => {
    const cs = (el, prop) => (el ? getComputedStyle(el)[prop] : null);
    const tabEl = document.querySelector('[data-testid="god-tabs"]');
    const tabBox = tabEl.getBoundingClientRect();
    const items = [...tabEl.querySelectorAll('a, button')].map((el) => {
      const box = el.getBoundingClientRect();
      return {
        id: el.getAttribute('data-testid'),
        text: el.textContent.trim(),
        left: box.left,
        right: box.right,
        width: box.width,
        onScreen: box.left >= -0.5 && box.right <= window.innerWidth + 0.5,
      };
    });
    const article = document.querySelector('[data-testid="god-gdd"]');
    const paras = [...article.querySelectorAll('p')];
    const lastP = paras.find((p) => p.textContent.includes(lastPhrase)) || paras.at(-1);
    const heading = [...article.querySelectorAll('h2, h3, h4')].find((h) => h.textContent.includes(lastHeading));
    const scroller = document.scrollingElement || document.documentElement;
    const maxScroll = Math.max(0, scroller.scrollHeight - window.innerHeight);
    scroller.scrollTop = maxScroll;
    window.scrollTo(0, maxScroll);
    lastP.scrollIntoView({ block: 'end' });
    scroller.scrollTop = Math.max(scroller.scrollTop, maxScroll);
    const lastBox = lastP.getBoundingClientRect();
    const headBox = heading?.getBoundingClientRect();
    return {
      innerHeight: window.innerHeight,
      overscroll: {
        html: cs(document.documentElement, 'overscrollBehaviorY'),
        body: cs(document.body, 'overscrollBehaviorY'),
        god: cs(document.querySelector('#god'), 'overscrollBehaviorY'),
        content: cs(document.querySelector('.content'), 'overscrollBehaviorY'),
      },
      htmlHeight: cs(document.documentElement, 'height'),
      navHeight: tabBox.height,
      navTop: tabBox.top,
      items,
      lastBottom: lastBox.bottom,
      lastText: lastP.textContent.trim(),
      headingText: heading?.textContent.trim() ?? null,
      headingTop: headBox?.top ?? null,
      maxScroll,
      scrollY: window.scrollY,
    };
  }, { lastHeading: LAST_HEADING, lastPhrase: LAST_PHRASE });

  await page.waitForTimeout(200);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `after-${vp.name}-gdd-bottom.png`), type: 'png', fullPage: false });

  assert.equal(metrics.overscroll.html, 'auto', `${vp.name}: html overscroll is auto`);
  assert.equal(metrics.overscroll.body, 'auto', `${vp.name}: body overscroll is auto`);
  assert.equal(metrics.overscroll.god, 'auto', `${vp.name}: #god overscroll is auto`);
  assert.notEqual(metrics.overscroll.content, 'contain', `${vp.name}: .content does not contain overscroll`);
  assert.ok(metrics.htmlHeight === 'auto' || parseFloat(metrics.htmlHeight) > vp.height, `${vp.name}: html height is not a fixed viewport lock (${metrics.htmlHeight})`);
  assert.equal(metrics.innerHeight, vp.height, `${vp.name}: innerHeight ${metrics.innerHeight} should match viewport ${vp.height}`);
  assert.ok(metrics.navHeight <= 52, `${vp.name}: compact nav height ${metrics.navHeight} > 52`);
  assert.ok(metrics.items.length >= 5, `${vp.name}: expected 4 tabs + More, got ${metrics.items.length}`);
  for (const item of metrics.items) {
    assert.ok(item.onScreen, `${vp.name}: tab ${item.id} (${item.text}) is off screen ${item.left}..${item.right}`);
  }
  assert.ok(metrics.lastText.includes(LAST_PHRASE), `${vp.name}: last GDD paragraph is in the DOM`);
  assert.ok(metrics.headingText && metrics.headingText.includes(LAST_HEADING), `${vp.name}: final GDD heading is in the DOM`);
  assert.ok(metrics.navTop >= metrics.innerHeight - metrics.navHeight - 2, `${vp.name}: nav is not stuck to the viewport bottom (top ${metrics.navTop}, inner ${metrics.innerHeight}, h ${metrics.navHeight})`);
  assert.ok(metrics.lastBottom > 0, `${vp.name}: last GDD paragraph is not in the viewport (bottom ${metrics.lastBottom})`);
  assert.ok(metrics.lastBottom <= metrics.navTop + 0.5, `${vp.name}: last GDD paragraph bottom ${metrics.lastBottom} is under the nav (top ${metrics.navTop})`);

  summary[vp.name] = { navHeight: metrics.navHeight, lastBottom: metrics.lastBottom, navTop: metrics.navTop, tabs: metrics.items.map((i) => i.text) };
  console.log(`ok ${vp.name}: nav ${metrics.navHeight.toFixed(1)}px, last GDD ${metrics.lastBottom.toFixed(1)} <= nav ${metrics.navTop.toFixed(1)}, tabs=${metrics.items.map((i) => i.text).join(' | ')}`);
  await page.locator('[data-testid="god-tab-more"]').click();
  const play = page.locator('[data-testid="god-back-to-game"]');
  await play.waitFor({ timeout: 5000 });
  await play.scrollIntoViewIfNeeded();
  const href = await play.getAttribute('href');
  assert.equal(href, '/never/', `${vp.name}: back-to-game href is the game base path, got ${href}`);
  assert.match(await play.innerText(), /กลับไปเล่นเกม/, `${vp.name}: back-to-game label`);
  if (SHOTS) {
    await page.waitForTimeout(200);
    await page.screenshot({ path: join(SHOTS, `after-${vp.name}-drawer-back.png`), type: 'png', fullPage: false });
    await page.evaluate(() => (document.scrollingElement || document.documentElement).scrollTo(0, 0));
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(SHOTS, `after-${vp.name}-gdd-top.png`), type: 'png', fullPage: false });
  }
  await ctx.close();
}

if (SHOTS) writeFileSync(join(SHOTS, 'after-metrics.json'), JSON.stringify(summary, null, 2));
await browser.close();
console.log('ok godAdminMobile: pull-to-refresh, compact on-screen tabs, GDD end reachable');
