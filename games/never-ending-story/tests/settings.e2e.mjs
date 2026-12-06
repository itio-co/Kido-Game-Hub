// God settings (module settings) on a phone and on desktop, end to end with /api mocked (no Worker, no D1):
// main entry is the God-only gear on the game (lab header, close rightmost) and on the practice-list card; the per-game
// sheet lists that game's settings together (general + star rules). #/settings is a thin index. Star rules lists shared
// first then per-game links, still the generic form. A river save writes the rule set the game then follows (5 trips = 3
// stars). Connecting Star follows its lab settings. Hard mode: after «ตรวจ», wrong lines flash red, no outline. Without
// the flag: old Star rules panel, no Game settings page, no in-game gear.
// Not in `npm test` (needs a browser and a static or Vite server). Example:
//   BASE=http://127.0.0.1:4431/ SHOTS=/workspace/nes-settings-module/after node tests/settings.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const READ = ['admin:access', 'dashboard:read', 'users:read', 'wishes:read', 'games:read', 'modules:read', 'lab:view', 'inspect:use', 'god_pet:use', 'feature:rules-admin', 'feature:settings-admin'];
const WRITE = [...READ, 'minigame:configure', 'rules:configure', 'settings:configure'];
const VIEWPORTS = [
  { name: '412x915', width: 412, height: 915, mobile: true },
  { name: 'desktop-1280x800', width: 1280, height: 800, mobile: false },
];
const PUZZLES = JSON.parse(readFileSync(new URL('../src/modules/connecting-star/constellations.json', import.meta.url), 'utf8'));
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
const seed = JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: { evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false, difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, screen: 'player-room', history: [], context: 'hub' } },
});

/** The Worker side in miniature: settings rows, rule overrides (rules fields), audit, and what the page sent. */
function store(actions) {
  const settings = {};
  const rules = {};
  const audit = [];
  const log = [];
  const handler = async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    const path = url.pathname.replace(/^.*\/api\//, '');
    if (path === 'rules') return json(route, { ok: true, rules });
    if (path === 'settings') return json(route, { ok: true, settings: Object.fromEntries(Object.entries(settings).map(([k, v]) => [k, v.values])) });
    if (path === 'god/me') return json(route, { ok: true, role: 'super_god', via: 'password', actions });
    if (path === 'god/dashboard') return json(route, { ok: true, counts: { players: 1, runs: 0, active24: 0, active7: 0, new7: 0 }, recentRuns: [], recentWins: [], recentPlayers: [], unreadWishes: 0, byGame: [] });
    if (path.startsWith('god/wishes')) return json(route, { ok: true, wishes: [], total: 0 });
    if (path === 'god/star-rules' && r.method() === 'GET') return json(route, { ok: true, rules, audit: [] });
    if (path === 'god/settings' && r.method() === 'GET') return json(route, { ok: true, settings, rules, audit });
    const m = /^god\/settings\/([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(path);
    if (m) {
      const scope = url.searchParams.get('scope');
      const key = `${m[1]}:${m[2]}${scope ? `@${scope}` : ''}`;
      const body = JSON.parse(r.postData() ?? '{}');
      const ruleFields = body.schema.fields.filter((f) => f.type === 'rules');
      log.push({ method: r.method(), key, body });
      if (r.method() === 'PUT') {
        for (const f of ruleFields) rules[`${f.ruleSet}${scope ? `@${scope}` : ''}`] = body.values[f.id];
        const plain = Object.fromEntries(body.schema.fields.filter((f) => f.type !== 'rules').map((f) => [f.id, body.values[f.id]]));
        if (Object.keys(plain).length) settings[key] = { values: plain, public: true };
        audit.unshift({ at: Date.now(), key, action: 'set', actor: 'super_god:e2e' });
      } else {
        for (const f of ruleFields) delete rules[`${f.ruleSet}${scope ? `@${scope}` : ''}`];
        delete settings[key];
        audit.unshift({ at: Date.now(), key, action: 'reset', actor: 'super_god:e2e' });
      }
      return json(route, { ok: true, audit: audit[0] });
    }
    return json(route, { ok: true });
  };
  return { handler, rules, settings, log };
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

async function newCtx(vp, st, seedStr = seed) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, hasTouch: vp.mobile, isMobile: vp.mobile, serviceWorkers: 'block', locale: 'th-TH' });
  await ctx.route('**/api/**', st.handler);
  await ctx.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    // A named device: the 0.11.0 invite gate asks a nameless new device for a name first.
    localStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId: 'e2e-settings-module', nickname: 'Tester' }));
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.92, y: 0.5 }));
    sessionStorage.setItem('seeded', '1');
  }, seedStr);
  return ctx;
}
const noOverflow = async (page, label) => {
  const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
  assert.ok(o.sw <= o.w + 1, `${label}: horizontal overflow ${o.sw} > ${o.w}`);
};
/** Open a God section from the menu; with expect=false assert it is not in the menu. */
async function openSection(page, vp, id, expect = true) {
  await page.goto(new URL('god.html#/dashboard', BASE).href, { waitUntil: 'domcontentloaded' });
  if (vp.mobile) {
    await page.locator('[data-testid="god-tabs"]').waitFor({ timeout: 20000 });
    await page.locator('[data-testid="god-tab-more"]').click();
    const item = page.locator(`[data-testid="god-drawer"] [data-testid="god-nav-${id}"]`);
    if (!expect) { assert.equal(await item.count(), 0, `${vp.name}: no ${id} in the menu`); return; }
    await item.click();
  } else {
    await page.locator('[data-testid="god-nav-dashboard"]').first().waitFor({ timeout: 20000 });
    if (!expect) { assert.equal(await page.locator(`[data-testid="god-nav-${id}"]`).count(), 0, `${vp.name}: no ${id} in the menu`); return; }
    await page.locator(`[data-testid="god-nav-${id}"]`).first().click();
  }
}
const card = (page, key) => page.locator(`[data-testid="stg-def"][data-key="${key}"]`);
async function sheetChecks(page, vp) {
  const sheet = page.locator('[data-testid="stg-sheet"] .stg-sheet');
  await sheet.waitFor();
  const box = await sheet.boundingBox();
  assert.ok(box.x >= -0.5 && box.x + box.width <= vp.width + 0.5 && box.y >= -0.5 && box.y + box.height <= vp.height + 0.5, `${vp.name}: sheet inside the viewport ${JSON.stringify(box)}`);
  const head = await page.locator('.stg-sheet header').first().evaluate((el) => [...el.children].map((c) => ({ tag: c.tagName, right: c.getBoundingClientRect().right })));
  assert.equal(head.at(-1).tag, 'BUTTON', `${vp.name}: close button is the last child of the sheet header`);
  assert.ok(head.at(-1).right >= Math.max(...head.map((h) => h.right)) - 0.5, `${vp.name}: close button is rightmost`);
}
async function openApp(page) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(500);
}
const ownerBtn = (page, id) => page.locator(`[data-testid="stg-owner"][data-owner="${id}"]`);
async function labCloseRightmost(page, label) {
  const head = await page.locator('[data-testid="lab-header"]').evaluate((el) => {
    const acts = el.querySelector('.labh-actions');
    const kids = [...(acts ? acts.children : el.children)].map((c) => ({ testid: c.getAttribute('data-testid'), right: c.getBoundingClientRect().right }));
    return kids;
  });
  assert.equal(head.at(-1).testid, 'lab-close', `${label}: close is the last action`);
  assert.ok(head.at(-1).right >= Math.max(...head.map((h) => h.right)) - 0.5, `${label}: close is rightmost ${JSON.stringify(head)}`);
}

for (const vp of VIEWPORTS) {
  const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(200); await page.screenshot({ path: join(SHOTS, `${vp.name}-${name}.png`) }); } };
  const errors = [];
  const st = store(WRITE);
  const ctx = await newCtx(vp, st);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));

  // ---- Star rules page: shared first, then per-game links; generic form inside the game sheet
  await openSection(page, vp, 'stars');
  await page.locator('[data-testid="god-settings"][data-group="stars"]').waitFor({ timeout: 10000 });
  assert.equal(await page.locator('[data-testid="god-star-rules"]').count(), 0, `${vp.name}: old panel not shown with the flag`);
  const starOwners = await page.locator('[data-testid="stg-owner"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-owner')));
  assert.equal(starOwners[0], 'shared', `${vp.name}: shared/common is first on Star rules (${starOwners})`);
  for (const g of ['connecting-star', 'lantern-shadow', 'river-crossing']) assert.ok(starOwners.includes(g), `${vp.name}: ${g} listed (${starOwners})`);
  await noOverflow(page, `${vp.name} star index`);
  await shot(page, '1-star-rules-index');
  await ownerBtn(page, 'river-crossing').click();
  await page.locator('[data-testid="god-game-settings"][data-owner="river-crossing"]').waitFor();
  const keys = await page.locator('[data-testid="stg-def"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-key')));
  assert.ok(keys.includes('stars:river-crossing'), `${vp.name}: river star rule on its sheet (${keys})`);
  const riverLines = await card(page, 'stars:river-crossing').locator('[data-testid="stg-current"] li').allInnerTexts();
  assert.match(riverLines.join('|'), /ไม่เกิน 3 เที่ยว = 3 ดาว\|.*ไม่เกิน 4 เที่ยว = 2 ดาว\|นอกนั้น = 1 ดาว/);
  await shot(page, '1b-river-sheet');

  // ---- edit River Crossing through the generic form: scope picker, two tier columns, live check, nothing sent while invalid
  await card(page, 'stars:river-crossing').locator('[data-testid="stg-edit"]').click();
  await sheetChecks(page, vp);
  assert.equal(await page.locator('[data-testid="stg-scope"] option').first().innerText(), 'ทุกด่าน (ค่าตั้งต้น)');
  assert.deepEqual(await page.locator('.stg-ghead span').allInnerTexts(), ['', 'เกณฑ์ 3 ดาว', 'เกณฑ์ 2 ดาว']);
  const metric = page.locator('[data-testid="stg-metric"][data-metric="trips"]');
  assert.match(await metric.locator('.stg-name').innerText(), /จำนวนเที่ยว[\s\S]*น้อยยิ่งดี/);
  const three = metric.locator('[data-testid="stg-tier-input"][data-tier="0"]'), two = metric.locator('[data-testid="stg-tier-input"][data-tier="1"]');
  assert.equal(await three.inputValue(), '3');
  assert.equal(await two.inputValue(), '4');
  await three.fill('6');
  await page.locator('[data-testid="stg-error"]').waitFor();
  assert.equal(await page.locator('[data-testid="stg-error"]').innerText(), 'เกณฑ์ 3 ดาวต้องเข้มกว่าเกณฑ์ 2 ดาว');
  assert.ok(await page.locator('[data-testid="stg-save"]').isDisabled(), `${vp.name}: save is off while invalid`);
  assert.equal(st.log.length, 0);
  await shot(page, '2-edit-river-crossing-error');
  await three.fill('5');
  await two.fill('7');
  await page.locator('[data-testid="stg-error"]').waitFor({ state: 'detached' });
  assert.match(await page.locator('[data-testid="stg-preview"]').innerText(), /ไม่เกิน 5 เที่ยว = 3 ดาว[\s\S]*ไม่เกิน 7 เที่ยว = 2 ดาว[\s\S]*นอกนั้น = 1 ดาว/);
  await shot(page, '3-edit-river-crossing');
  // per level: the picker reloads the form for l2 (defaults of l2), then back to all levels
  await page.locator('[data-testid="stg-scope"]').selectOption('l2');
  assert.equal(await page.locator('[data-testid="stg-metric"][data-metric="trips"] [data-tier="0"]').inputValue(), '3', 'l2 starts from its default');
  await page.locator('[data-testid="stg-scope"]').selectOption('');
  await page.locator('[data-testid="stg-metric"][data-metric="trips"] [data-tier="0"]').fill('5');
  await page.locator('[data-testid="stg-metric"][data-metric="trips"] [data-tier="1"]').fill('7');
  await page.locator('[data-testid="stg-save"]').click();
  await page.locator('[data-testid="stg-sheet"]').waitFor({ state: 'detached' });
  assert.equal(st.log.length, 1);
  assert.equal(st.log[0].method, 'PUT');
  assert.equal(st.log[0].key, 'stars:river-crossing');
  assert.deepEqual(st.rules['stars:river-crossing'], { rules: [{ when: { all: [{ metric: 'trips', op: '<=', value: 5 }] }, then: 3 }, { when: { all: [{ metric: 'trips', op: '<=', value: 7 }] }, then: 2 }], otherwise: 1 }, 'same rule set the star panel wrote');
  assert.equal(st.log[0].body.schema.fields[0].ruleSet, 'stars:river-crossing');
  assert.equal(await card(page, 'stars:river-crossing').getAttribute('data-changed'), 'true');
  assert.equal(await page.locator('[data-testid="stg-audit-row"]').count(), 1);
  await shot(page, '4-star-rules-changed');

  // ---- the next River Crossing result follows it (5 trips = 3 stars), reset goes back (5 trips = 1 star)
  const playRiver = async (expectStars, label) => {
    await openApp(page);
    await page.evaluate(() => { window.location.hash = '#/play/river-crossing'; });
    // river-crossing 0.2.1 how-to cards: a level whose rules were already seen opens straight into play.
    const stage = page.locator('[data-testid="rc-stage"]');
    await page.locator('[data-testid="rc-intro"], [data-testid="rc-stage"]').first().waitFor({ timeout: 20000 });
    if (await page.locator('[data-testid="rc-intro"]').isVisible()) await page.locator('[data-testid="rc-accept"]').click();
    await stage.waitFor();
    const item = (id) => page.locator(`[data-testid="rc-item"][data-item="${id}"]`);
    const cross = page.locator('[data-testid="rc-cross"]');
    const sail = async () => { const t = Number(await stage.getAttribute('data-trips')); await cross.click(); await page.waitForFunction((n) => Number(document.querySelector('[data-testid="rc-stage"]').dataset.trips) === n && !document.querySelector('[data-testid="rc-cross"]').disabled, t + 1); };
    await item('basket').click(); await sail(); await sail();
    await item('pot').click(); await item('box').click(); await sail(); await sail();
    await item('umbrella').click(); await cross.click();
    await page.locator('[data-testid="rc-stage"][data-phase="reveal"]').waitFor({ timeout: 5000 });
    assert.equal(await page.locator('[data-testid="rc-stars"] .on').count(), expectStars, `${vp.name}: ${label}`);
  };
  await playRiver(3, 'custom rule: 5 trips = 3 stars');
  await openSection(page, vp, 'stars');
  await ownerBtn(page, 'river-crossing').click();
  await page.locator('[data-testid="god-game-settings"][data-owner="river-crossing"]').waitFor();
  await card(page, 'stars:river-crossing').locator('[data-testid="stg-edit"]').click();
  await page.locator('[data-testid="stg-reset"]').click();
  await page.locator('[data-testid="stg-sheet"]').waitFor({ state: 'detached' });
  assert.equal(st.log.at(-1).method, 'DELETE');
  assert.equal('stars:river-crossing' in st.rules, false);
  assert.equal(await card(page, 'stars:river-crossing').getAttribute('data-changed'), 'false');
  await playRiver(1, 'default again: 5 trips = 1 star');

  // ---- thin #/settings index, then that game's sheet (general + stars together)
  await openSection(page, vp, 'settings');
  await page.locator('[data-testid="god-settings"][data-group=""]').waitFor({ timeout: 10000 });
  assert.equal(await page.locator('[data-testid="stg-def"]').count(), 0, `${vp.name}: index is not a lumped list of schemas`);
  const indexOwners = await page.locator('[data-testid="stg-owner"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-owner')));
  assert.ok(indexOwners.includes('connecting-star') && indexOwners.includes('shared'), `${vp.name}: index owners ${indexOwners}`);
  assert.equal(indexOwners.at(-1), 'shared', `${vp.name}: shared last on the directory`);
  await shot(page, '5-settings-index');
  await ownerBtn(page, 'connecting-star').click();
  await page.locator('[data-testid="god-game-settings"][data-owner="connecting-star"]').waitFor();
  const lab = card(page, 'lab:connecting-star');
  assert.match(await lab.locator('[data-testid="stg-current"]').innerText(), /คำใบ้สูงสุด: 3[\s\S]*ระดับที่เลือกไว้ตอนเริ่ม: ง่าย/);
  assert.equal(await card(page, 'stars:connecting-star').count(), 1, `${vp.name}: star rules sit on the same game sheet`);
  await shot(page, '5b-connecting-star-sheet');
  await lab.locator('[data-testid="stg-edit"]').click();
  await sheetChecks(page, vp);
  const hints = page.locator('[data-testid="stg-field"][data-field="maxHints"] [data-testid="stg-input"]');
  assert.equal(await hints.inputValue(), '3');
  await hints.fill('5');
  await page.locator('[data-testid="stg-error"]').waitFor();
  assert.match(await page.locator('[data-testid="stg-error"]').innerText(), /คำใบ้สูงสุด: ใส่ตัวเลข 0 ถึง 3/);
  await shot(page, '6-lab-setting-error');
  await hints.fill('1');
  await page.locator('[data-testid="stg-field"][data-field="startDifficulty"] select').selectOption('hard');
  assert.match(await page.locator('[data-testid="stg-preview"]').innerText(), /คำใบ้สูงสุด: 1[\s\S]*ยาก/);
  await shot(page, '7-lab-setting-edit');
  await page.locator('[data-testid="stg-save"]').click();
  await page.locator('[data-testid="stg-sheet"]').waitFor({ state: 'detached' });
  assert.deepEqual(st.settings['lab:connecting-star'].values, { maxHints: 1, startDifficulty: 'hard' });
  assert.equal(await lab.getAttribute('data-changed'), 'true');
  await noOverflow(page, `${vp.name} game settings`);

  // the game follows it: opens on hard, one hint step; God gear is in the lab header, close stays rightmost
  await openApp(page);
  await page.waitForTimeout(500); // GET /api/settings applied
  await page.evaluate(() => { window.location.hash = '#/play/connecting-star'; });
  await page.locator('[data-testid="cs-intro"]').waitFor({ timeout: 20000 });
  assert.equal(await page.locator('[data-testid="cs-stage"]').getAttribute('data-difficulty'), 'hard', `${vp.name}: starting difficulty from the setting`);
  await labCloseRightmost(page, `${vp.name} connecting-star header`);
  assert.equal(await page.locator('[data-testid="lab-settings"]').count(), 1, `${vp.name}: God settings gear on the game`);
  await shot(page, '8-in-game-gear');
  await page.locator('[data-testid="lab-settings"]').click();
  await page.locator('[data-testid="god-game-settings"][data-owner="connecting-star"]').waitFor();
  assert.equal(await card(page, 'lab:connecting-star').count(), 1);
  assert.equal(await card(page, 'stars:connecting-star').count(), 1);
  const ownerHead = await page.locator('[data-testid="god-game-settings"] .stg-shead').first().evaluate((el) => [...el.children].map((c) => ({ tag: c.tagName, testid: c.getAttribute('data-testid'), right: c.getBoundingClientRect().right })));
  assert.equal(ownerHead.at(-1).testid, 'stg-owner-close', `${vp.name}: game-sheet close is last`);
  await shot(page, '8b-in-game-sheet');
  await page.locator('[data-testid="stg-owner-close"]').click();
  await page.locator('[data-testid="god-game-settings"]').waitFor({ state: 'detached' });
  await page.locator('[data-testid="cs-accept"]').click();
  await page.locator('[data-testid="cs-stage"][data-phase="play"]').waitFor({ timeout: 8000 });
  assert.match(await page.locator('[data-testid="cs-hint"]').innerText(), /1/, `${vp.name}: one hint step`);
  assert.equal(await page.locator('[data-testid="cs-outline"]').count(), 0, `${vp.name}: hard has no dashed outline`);
  await shot(page, '8c-connecting-star-follows');

  // hard-mode wrong lines: a decoy stroke, «ตรวจ» marks it red, keeps the count message, does not reveal the outline
  const P = PUZZLES.house;
  const tap = async (i) => { const l = page.locator(`[data-star="${i}"] .dot`); await (vp.mobile ? l.tap() : l.click()); await page.waitForTimeout(120); };
  await tap(1);
  await tap(P.stars.length);
  assert.ok((await page.locator('[data-testid="cs-line"]').count()) >= 1, `${vp.name}: drew a line onto a decoy`);
  // connecting-star 0.3.0 auto-checks (no Check button): a decoy line keeps the figure in play and reveals no outline.
  assert.equal(await page.locator('[data-testid="cs-stage"]').getAttribute('data-phase'), 'play', `${vp.name}: still in play after a decoy line`);
  assert.equal(await page.locator('[data-testid="cs-outline"]').count(), 0, `${vp.name}: a decoy does not reveal the outline`);
  await shot(page, '9-hard-decoy-line');
  await page.locator('[data-testid="cs-undo"]').click();

  // practice-list gear opens the same per-game sheet
  const practiceSeed = (() => { const o = JSON.parse(seed); o.flow.nav.screen = 'practice'; o.flow.nav.practice = true; return JSON.stringify(o); })();
  const pctx = await newCtx(vp, st, practiceSeed);
  const ppage = await pctx.newPage();
  ppage.on('pageerror', (e) => errors.push(String(e)));
  await ppage.goto(BASE, { waitUntil: 'domcontentloaded' });
  await ppage.locator('[data-testid="practice-chips"]').waitFor({ timeout: 20000 });
  if (await ppage.locator('[data-testid="practice-chip-lab"]').count()) await ppage.locator('[data-testid="practice-chip-lab"]').click();
  const gear = ppage.locator('[data-game="connecting-star"] [data-testid="gcard-settings"]');
  await gear.waitFor({ timeout: 10000 });
  await shot(ppage, '10-practice-gear');
  await gear.click();
  await ppage.locator('[data-testid="god-game-settings"][data-owner="connecting-star"]').waitFor();
  await pctx.close();

  assert.deepEqual(errors, [], `${vp.name}: page errors`);
  await ctx.close();

  // ---- without the flag: old Star rules panel, no Game settings page; without settings:configure: no Game settings page
  const nf = store(WRITE.filter((a) => a !== 'feature:settings-admin'));
  const nfCtx = await newCtx(vp, nf);
  const nfPage = await nfCtx.newPage();
  await openSection(nfPage, vp, 'stars');
  await nfPage.locator('[data-testid="god-star-rules"]').waitFor({ timeout: 10000 });
  assert.equal(await nfPage.locator('[data-testid="god-settings"]').count(), 0, `${vp.name}: flag off = old panel`);
  await openSection(nfPage, vp, 'settings', false);
  await openApp(nfPage);
  await nfPage.evaluate(() => { window.location.hash = '#/play/connecting-star'; });
  await nfPage.locator('[data-testid="cs-intro"]').waitFor({ timeout: 20000 });
  assert.equal(await nfPage.locator('[data-testid="lab-settings"]').count(), 0, `${vp.name}: no in-game gear without the flag`);
  await nfCtx.close();
  const na = store(WRITE.filter((a) => a !== 'settings:configure'));
  const naCtx = await newCtx(vp, na);
  await openSection(await naCtx.newPage(), vp, 'settings', false);
  await naCtx.close();
  console.log(`ok ${vp.name}`);
}
await browser.close();
console.log('settings e2e ok');
