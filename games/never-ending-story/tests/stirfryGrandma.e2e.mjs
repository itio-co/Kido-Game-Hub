// Stir-Fry with Grandma 0.4.2 (GDP-0006 lab): score summary popup first, pass bar 2 stars (t1112u); how-to intro (no story, no hint button), a full round on Playwright's fake clock
// with a bot on the beat, Grandma's rim tap and the recipe card with the engine's stars, «ปิด» rightmost and never under the
// GOD bubble, the first-clear page, and the best stars on the difficulty button afterwards. Lab list shot from the practice list.
// 412x915 (touch, easy) and 1280x800 (mouse, hard). /api is mocked as GOD; nothing reaches a real server.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4767/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-stirfry-with-grandma node tests/stirfryGrandma.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4767/';
const SHOTS = process.env.SHOTS ?? '';
const ROOT = new URL('..', import.meta.url);
const stirfryVersion = JSON.parse(readFileSync(new URL('src/modules/stirfry/module.json', ROOT), 'utf8')).version;
const BASE_BEAT = JSON.parse(readFileSync(new URL('src/modules/stirfry/ruleset.json', ROOT), 'utf8'))[stirfryVersion].params.beatMs;
const rhythmRules = JSON.parse(readFileSync(new URL('src/modules/rhythm/ruleset.json', ROOT), 'utf8'));
const TUNING = rhythmRules[JSON.parse(readFileSync(new URL('src/modules/rhythm/module.json', ROOT), 'utf8')).version].tuning;
const beatOf = (d) => Math.round(BASE_BEAT * TUNING[d].beat);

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
const overlap = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

async function run(width, height, { touch, difficulty, idle = false }) {
  const vp = `${width}x${height}`;
  const tag = idle ? `${vp}-idle` : vp;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch, serviceWorkers: 'block', locale: 'th-TH' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/god/me')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use'] }) });
    return route.abort();
  });
  await page.addInitScript(([s]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.98, y: 0.82 }));
    sessionStorage.setItem('seeded', '1');
  }, [seed]);
  const shot = async (name) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, `${tag}-${name}.png`) });
  };
  const press = (loc) => (touch ? loc.tap({ timeout: 5000 }) : loc.click({ timeout: 5000 }));

  await page.clock.install();
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  const tickUntil = async (loc, label, ms = 30000) => {
    for (let spent = 0; spent < ms; spent += 100) {
      if (await loc.count()) return;
      await page.clock.runFor(100);
    }
    assert.fail(`${vp}: timed out waiting for ${label}`);
  };
  await tickUntil(page.locator('[data-testid="god-float"]'), 'GOD bubble');
  await tickUntil(page.locator('.pgrid'), 'practice list');
  await page.clock.runFor(800);
  // Lab list: the practice list as GOD (lab:view) shows the Lab card with its LAB badge.
  const labCard = page.locator('.gcardwrap[data-game="stirfry-grandma"]');
  assert.equal(await labCard.count(), 1, `${vp}: stirfry-grandma card in the practice list`);
  await shot('lab-list');

  await page.evaluate(() => { window.location.hash = '#/play/stirfry-grandma'; });
  const intro = page.locator('[data-testid="sfg-intro"]');
  await tickUntil(intro, 'how-to intro');
  await page.clock.runFor(400);
  // Intro: how-to only (three lines), no story bubble, no hint button anywhere, best stars empty on every difficulty.
  assert.equal(await page.locator('[data-testid="sfg-howto"] li').count(), 3, `${vp}: three how-to lines`);
  assert.equal(await page.locator('.sfg-bubble').count(), 0, `${vp}: no story bubble in the lab intro`);
  assert.equal(await page.locator('[data-testid="sfg-hint"], [data-testid$="-hint"]').count(), 0, `${vp}: no hint button (the engine has no hints)`);
  for (const d of ['easy', 'normal', 'hard']) assert.equal(await page.locator(`.sfg-diff[data-diff="${d}"]`).getAttribute('data-best'), '0', `${vp}: no best yet on ${d}`);
  await shot('01-intro');
  await press(page.locator(`.sfg-diff[data-diff="${difficulty}"]`));
  assert.equal(await page.locator(`.sfg-diff[data-diff="${difficulty}"]`).getAttribute('aria-checked'), 'true', `${vp}: ${difficulty} picked`);
  await shot('02-intro-difficulty');

  await press(page.locator('[data-testid="sfg-accept"]'));
  const stage = page.locator('[data-testid="sfg-stage"]');
  await tickUntil(page.locator('[data-testid="mgc-countdown"]'), 'start countdown');
  await page.clock.runFor(4000);
  await tickUntil(page.locator('[data-testid="sfg-stage"][data-phase="play"] .wok'), 'rhythm round');
  await page.clock.runFor(200);
  await shot('03-play-start');

  // Bot: stir on every beat; when the ingredient ring is open the same tap mashes (18 taps, 130 ms apart).
  const BEAT = beatOf(difficulty);
  const wok = page.locator('.wok');
  let beats = 0;
  let mashShot = false;
  let midShot = false;
  while ((await stage.getAttribute('data-phase')) === 'play' && beats < 200) {
    await page.clock.runFor(BEAT);
    if ((await stage.getAttribute('data-phase')) !== 'play') break;
    if (idle) { beats += 1; continue; } // no input at all: the chart still ends and still counts as a finish
    if (await page.locator('[data-testid="rhythm-mash"]').count()) {
      for (let i = 0; i < 18 && (await page.locator('[data-testid="rhythm-mash"]').count()); i++) {
        await wok.dispatchEvent('click');
        await page.clock.runFor(130);
        if (i === 6 && !mashShot) { await shot('05-mash'); mashShot = true; }
      }
      beats += 3;
      continue;
    }
    await wok.dispatchEvent('click');
    beats += 1;
    if (beats >= 12 && !midShot) { await shot('04-mid-stir'); midShot = true; }
  }
  // 0.4.2 (t1112u): the score summary popup comes first. Lab pass bar = 2 stars; below it is not a win.
  const summary = page.locator('[data-testid="sfg-summary"]');
  await tickUntil(summary, 'score summary popup', 20000);
  await page.clock.runFor(300);
  assert.equal(await stage.getAttribute('data-phase'), 'summary', vp + ': summary before anything else');
  assert.match(await page.locator('[data-testid="sfg-summary-need"]').innerText(), /2 ดาว/, vp + ': pass bar shown');
  const sumScore = Number(await page.locator('[data-testid="sfg-summary-score"]').innerText());
  const sumStars = Number(await page.locator('[data-testid="sfg-summary-stars"]').getAttribute('data-stars'));
  const pass = (await summary.getAttribute('data-pass')) === '1';
  assert.equal(pass, sumStars >= 2, vp + ': pass iff 2+ stars (' + sumStars + ', ' + sumScore + ')');
  if (!pass) {
    await shot('06-summary-fail');
    assert.equal(await page.locator('[data-testid="sfg-retry"]').count(), 1, vp + ': fail offers เล่นอีกครั้ง');
    assert.equal(await page.locator('[data-testid="sfg-continue"], [data-testid="sfg-card"]').count(), 0, vp + ': fail never reaches the recipe card');
    const ach = await page.evaluate(() => JSON.parse(localStorage.getItem('nesg.player.v1')).flow.achievements ?? []);
    assert.ok(!ach.includes('first-clear:stirfry-grandma'), vp + ': no first clear below the bar');
    assert.equal(await page.evaluate(() => localStorage.getItem('nesg.stirfry-grandma.lab.v1.bests')), null, vp + ': no best stars below the bar');
    await press(page.locator('[data-testid="sfg-retry"]'));
    await tickUntil(page.locator('[data-testid="mgc-countdown"]'), 'retry countdown');
    assert.deepEqual(errors, [], vp + ' fail: page errors');
    await ctx.close();
    return { vp: tag, difficulty, stars: sumStars, beats, pass };
  }
  await shot('06-summary-pass');
  await press(page.locator('[data-testid="sfg-continue"]'));
  // Grandma taps the rim, then the card flips.
  await tickUntil(page.locator('[data-testid="sfg-stage"][data-phase="rim"], [data-testid="sfg-stage"][data-phase="reveal"]'), 'rim tap', 20000);
  if ((await stage.getAttribute('data-phase')) === 'rim') { await page.clock.runFor(450); await shot('06-rim'); }
  await tickUntil(page.locator('[data-testid="sfg-card"]'), 'recipe card', 20000);
  await page.clock.runFor(900);
  assert.equal(await stage.getAttribute('data-phase'), 'reveal', `${vp}: finishing the chart wins (no fail in the lab theme)`);
  assert.equal(await page.locator('[data-testid="sfg-lose"]').count(), 0, `${vp}: no lose screen`);
  const stars = Number(await page.locator('[data-testid="sfg-stars"]').getAttribute('data-stars'));
  assert.ok(stars >= 1 && stars <= 3, `${vp}: engine stars shown (${stars})`);
  assert.equal(await page.locator('[data-testid="sfg-stars"] .on').count(), stars, `${vp}: ${stars} lit stars`);
  assert.match(await page.locator('[data-testid="sfg-reveal-value"]').innerText(), /ผัดผักบุ้ง/, `${vp}: fixed reveal from the theme`);
  // The card flip is a CSS animation (document timeline), not driven by the fake clock: give it real time to finish.
  await page.waitForTimeout(1000);
  const flip = await page.evaluate(() => document.querySelector('.sfg-flip').getAnimations().map((a) => a.playState));
  assert.ok(flip.every((p) => p === 'finished'), `${vp}: recipe card flipped to its front (${flip})`);
  await shot('07-reveal');

  // «ปิด» is the rightmost button, inside the screen, and the GOD bubble never covers it or «ผัดอีกรอบ», wherever it is parked
  // on the right edge (the float is moved to each height in the page; the 64px bubble keeps its x).
  const geo = await page.evaluate(() => {
    const b = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const float = document.querySelector('[data-testid="god-float"]');
    const out = { close: b(document.querySelector('[data-testid="sfg-close"]')), again: b(document.querySelector('[data-testid="sfg-again"]')), card: b(document.querySelector('[data-testid="sfg-reveal"]')), vw: innerWidth, vh: innerHeight, floats: [], hits: [] };
    const fb = float.getBoundingClientRect();
    const prev = float.style.cssText;
    for (const y of [0.12, 0.35, 0.5, 0.7, 0.82, 0.9, 0.99]) {
      float.style.top = `${Math.min(innerHeight - fb.height, Math.max(0, y * innerHeight - fb.height / 2))}px`;
      float.style.bottom = 'auto';
      out.floats.push({ y, ...b(float) });
      const hit = (el) => { const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!top && (top === el || el.contains(top)); };
      out.hits.push({ y, close: hit(document.querySelector('[data-testid="sfg-close"]')), again: hit(document.querySelector('[data-testid="sfg-again"]')) });
    }
    float.style.cssText = prev;
    out.parked = b(float);
    return out;
  });
  assert.ok(geo.close.l >= geo.again.r - 1, `${vp}: «ปิด» is right of «ผัดอีกรอบ»`);
  assert.ok(geo.close.r <= geo.vw && geo.card.l >= 0, `${vp}: result card inside the screen`);
  // The result card is a LabDialog portalled above the GOD bubble (z-index 220 > 200): wherever the bubble is parked, a tap on
  // «ปิด» / «ผัดอีกรอบ» reaches the button (hit test), even where the rectangles overlap (1280x800 frame).
  for (const f of geo.hits) {
    assert.ok(f.close && f.again, vp + ': GOD bubble at y ' + f.y + ' blocks a result button ' + JSON.stringify(f));
  }

  // First clear: «ปิด» opens the shared first-clear page, continue closes the stage back to the practice list.
  await press(page.locator('[data-testid="sfg-close"]'));
  await tickUntil(page.locator('[data-testid="first-clear-page"]'), 'first-clear page', 5000);
  await page.clock.runFor(600);
  await shot('08-first-clear-unlock');
  await press(page.locator('[data-testid="first-clear-continue"]'));
  await tickUntil(page.locator('.pgrid'), 'practice list after continue', 5000);
  assert.equal(await stage.count(), 0, `${vp}: stage closed`);

  // Back in: the difficulty that was played now shows its best stars (kept apart from the practice board).
  await page.evaluate(() => { window.location.hash = '#/play/stirfry-grandma'; });
  await tickUntil(intro, 'intro again');
  await page.clock.runFor(400);
  assert.equal(await page.locator(`.sfg-diff[data-diff="${difficulty}"]`).getAttribute('data-best'), String(stars), `${vp}: best ${stars} on ${difficulty}`);
  assert.equal(await page.evaluate(() => localStorage.getItem('nesg.stirfry.v1')), null, `${vp}: the practice store is untouched`);
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('nesg.stirfry-grandma.lab.v1.bests') ?? '{}'));
  assert.equal(kept[difficulty]?.bestStars, stars, `${vp}: the lab theme's own best record has the run`);
  await shot('09-intro-best');
  // GOD bubble vs the intro card / start button at the parked position.
  const ig = await page.evaluate(() => {
    const b = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    return { card: b(document.querySelector('[data-testid="sfg-intro"]')), btn: b(document.querySelector('[data-testid="sfg-accept"]')), float: b(document.querySelector('[data-testid="god-float"]')) };
  });
  assert.ok(!overlap(ig.float, ig.card) && !overlap(ig.float, ig.btn), `${vp}: GOD bubble off the intro card`);

  assert.deepEqual(errors, [], `${vp}: page errors`);
  await ctx.close();
  return { vp, difficulty, stars, beats };
}

const results = [];
results.push(await run(412, 915, { touch: true, difficulty: 'easy' }));
results.push(await run(1280, 800, { touch: false, difficulty: 'hard' }));
// Below the bar: a round with no input ends on the summary popup as not passed (1 star), no card, no first clear, retry.
const idleRun = await run(412, 915, { touch: true, difficulty: 'normal', idle: true });
assert.equal(idleRun.pass, false, 'idle run does not pass'); assert.equal(idleRun.stars, 1, 'idle run is 1 star');
results.push(idleRun);
for (const r of results) console.log(r.vp.endsWith("-idle") ? `ok ${r.vp} ${r.difficulty}: no input -> summary popup not passed (${r.stars} star), no recipe card, no first clear, retry` : `ok ${r.vp} ${r.difficulty}: full round (${r.beats} beats) -> recipe card, ${r.stars} stars, close rightmost and clear of the GOD bubble, first-clear page, best stars on the intro`);
await browser.close();
