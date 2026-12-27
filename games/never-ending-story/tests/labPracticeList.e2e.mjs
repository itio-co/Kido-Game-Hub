// Practice list x Lab games x "Act as another role". /api is mocked; nothing here reaches a real server.
//  - a normal player: no Lab card, no LAB badge, count «1/15» (Lab games are not counted);
//  - GOD: every GOD-only lab game (modules with tags.isLab + lab.ts) shows with a LAB badge and opens and plays; the count adds exactly the Lab games;
//  - GOD acting as a player (GOD float menu, view-only): the Lab cards are gone, count back to «1/15», the float stays
//    with an «acting as» chip, a #/play/<lab> deep link is refused, and no request carries any acting-role marker;
//  - tapping the chip returns to the real role and the Lab cards are back.
// role policy (lab:view, admin:access, inspect:use, wishes:*):
//  - the God menu has no «แล็บ» button; «เปลี่ยนบทบาท ›» (was «ดูในฐานะบทบาทอื่น») is ONE entry that opens a submenu of roles with a ✓ on the current one;
//  - the «แล็บ» filter chip exists only with lab:view: a player and a God viewing as a player have no chip;
//    selecting it keeps only the LAB cards; the chip row never overflows (412 and 1280); acting as a player while it is selected falls back to «ทั้งหมด».
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4611/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-lab-practice-list node tests/labPracticeList.e2e.mjs
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4611/';
const SHOTS = process.env.SHOTS ?? '';
// Every Lab game is a module whose module.json has tags.isLab and a lab.ts entry (src/lib/labGames.ts), so the list comes from
// the module registry instead of a hardcoded count: adding a Lab module only needs its intro/start/play selectors below.
const MODULES = new URL('../src/modules/', import.meta.url);
const LAB_IDS = readdirSync(MODULES, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(new URL(`${d.name}/lab.ts`, MODULES)))
  .filter((d) => JSON.parse(readFileSync(new URL(`${d.name}/module.json`, MODULES), 'utf8')).tags?.isLab === true)
  .map((d) => d.name)
  .sort();
// invite: the intro / lobby shown when the card opens; start: the button that begins play; play: the play screen.
const FLOW = {
  'stirfry-grandma': { invite: 'sfg-intro', start: 'sfg-accept', play: '[data-testid="sfg-stage"][data-phase="play"]' },
  'connecting-star': { invite: 'cs-intro', start: 'cs-accept', play: '[data-testid="cs-stage"][data-phase="play"]' },
  'lantern-shadow': { invite: 'ls-intro', start: 'ls-accept', play: '[data-testid="ls-stage"][data-phase="play"]', before: 'ls-wick' },
  'river-crossing': { invite: 'rc-intro', start: 'rc-accept', play: '[data-testid="rc-stage"][data-phase="play"]' },
  'knot-untangle': { invite: 'ku-intro', start: 'ku-accept', play: '[data-testid="ku-stage"][data-phase="play"]' },
  'color-paths': { invite: 'cp-intro', start: 'cp-accept', play: '[data-testid="cp-stage"][data-phase="play"]' },
  'squirrel-go-nuts': { invite: 'sq-intro', start: 'sq-accept', play: '[data-testid="sq-stage"][data-phase="play"]' },
  sudoku: { invite: 'sdk-intro', start: 'sdk-start', play: '[data-testid="sdk-stage"][data-phase="play"]' },
  // Meawdoku opens its Lobby first; Start opens the board.
  meawdoku: { invite: 'mwd-intro', start: 'mwd-start', play: '[data-testid="mwd-board"]' },
  'quiz-dash': { invite: 'qd-intro', start: 'qd-start', play: '[data-testid="qd-solo-play"], [data-testid="qd-prompt"]' },
  'star-spin': { invite: 'ssp-intro', start: 'ssp-start', play: '[data-testid="ssp-spin-btn"]' },
};
const LABS = LAB_IDS.map((id) => {
  assert.ok(FLOW[id], `${id}: new Lab module, add its intro/start/play selectors to FLOW in this test`);
  return { id, ...FLOW[id] };
});

const seed = JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
    difficulty: 'ง่าย', played: ['flow/practice/stirfry'], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
    nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, screen: 'practice', history: [], context: 'hub' },
  },
});

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function open(width, height, role) {
  const mobile = width < 700;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  const sent = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (req) => {
    if (!new URL(req.url()).pathname.includes('/api/')) return;
    sent.push(`${req.method()} ${req.url()} ${JSON.stringify(req.headers())} ${req.postData() ?? ''}`);
  });
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/god/me')) {
      if (!role) return route.fulfill({ status: 401, contentType: 'application/json', body: '{"ok":false,"error":"unauthorized"}' });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role, via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use', 'admin:access', 'wishes:create', 'wishes:read'] }) });
    }
    return route.abort();
  });
  await page.addInitScript(([s, on]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    if (on) localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.9, y: 0.9 }));
    sessionStorage.setItem('seeded', '1');
  }, [seed, !!role]);
  const tag = `${role ?? 'player'}-${width}`;
  const shot = async (name) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await page.evaluate(() => { document.querySelectorAll('*').forEach((el) => { if (el.scrollTop) el.scrollTop = 0; }); });
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(SHOTS, `${name}-${width}.png`) });
  };
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('.pgrid').waitFor({ timeout: 20000 });
  return { ctx, page, errors, sent, shot, tag };
}

const labChip = (page) => page.locator('[data-testid="practice-chip-lab"]');
const chipsFit = async (page, label) => {
  await page.waitForTimeout(400); // let the list settle after a role switch
  const row = await page.locator('[data-testid="practice-chips"]').evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, right: el.getBoundingClientRect().right, vw: document.documentElement.clientWidth }));
  assert.ok(row.sw <= row.cw + 1, `${label}: chip row has no horizontal overflow (${row.sw} <= ${row.cw})`);
  assert.ok(row.right <= row.vw + 1, `${label}: chip row inside the viewport`);
  for (const b of await page.locator('[data-testid="practice-chips"] button').all()) {
    const box = await b.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= row.vw + 1, `${label}: every chip is on screen ${JSON.stringify(box)} vw=${row.vw}`);
  }
};
// The unlock count is checked against the cards on screen, so it does not depend on how many games exist:
// «unlocked/total» must equal the unlocked / all cards shown, the player's total must leave every Lab game out, and GOD's
// total must add exactly the Lab games (all unlocked for GOD).
const cardsShown = (page) => page.locator('.gcardwrap').count();
const unlockedShown = async (page) => (await cardsShown(page)) - (await page.locator('.gcardwrap .gcard.off').count());
const domCount = async (page) => `${await unlockedShown(page)}/${await cardsShown(page)}`;
let playerCount = '';
let godCount = '';
const count = async (page) => (await page.locator('.punlock').innerText()).match(/(\d+)\/(\d+)/).slice(1, 3).join('/');
const card = (page, id) => page.locator(`.gcardwrap[data-game="${id}"]`);
async function assertNoLab(page, label) {
  for (const l of LABS) assert.equal(await card(page, l.id).count(), 0, `${label}: no ${l.id} card`);
  assert.equal(await page.locator('[data-testid="gcard-lab"]').count(), 0, `${label}: no LAB badge`);
  assert.equal(await count(page), playerCount, `${label}: count excludes the lab games (${playerCount})`);
}
async function assertLabs(page, label) {
  for (const l of LABS) {
    assert.equal(await card(page, l.id).count(), 1, `${label}: ${l.id} card`);
    assert.equal(await card(page, l.id).locator('[data-testid="gcard-lab"]').innerText(), 'LAB', `${label}: ${l.id} LAB badge`);
    assert.equal(await card(page, l.id).locator('.gic').innerText() !== '🔒', true, `${label}: ${l.id} is not locked`);
  }
  assert.equal(await page.locator('[data-testid="gcard-lab"]').count(), LABS.length, `${label}: exactly the lab cards carry LAB`);
  assert.equal(await count(page), godCount, `${label}: count includes the lab games (${godCount})`);
}

for (const [width, height] of [[412, 915], [1280, 800]]) {
  const mobile = width < 700;
  const tap = (loc) => (mobile ? loc.tap() : loc.click());

  // 1. normal player
  {
    const s = await open(width, height, null);
    await s.page.waitForTimeout(1500);
    playerCount = await domCount(s.page);
    await assertNoLab(s.page, `player ${width}`);
    assert.equal(await s.page.locator('[data-testid="god-float"]').count(), 0, 'player: no GOD float');
    assert.equal(await labChip(s.page).count(), 0, 'player: no Lab filter chip');
    assert.equal(await s.page.locator('[data-testid="practice-chips"] button').count(), 5, 'player: only the five normal chips');
    await chipsFit(s.page, `player ${width}`);
    assert.equal(await card(s.page, 'stirfry').count(), 1, 'player: the public hub games stay on the list');
    // a deep link to a lab game is refused and returns to the list
    await s.page.evaluate(() => { window.location.hash = '#/play/river-crossing'; });
    await s.page.locator('.pgrid').waitFor({ timeout: 5000 });
    assert.equal(await s.page.locator('[data-testid="lab-river-crossing"]').count(), 0, 'player: lab deep link refused');
    await s.shot('player-list');
    assert.deepEqual(s.errors, [], 'player: no page errors');
    await s.ctx.close();
    console.log(`ok ${width} player: no Lab card, count 1/15, deep link refused`);
  }

  // 2. GOD (real view): all lab games listed with LAB, each opens and plays
  const god = await open(width, height, 'super_god');
  const { page } = god;
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
  godCount = await domCount(page);
  const [playerUnlocked, playerTotal] = playerCount.split('/').map(Number);
  const [godUnlocked, godTotal] = godCount.split('/').map(Number);
  assert.equal(godTotal, playerTotal + LABS.length, `god ${width}: GOD total adds exactly the ${LABS.length} Lab games`);
  // GOD may also see other cards unlocked, so only require that the unlocked count grew by at least the Lab games.
  assert.ok(godUnlocked >= playerUnlocked + LABS.length, `god ${width}: every Lab game counts as unlocked for GOD (${godUnlocked} >= ${playerUnlocked} + ${LABS.length})`);
  await assertLabs(page, `god ${width}`);
  await god.shot('god-real-list');
  // Lab filter chip: only for a role with lab:view; fits the row; selecting keeps only the LAB cards
  assert.equal(await labChip(page).count(), 1, 'god: Lab filter chip');
  assert.equal(await page.locator('[data-testid="practice-chips"] button').count(), 6, 'god: five normal chips plus Lab');
  assert.equal((await labChip(page).innerText()).trim(), 'แล็บ', 'chip label');
  await chipsFit(page, `god ${width}`);
  await god.shot('lab-chip-unselected');
  await tap(labChip(page));
  await page.waitForFunction(() => document.querySelector('[data-testid="practice-chip-lab"]')?.classList.contains('on'));
  assert.equal(await page.locator('.gcardwrap').count(), LABS.length, 'Lab filter: only the lab cards');
  assert.equal(await page.locator('[data-testid="gcard-settings"]').count(), 0, 'Lab filter: no ตั้งค่าเกม on the cards');
  assert.equal(await page.locator('[data-testid="gcard-lab"]').count(), LABS.length, 'Lab filter: every remaining card has the LAB badge');
  for (const l of LABS) assert.equal(await card(page, l.id).count(), 1, `Lab filter: ${l.id}`);
  assert.equal(await card(page, 'stirfry').count(), 0, 'Lab filter: public hub games are not in it');
  await chipsFit(page, `god ${width} lab selected`);
  const header = await page.evaluate(() => {
    const phone = document.querySelector('.phone');
    const bar = document.querySelector('[data-testid="game-status-bar"]');
    const scroller = document.querySelector('.pgrid');
    if (scroller) scroller.scrollTop = 140;
    const before = bar ? getComputedStyle(bar, '::before') : null;
    return {
      solid: phone?.hasAttribute('data-status-solid') ?? false,
      display: before?.display ?? '',
      height: before ? parseFloat(before.height) || 0 : 0,
      bg: before?.backgroundColor ?? '',
    };
  });
  assert.equal(header.solid, true, `god ${width}: practice list paints a solid status strip`);
  assert.ok(header.display !== 'none' && header.height >= 40, `god ${width}: solid strip height ${header.height}`);
  assert.ok(header.bg && header.bg !== 'rgba(0, 0, 0, 0)' && header.bg !== 'transparent', `god ${width}: solid strip color ${header.bg}`);
  await god.shot('lab-chip-selected');
  await tap(page.locator('[data-chip="all"]'));
  await assertLabs(page, `god ${width} all again`);
  console.log(`ok ${width} god: Lab filter chip shows only the LAB cards, row fits`);
  for (const lab of LABS) {
    const gc = card(page, lab.id).locator('.gcard');
    await gc.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await tap(gc);
    await page.locator(`[data-testid="${lab.invite}"]`).waitFor({ timeout: 20000 });
    assert.equal(await page.locator('[data-testid="lab-badge"]').count(), 0, `${lab.id}: no LAB badge on the play screen`);
    await tap(page.locator(`[data-testid="${lab.start}"]`));
    if (lab.before) await tap(page.locator(`[data-testid="${lab.before}"]`)); // lantern-shadow: light the lantern first
    await page.locator(lab.play).first().waitFor({ timeout: 15000 });
    if (lab.id === 'stirfry-grandma' || lab.id === 'connecting-star') await god.shot(`god-play-${lab.id}`);
    // Back leaves the board; a game with its own Lobby returns there first, and Back again leaves the Lobby for the list.
    for (let i = 0; i < 3 && !(await page.locator('.pgrid').isVisible()); i++) {
      await tap(page.locator('[data-testid="game-status-back"]').first());
      await page.waitForTimeout(600);
    }
    await page.locator('.pgrid').waitFor({ timeout: 15000 });
    await assertLabs(page, `god ${width} after ${lab.id}`);
  }
  console.log(`ok ${width} god: ${LABS.length} lab cards with LAB, each opens and plays`);

  // 3. GOD acts as a player: view only, float stays, chip shown
  const float = page.locator('[data-testid="god-float"]');
  await god.shot('menu-closed');
  await tap(float);
  // role policy: no Lab button; the menu entries come from admin:access / inspect:use / wishes:*; act-as is ONE submenu entry
  await page.locator('[data-testid="god-float-menu"]').waitFor({ state: 'visible' });
  assert.equal(await page.locator('[data-testid="god-float-lab"]').count(), 0, 'no Lab button in the God menu');
  for (const id of ['god-float-admin', 'god-float-inspect', 'god-float-wish']) assert.equal(await page.locator(`[data-testid="${id}"]`).count(), 1, `menu has ${id}`);
  assert.equal(await page.locator('[data-testid="god-float-act"]').count(), 1, 'one «view as another role» entry');
  assert.equal(await page.locator('[data-testid="god-float-act-player"]').count(), 0, 'roles are not listed until the submenu opens');
  assert.match(await page.locator('[data-testid="god-float-act"]').innerText(), /เปลี่ยนบทบาท\s*›/, 'entry with a chevron');
  await god.shot('menu-main');
  await tap(page.locator('[data-testid="god-float-act"]'));
  await page.locator('[data-testid="god-float-act-menu"]').waitFor({ state: 'visible' });
  assert.equal(await page.locator('[data-testid="god-float-admin"]').count(), 0, 'submenu replaces the main entries');
  assert.equal(await page.locator('[data-testid="god-float-act-god"]').count(), 1, 'a super god may act as god');
  assert.equal(await page.locator('[data-testid="god-float-act-super_god"]').count(), 0, 'the real role row is the return row, not an acting role');
  assert.equal(await page.locator('[data-testid="god-float-act-return"]').innerText().then((t) => /SUPER GOD/.test(t)), true, 'last row is the real role');
  assert.equal(await page.locator('[data-testid="god-float-act-current"]').count(), 1, 'exactly one ✓ (the current role)');
  assert.equal(await page.locator('[data-testid="god-float-act-return"] [data-testid="god-float-act-current"]').count(), 1, '✓ is on the real role while not acting');
  assert.equal(await page.locator('[data-testid="god-float-act-menu"] [role="menuitemradio"][aria-checked="true"]').count(), 1, 'aria-checked marks the current role');
  const subBox = await page.locator('[data-testid="god-float-menu"]').boundingBox();
  assert.ok(subBox && subBox.x >= 0 && subBox.x + subBox.width <= width && subBox.y >= 0 && subBox.y + subBox.height <= height, 'submenu stays on screen');
  await god.shot('menu-submenu');
  // back row returns to the main menu; closing the menu resets the submenu
  await tap(page.locator('[data-testid="god-float-act-back"]'));
  await page.locator('[data-testid="god-float-admin"]').waitFor({ state: 'visible' });
  await tap(page.locator('[data-testid="god-float-act"]'));
  await page.locator('[data-testid="god-float-act-menu"]').waitFor({ state: 'visible' });
  await tap(float);
  await tap(float);
  await page.locator('[data-testid="god-float-admin"]').waitFor({ state: 'visible' });
  await tap(page.locator('[data-testid="god-float-act"]'));
  await god.shot('god-menu');
  await tap(page.locator('[data-testid="god-float-act-player"]'));
  await assertNoLab(page, `acting as player ${width}`);
  assert.equal(await labChip(page).count(), 0, 'acting as player: no Lab filter chip');
  await chipsFit(page, `acting as player ${width}`);
  await float.waitFor({ state: 'visible' });
  const chip = page.locator('[data-testid="god-float-acting"]');
  await chip.waitFor({ state: 'visible' });
  assert.match(await chip.innerText(), /ผู้เล่น/, 'chip names the acting role');
  const box = await chip.boundingBox();
  assert.ok(box && box.x >= 0 && box.x + box.width <= width, 'chip stays inside the screen');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('nesg.god.actAs.v1')), 'player', 'kept in the session only');
  assert.equal(await page.evaluate(() => localStorage.getItem('nesg.god.actAs.v1')), null, 'never in local storage');
  await god.shot('god-acting-player-list');
  await tap(float);
  await page.locator('[data-testid="god-float-menu"]').waitFor({ state: 'visible' });
  for (const id of ['god-float-admin', 'god-float-inspect', 'god-float-wish', 'god-float-lab']) assert.equal(await page.locator(`[data-testid="${id}"]`).count(), 0, `acting as player: no ${id}`);
  assert.equal(await page.locator('[data-testid="god-float-act"]').count(), 1, 'acting as player: the act-as entry stays so you can go back');
  await tap(page.locator('[data-testid="god-float-act"]'));
  assert.equal(await page.locator('[data-testid="god-float-act-player"] [data-testid="god-float-act-current"]').count(), 1, '✓ moved to player');
  await god.shot('menu-submenu-acting-player');
  await tap(float);
  // survives a reload in the same tab, deep link to a lab game is refused while acting
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.pgrid').waitFor({ timeout: 20000 });
  await chip.waitFor({ state: 'visible', timeout: 20000 });
  await assertNoLab(page, `acting as player after reload ${width}`);
  await page.evaluate(() => { window.location.hash = '#/play/knot-untangle'; });
  await page.locator('.pgrid').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="lab-knot-untangle"]').count(), 0, 'acting as player: lab deep link refused');
  // one tap back to the real role
  await tap(chip);
  await page.locator('[data-testid="god-float-acting"]').waitFor({ state: 'detached', timeout: 3000 });
  await assertLabs(page, `back to real role ${width}`);
  assert.equal(await page.evaluate(() => sessionStorage.getItem('nesg.god.actAs.v1')), null, 'cleared on return');
  await god.shot('god-back-list');
  // Lab filter selected, then view as player: the chip is gone and the list falls back to «ทั้งหมด»
  await tap(labChip(page));
  assert.equal(await page.locator('.gcardwrap').count(), LABS.length, 'lab filter on again');
  await tap(float);
  await tap(page.locator('[data-testid="god-float-act"]'));
  await tap(page.locator('[data-testid="god-float-act-player"]'));
  await assertNoLab(page, `lab filter then view as player ${width}`);
  assert.equal(await page.locator('[data-chip="all"].on').count(), 1, 'back on «ทั้งหมด»');
  await tap(page.locator('[data-testid="god-float-acting"]'));
  await assertLabs(page, `back after lab filter ${width}`);
  // a god (not super) can only act as a player; acting as god from super god keeps the labs
  await tap(float);
  await tap(page.locator('[data-testid="god-float-act"]'));
  await tap(page.locator('[data-testid="god-float-act-god"]'));
  await assertLabs(page, `super god acting as god ${width}`);
  await tap(page.locator('[data-testid="god-float-acting"]'));
  // nothing acting-related ever reaches the server
  assert.ok(!god.sent.some((r) => /act-?as|acting/i.test(r)), 'no request carries an acting-role marker');
  assert.deepEqual(god.errors, [], 'god: no page errors');
  await god.ctx.close();
  console.log(`ok ${width} god acting as player: labs hidden, count 1/15, float and chip stay, one tap returns, nothing sent`);

  // 4. a plain god sees only «player» as an option
  {
    const g = await open(width, height, 'god');
    await g.page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
    const tp = (loc) => (mobile ? loc.tap() : loc.click());
    await tp(g.page.locator('[data-testid="god-float"]'));
    await tp(g.page.locator('[data-testid="god-float-act"]'));
    assert.equal(await g.page.locator('[data-testid="god-float-act-player"]').count(), 1, 'god: act as player');
    assert.equal(await g.page.locator('[data-testid="god-float-act-god"], [data-testid="god-float-act-super_god"]').count(), 0, 'god: nothing at or above own role');
    await g.ctx.close();
    console.log(`ok ${width} god: only lower roles offered`);
  }
}
await browser.close();
