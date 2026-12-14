// event-02 Case 02 in the browser, API mocked (nothing reaches a server). Phone 412x915.
//  - God with feature:case-02: #/case-02 runs the whole case (minigames skipped with the God skip button), the dial opens only with the
//    round's unit digits, the star socket, drawer and Collect Zodiac Stars x/12; the Assets page lists the 11 Case 02 references
//  - player (no flag): #/case-02 shows no case view
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4173/ SHOTS=/workspace/case02/shots node tests/case02.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const FLAG = 'feature:case-02';
const seed = () => JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 }, caseState: { facts: {} },
  flow: { evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false, difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], achievements: [], nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, screen: 'player-room', history: [], context: 'hub' } },
});
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });
const errors = [];
async function open(god, hash) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/api/health')) return json({ ok: true });
    if (url.pathname.endsWith('/api/god/me')) return god ? json({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'lab:view', FLAG] }) : json({ ok: false, error: 'unauthorized' }, 401);
    return route.abort();
  });
  await page.addInitScript(([s, on, flag]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerToken.v1', 'e2e-fake-bearer-not-real');
    if (on) localStorage.setItem('nesg.godAccess.v1', JSON.stringify({ role: 'god', actions: ['god_pet:use', 'lab:view', flag] }));
    sessionStorage.setItem('seeded', '1');
  }, [seed(), god, FLAG]);
  await page.goto(BASE + hash, { waitUntil: 'domcontentloaded' });
  return { ctx, page };
}
async function shot(page, name) { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, name) }); }
async function tapLines(page) {
  const ln = page.locator('[data-testid="case02-line"]');
  for (let n = 0; n < 6 && (await ln.count()); n++) {
    const li = Number(await ln.getAttribute('data-line')), lc = Number(await ln.getAttribute('data-lines'));
    if (li >= lc - 1) break;
    await ln.click();
    await page.waitForTimeout(80);
  }
}
const step = (page) => page.locator('[data-testid="case02"]').getAttribute('data-step');

let lanternPlayed = false;
let photoShot = false;
let walks = 0, doorWalks = 0, mapWalks = 0;
{ // God run
  const { ctx, page } = await open(true, '#/case-02');
  await page.locator('[data-testid="case02"]').waitFor({ timeout: 20000 });
  const want = { 'disc-front': '01-disc-front', 'disc-back': '02-disc-back', cabinet: '03-cabinet', 'recipe-card': '04-recipe-card', 'porch-mek': '05-lantern-porch', 'memory-1': '06-memory-shadow', 'memory-2': '07-memory', chair: '08-chair', 'star-get': '09-star', 'night-sound': '10-porch-night', photo: '11-photo-clock' };
  for (let i = 0; i < 80; i++) {
    const s = await step(page);
    if (s === 'dial') break;
    await page.waitForTimeout(150);
    if (want[s]) await shot(page, want[s] + '.png');
    const pg = await page.locator('[data-testid="case02"]').getAttribute('data-page');
    await shot(page, 'step-' + String(i).padStart(2, '0') + '-' + s + '-' + pg + '.png');
    const diff = page.locator('[data-testid="case02-diff-easy"]');
    if (await diff.count()) { await diff.click(); continue; }
    // House walk, like Case 01 (t1121u): the room image has door spots; the map button opens Case 01's house map. Room changes
    // swap the scene the way Case 01 does (no 3D, no travel animation).
    const walk = page.locator('[data-testid="case02-walk"]');
    if (await walk.count()) {
      const to = await walk.getAttribute('data-to');
      const from = await walk.getAttribute('data-from');
      assert.equal(await page.locator('[data-testid="case02-next"]').count(), 0, 'no warp button while the scene is in another room');
      await page.locator('[data-testid="case02-room-' + from + '"] img').waitFor({ timeout: 10000 });
      await shot(page, 'walk-' + walks + '-room-' + from + '.png');
      const tap = async (room) => {
        const stage = page.locator('.c2-stage');
        const ids = ((await stage.getAttribute('data-spots')) || '').split(',');
        const k = ids.indexOf(room);
        if (k < 0) return false;
        await stage.locator('circle.hit').nth(k).click();
        return true;
      };
      if (from === 'study' && !photoShot) {
        photoShot = true;
        await tap('photo');
        await page.locator('[data-testid="case02-walk-photo"]').waitFor({ timeout: 5000 });
        await page.waitForTimeout(300);
        await shot(page, 'study-photo-tap.png');
        await page.locator('[data-testid="case02-walk-photo-close"]').click();
        await page.locator('[data-testid="case02-walk-photo"]').waitFor({ state: 'detached' });
      }
      let byDoor = false;
      for (let hop = 0; hop < 4 && (await walk.count()); hop++) {
        if (await tap(to)) { byDoor = true; break; }
        // no door to the target here: open the house map, pick the floor, tap the room (Case 01 map)
        await page.locator('[data-testid="case02-map-toggle"]').click();
        await page.locator('[data-testid="case02-housemap"]').waitFor();
        const fl = ['study', 'mek', 'deck'].includes(to) ? 2 : 1;
        await page.locator('[data-testid="map-floor-' + fl + '"]').click();
        await shot(page, 'walk-' + walks + '-map-' + to + '.png');
        assert.equal(((await page.locator('.c2-stage').getAttribute('data-spots')) || '').split(',').includes(to), true, 'map spot for ' + to);
        if (fl === 1) assert.equal(((await page.locator('.c2-stage').getAttribute('data-spots')) || '').includes('grandma'), true, 'grandma room shown (locked)');
        byDoor = false;
        await tap(to);
        break;
      }
      if (byDoor) doorWalks += 1; else mapWalks += 1;
      await walk.waitFor({ state: 'detached', timeout: 10000 });
      const sv = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith('nesg.case02.v1')))));
      assert.equal(sv.room, to, 'arrived room saved');
      walks += 1;
      continue;
    }
    await tapLines(page);
    if (s === 'recipe-card') { await page.locator('[data-testid="case02-next"]').click(); continue; }
    if (s === 'lantern' && !lanternPlayed) {
      // Play Lantern Shadow for real: the zodiac shadow must read on the wall, the win screen stays up, closing it moves the case on.
      lanternPlayed = true;
      await page.locator('[data-testid="ls-accept"]').click();
      const wick = page.locator('[data-testid="ls-wick"]');
      if (await wick.count()) await wick.click().catch(() => {});
      const plates = page.locator('[data-testid="ls-plate"]');
      await plates.first().waitFor({ timeout: 10000 });
      assert.equal(await plates.count(), 3, 'Lantern Shadow in Case 02 uses 3 plates');
      await shot(page, 'lantern-play-3plates.png');
      for (let k = 0; k < (await plates.count()); k++) {
        for (let n = 0; n < 26; n++) {
          if ((await page.locator('[data-testid="ls-stage"]').getAttribute('data-phase')) !== 'play') break;
          const a = Number(await plates.nth(k).getAttribute('data-angle'));
          if (a === 0) break;
          const box = await plates.nth(k).boundingBox();
          await page.mouse.click(box.x + box.width / 2, a > 0 ? box.y + box.height * 0.22 : box.y + box.height * 0.78);
          await page.waitForTimeout(160);
        }
      }
      await page.locator('[data-testid="ls-reveal"]').waitFor({ timeout: 10000 });
      assert.equal(await step(page), 'lantern', 'win screen stays up inside the case');
      assert.match(await page.locator('[data-testid="ls-stage"]').getAttribute('data-puzzle'), /^z-/, 'zodiac figure');
      await page.waitForTimeout(2500);
      await shot(page, 'lantern-solved.png');
      // Same moment with the win card hidden for the screenshot only, so the solved zodiac shadow on the wall shows.
      await page.addStyleTag({ content: '[data-testid="ls-reveal"]{visibility:hidden}' }).then(async (h) => { await shot(page, 'lantern-solved-wall.png'); await h.evaluate((el) => el.remove()); });
      const fc = page.locator('[data-testid="first-clear-title"]');
      await page.locator('[data-testid="ls-close"]').click();
      if (await fc.count()) await page.locator('[data-testid="first-clear-continue"], .first-clear button').first().click().catch(() => {});
      const saveP = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith('nesg.player.v1')))));
      assert.ok((saveP.flow.achievements ?? []).includes('first-clear:lantern-shadow'), 'Lantern Shadow first clear recorded from the case');
      continue;
    }
    const skip = page.locator('[data-testid="case02-skip"]');
    if (await skip.count()) { await page.waitForTimeout(600); await shot(page, 'game-' + s + '.png'); await skip.dispatchEvent('click'); } else { await tapLines(page); await page.locator('[data-testid="case02-next"]').click(); }
  }
  assert.equal(await step(page), 'dial', 'reached the dial');
  assert.ok(walks >= 6 && doorWalks >= 1 && mapWalks >= 1, 'walked between rooms (' + walks + ' walks: ' + doorWalks + ' by door, ' + mapWalks + ' by map)');
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith('nesg.case02.v1')))));
  const digits = [save.round.page, save.round.zodiac, save.round.hour].map((v) => v % 10);
  await page.locator('[data-testid="case02-tracker-btn"]').click();
  await shot(page, '12-tracker.png');
  await page.locator('[data-testid="case02-tracker-btn"]').click();
  // wrong code first
  const wrong = digits.map((d) => (d + 1) % 10);
  for (let w = 0; w < 3; w++) for (let k = 0; k < wrong[w]; k++) await page.locator('.wheel').nth(w).locator('button').first().click();
  await page.locator('[data-testid="case02-dial-try"]').click();
  assert.equal(await step(page), 'dial', 'wrong code keeps the drawer shut');
  for (let w = 0; w < 3; w++) await page.locator('.wheel').nth(w).locator('button').nth(1).click();
  for (let w = 0; w < 3; w++) assert.equal(await page.locator('[data-testid="case02-wheel-' + w + '"]').innerText(), String(digits[w]));
  await shot(page, '13-dial.png');
  await page.locator('[data-testid="case02-dial-try"]').click();
  assert.equal(await step(page), 'socket');
  await page.locator('[data-testid="case02-socket"]').click();
  await shot(page, '14-drawer-open.png');
  await tapLines(page);
  await page.locator('[data-testid="case02-next"]').click();
  const coll = await page.locator('[data-testid="case02-collection"]').innerText();
  assert.match(coll, /1\/12/, 'one star collected');
  await shot(page, '15-collection.png');
  await page.locator('[data-testid="case02-finish"]').click();
  // t1117u: event picker before finishing replay shows Case 02 as solved; seed a fresh run for the "before" state below.
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.endsWith('nesg.player.v1')); const p = JSON.parse(localStorage.getItem(k)); p.flow.cleared = true; p.flow.caseDone = true; p.flow.nav = { ...p.flow.nav, screen: 'event-select', history: [], context: 'hub' }; localStorage.setItem(k, JSON.stringify(p)); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.evcard').first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(800);
  const pick = (await page.locator('.evcard').allInnerTexts()).map((x) => x.replace(/\s+/g, ' '));
  assert.equal(pick.length, 3, 'picker lists three event cards');
  assert.match(pick[1], /ไขแล้ว · เล่นซ้ำได้/, 'finished Case 02 shows solved · replay: ' + pick[1]);
  assert.match(pick[2], /\?\?\?/, 'the card after Case 02 stays ??? (case 03 not revealed): ' + pick[2]);
  assert.doesNotMatch(pick[2], /ตลาดน้ำ/, 'case 03 title stays hidden');
  assert.doesNotMatch(pick[2], /ปลดล็อกเมื่อจบคดี 02/, 'finishing Case 02 counts as จบคดี 02 for the next card: ' + pick[2]);
  await shot(page, '17-picker-after-case02.png');
  await page.goto(BASE + '#/case-02', { waitUntil: 'domcontentloaded' });
  // replay: opening the finished case again (the solved card is replayable) starts a fresh run and keeps cleared + stars
  await page.locator('.evcard').nth(1).dispatchEvent('click');
  await page.locator('[data-testid="case02"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(800);
  assert.ok(await page.locator('[data-testid="case02-diff-medium"]').count(), 'replay starts a new run from the opening (difficulty card)');
  const save2 = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith('nesg.case02.v1')))));
  assert.equal(save2.stars.length, 1); assert.equal(save2.cleared, 1);
  // Assets page
  await page.goto(BASE + '#/assets?q=Case%2002', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  const body = await page.locator('body').innerText();
  assert.ok((body.match(/Case 02 · /g) ?? []).length >= 11, 'assets page lists the 11 Case 02 references');
  await shot(page, '16-assets.png');
  await ctx.close();
}
{ // player: no flag
  const { ctx, page } = await open(false, '#/case-02');
  await page.waitForTimeout(4000);
  assert.equal(await page.locator('[data-testid="case02"]').count(), 0, 'players do not get the case view');
  await ctx.close();
}
await browser.close();
assert.deepEqual(errors.filter((e) => !/Failed to fetch|NetworkError|aborted/i.test(e)), [], 'no page errors');
console.log('case02 e2e: ok');
