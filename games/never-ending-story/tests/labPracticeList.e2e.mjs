// Practice list x Lab games x "Act as another role". /api is mocked; nothing here reaches a real server.
//  - a normal player: no Lab card, no LAB badge, count «1/15» (Lab games are not counted);
//  - GOD: the five GOD-only lab games show with a LAB badge and open and play, count «9/20»;
//  - GOD acting as a player (GOD float menu, view-only): the Lab cards are gone, count back to «1/15», the float stays
//    with an «acting as» chip, a #/play/<lab> deep link is refused, and no request carries any acting-role marker;
//  - tapping the chip returns to the real role and the Lab cards are back.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4611/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-lab-practice-list node tests/labPracticeList.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4611/';
const SHOTS = process.env.SHOTS ?? '';
const LABS = [
  { id: 'stirfry-grandma', pre: 'sfg', invite: 'sfg-invite' },
  { id: 'connecting-star', pre: 'cs', invite: 'cs-intro' },
  { id: 'lantern-shadow', pre: 'ls', invite: 'ls-intro' },
  { id: 'river-crossing', pre: 'rc', invite: 'rc-intro' },
  { id: 'knot-untangle', pre: 'ku', invite: 'ku-intro' },
];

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
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role, via: 'token', actions: ['god_pet:use', 'inspect:use', 'admin:access'] }) });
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

const count = async (page) => (await page.locator('.punlock').innerText()).match(/(\d+)\/(\d+)/).slice(1, 3).join('/');
const card = (page, id) => page.locator(`.gcardwrap[data-game="${id}"]`);
async function assertNoLab(page, label) {
  for (const l of LABS) assert.equal(await card(page, l.id).count(), 0, `${label}: no ${l.id} card`);
  assert.equal(await page.locator('[data-testid="gcard-lab"]').count(), 0, `${label}: no LAB badge`);
  assert.equal(await count(page), '1/15', `${label}: count excludes the lab games`);
}
async function assertLabs(page, label) {
  for (const l of LABS) {
    assert.equal(await card(page, l.id).count(), 1, `${label}: ${l.id} card`);
    assert.equal(await card(page, l.id).locator('[data-testid="gcard-lab"]').innerText(), 'LAB', `${label}: ${l.id} LAB badge`);
    assert.equal(await card(page, l.id).locator('.gic').innerText() !== '🔒', true, `${label}: ${l.id} is not locked`);
  }
  assert.equal(await page.locator('[data-testid="gcard-lab"]').count(), LABS.length, `${label}: exactly the lab cards carry LAB`);
  assert.equal(await count(page), '9/20', `${label}: count includes the lab games and the four hub games`);
}

for (const [width, height] of [[412, 915], [1280, 800]]) {
  const mobile = width < 700;
  const tap = (loc) => (mobile ? loc.tap() : loc.click());

  // 1. normal player
  {
    const s = await open(width, height, null);
    await s.page.waitForTimeout(1500);
    await assertNoLab(s.page, `player ${width}`);
    assert.equal(await s.page.locator('[data-testid="god-float"]').count(), 0, 'player: no GOD float');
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
  await assertLabs(page, `god ${width}`);
  await god.shot('god-real-list');
  for (const lab of LABS) {
    const gc = card(page, lab.id).locator('.gcard');
    await gc.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await tap(gc);
    await page.locator(`[data-testid="${lab.invite}"]`).waitFor({ timeout: 20000 });
    assert.equal(await page.locator('[data-testid="lab-badge"]').textContent(), 'LAB', `${lab.id}: lab header badge`);
    await tap(page.locator(`[data-testid="${lab.pre}-accept"]`));
    if (lab.id === 'lantern-shadow') await tap(page.locator('[data-testid="ls-wick"]')); // light the lantern first
    await page.locator(`[data-testid="${lab.pre}-stage"][data-phase="play"]`).waitFor({ timeout: 8000 });
    if (lab.id === 'stirfry-grandma' || lab.id === 'connecting-star') await god.shot(`god-play-${lab.id}`);
    await tap(page.locator('[data-testid="lab-close"]').first());
    await page.locator('.pgrid').waitFor({ timeout: 5000 });
    await assertLabs(page, `god ${width} after ${lab.id}`);
  }
  console.log(`ok ${width} god: five lab cards with LAB, each opens and plays, count 9/20`);

  // 3. GOD acts as a player: view only, float stays, chip shown
  const float = page.locator('[data-testid="god-float"]');
  await tap(float);
  assert.equal(await page.locator('[data-testid="god-float-act-god"]').count(), 1, 'a super god may act as god');
  assert.equal(await page.locator('[data-testid="god-float-act-super_god"]').count(), 0, 'never offered the real role or higher');
  await god.shot('god-menu');
  await tap(page.locator('[data-testid="god-float-act-player"]'));
  await assertNoLab(page, `acting as player ${width}`);
  await float.waitFor({ state: 'visible' });
  const chip = page.locator('[data-testid="god-float-acting"]');
  await chip.waitFor({ state: 'visible' });
  assert.match(await chip.innerText(), /ผู้เล่น/, 'chip names the acting role');
  const box = await chip.boundingBox();
  assert.ok(box && box.x >= 0 && box.x + box.width <= width, 'chip stays inside the screen');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('nesg.god.actAs.v1')), 'player', 'kept in the session only');
  assert.equal(await page.evaluate(() => localStorage.getItem('nesg.god.actAs.v1')), null, 'never in local storage');
  await god.shot('god-acting-player-list');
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
  // a god (not super) can only act as a player; acting as god from super god keeps the labs
  await tap(float);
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
    assert.equal(await g.page.locator('[data-testid="god-float-act-player"]').count(), 1, 'god: act as player');
    assert.equal(await g.page.locator('[data-testid="god-float-act-god"], [data-testid="god-float-act-super_god"]').count(), 0, 'god: nothing at or above own role');
    await g.ctx.close();
    console.log(`ok ${width} god: only lower roles offered`);
  }
}
await browser.close();
