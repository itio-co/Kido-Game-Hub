// Lantern Shadow win flash (story nes-shadow-lamp-win-flash): on a solve the lamp light flashes and the finished
// shadow glows before the win dialog; a tap skips; reduced motion fades instead. /api is mocked. 412x915.
//   BASE=http://127.0.0.1:4392/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-shots-shadow-win-flash node tests/lanternShadowWinFlash.e2e.mjs
// Lantern Shadow lab (GDP-0005): GOD opens it from the GOD float Lab menu, lights the lantern and clears a shadow;
// the first clear grants first-clear:lantern-shadow and shows the shared achievement page. /api is mocked.
// 412x915 (touch) and 1280x800. Not in `npm test` (needs a browser and a static or Vite server):
//   BASE=http://127.0.0.1:4392/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-lantern-shadow node tests/lanternShadow.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const seed = JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
    difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
    nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, screen: 'player-room', history: [], context: 'hub' },
  },
});

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });



/**
 * Solve, then watch the win flash frame by frame: the flash must be showing (lamp beam + glowing shadow, no dialog),
 * and the dialog must come after it (about 1.6 s later). Returns timings.
 */
async function winAndWatch(page, plates, solveByWheels, shot, name, { skip = false, reduced = false } = {}) {
  await solveByWheels();
  const stage = page.locator('[data-testid="ls-stage"]');
  await stage.and(page.locator('[data-phase="reveal"]')).waitFor({ timeout: 5000 });
  // in-page clock: screenshot time does not count toward the flash duration
  await page.evaluate(() => {
    const st = document.querySelector('[data-testid="ls-stage"]');
    window.__flashT0 = performance.now();
    window.__dialogAt = null;
    new MutationObserver(() => {
      if (window.__dialogAt === null && document.querySelector('[data-testid="ls-reveal"]')) window.__dialogAt = performance.now() - window.__flashT0;
    }).observe(document.body, { childList: true, subtree: true });
    void st;
  });
  const flashAttr = await stage.getAttribute('data-flash');
  assert.equal(flashAttr, reduced ? 'reduced' : 'on', `${name}: win flash is playing right after the solve (${flashAttr})`);
  assert.equal(await page.locator('[data-testid="ls-reveal"]').count(), 0, `${name}: win dialog is not up during the flash`);
  assert.equal(await page.locator('[data-testid="ls-flash-beam"]').count(), 1, `${name}: lamp light beam shows during the flash`);
  await shot('flash-start');
  if (skip) {
    await page.waitForTimeout(250);
    await page.locator('[data-testid="ls-flash-skip"]').click({ force: true });
    await page.locator('[data-testid="ls-reveal"]').waitFor({ timeout: 2000 });
    const dt = Math.round(await page.evaluate(() => window.__dialogAt ?? performance.now() - window.__flashT0));
    assert.ok(dt < 1200, `${name}: tap skips the flash (${dt} ms)`);
    assert.equal(await stage.getAttribute('data-flash'), 'off');
    await shot('skip-dialog');
    return dt;
  }
  await page.waitForTimeout(reduced ? 900 : 300);
  await shot('flash-mid');
  // spots glow warm while flashing
  const glow = await page.locator('[data-testid="ls-spot"]').first().evaluate((el) => getComputedStyle(el).filter);
  assert.match(glow, /drop-shadow/, `${name}: finished shadow glows during the flash (${glow})`);
  await page.waitForTimeout(reduced ? 250 : 750);
  // screenshots are slow on a busy box: only assert if the in-page clock says the flash should still be running
  if ((await page.evaluate(() => performance.now() - window.__flashT0)) < 1400)
    assert.equal(await page.locator('[data-testid="ls-reveal"]').count(), 0, `${name}: dialog still waits while the shadow is shown`);
  await shot('glow');
  await page.locator('[data-testid="ls-reveal"]').waitFor({ timeout: 3000 });
  const dt = Math.round(await page.evaluate(() => window.__dialogAt));
  assert.ok(dt >= 1300 && dt < 2600, `${name}: dialog opens after the flash (${dt} ms)`);
  assert.equal(await stage.getAttribute('data-flash'), 'off');
  assert.equal(await page.locator('[data-testid="ls-flash-beam"]').count(), 0, `${name}: flash beam gone once the dialog is up`);
  await shot('dialog');
  return dt;
}

async function run(name, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', locale: 'th-TH', reducedMotion: opts.reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/god/me')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use'] }) });
    return route.abort();
  });
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.04, y: 0.9 }));
    sessionStorage.setItem('seeded', '1');
  }, seed);
  let n = 0;
  const shot = async (label) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, `${name}-${String(++n).padStart(2, '0')}-${label}.png`) });
  };
  const plates = page.locator('[data-testid="ls-plate"]');
  const angle = async (k) => Number(await plates.nth(k).getAttribute('data-angle'));
  /** Turn every plate home by tapping the upper or lower half of its wheel. */
  const solveByWheels = async () => {
    const count = await plates.count();
    for (let k = 0; k < count; k++) {
      if ((await page.locator('[data-testid="ls-stage"]').getAttribute('data-phase')) !== 'play') break;
      if ((await plates.nth(k).getAttribute('data-locked')) === 'true') continue;
      for (let i = 0; i < 26; i++) {
        if ((await page.locator('[data-testid="ls-stage"]').getAttribute('data-phase')) !== 'play') break;
        const a = await angle(k);
        if (a === 0) break;
        const box = await plates.nth(k).boundingBox();
        assert.ok(box, `plate ${k} wheel`);
        const x = box.x + box.width / 2;
        const y = a > 0 ? box.y + box.height * 0.22 : box.y + box.height * 0.78;
        await page.mouse.click(x, y);
        await page.waitForTimeout(160);
      }
    }
  };


  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  await page.evaluate(() => { window.location.hash = '#/play/lantern-shadow'; });
  await page.locator('[data-testid="ls-intro"]').waitFor({ timeout: 20000 });
  await page.locator('[data-testid="ls-accept"]').click();
  await page.locator('[data-testid="ls-wick"]').click();
  await page.locator('[data-testid="ls-stage"][data-phase="play"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="ls-stage"]').getAttribute('data-flash'), 'off', 'no flash while playing');
  await shot('before-win');
  const dt = await winAndWatch(page, plates, solveByWheels, shot, name, opts);
  assert.match(await page.locator('[data-testid="ls-reveal"]').innerText(), /เงาเป็นรูปหัวใจแล้ว!/);
  // next shadow: the flash plays again and a tap skips it
  await page.locator('[data-testid="ls-again"]').click();
  const fc = page.locator('[data-testid="first-clear-page"]');
  if (await fc.count()) await page.locator('[data-testid="first-clear-continue"]').click();
  await page.waitForTimeout(300);
  if (await fc.count()) await page.locator('[data-testid="first-clear-continue"]').click();
  await page.locator('[data-testid="ls-wick"]').click();
  await page.locator('[data-testid="ls-stage"][data-phase="play"][data-puzzle="d7"]').waitFor({ timeout: 5000 });
  const dt2 = await winAndWatch(page, plates, solveByWheels, shot, name, { ...opts, skip: true });
  assert.deepEqual(errors, [], 'no page errors');
  console.log(`ok ${name}: flash before dialog (${dt} ms), tap skip (${dt2} ms)`);
  await ctx.close();
}

await run('flash');
await run('reduced', { reduced: true });
await browser.close();
console.log('ok lanternShadow win flash e2e');
