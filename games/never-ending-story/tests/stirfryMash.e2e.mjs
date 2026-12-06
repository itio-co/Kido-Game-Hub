// Stir-Fry with Grandma 0.2.0: one input, the ingredient mash ring, the play helper and the rhythm sounds.
// 412x915 (touch) and 1280x800, /api mocked, played through from the God lab. Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4602/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-stirfry-mash VIDEO=/workspace/nes-stirfry-mash node tests/stirfryMash.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const VIDEO = process.env.VIDEO ?? '';

const saveWith = (soundEnabled) => JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
    difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
    nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, screen: 'player-room', history: [], context: 'hub' },
  },
});

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const press = (loc, touch) => (touch ? loc.tap({ timeout: 5000 }) : loc.click({ timeout: 5000 }));

async function open(width, height, { sound, touch, video }) {
  const opts = { viewport: { width, height }, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch, serviceWorkers: 'block', locale: 'th-TH' };
  if (video && VIDEO) opts.recordVideo = { dir: VIDEO, size: { width, height } };
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/god/me')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use'] }) });
    return route.abort();
  });
  await page.addInitScript(([s]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.02, y: 0.0 }));
    sessionStorage.setItem('seeded', '1');
    // Count synthesised voices so the test can tell sound from silence without audio hardware.
    window.__audio = { osc: 0, noise: 0 };
    const AC = window.AudioContext;
    if (AC) {
      const o = AC.prototype.createOscillator;
      AC.prototype.createOscillator = function () { window.__audio.osc++; return o.call(this); };
      const b = AC.prototype.createBufferSource;
      AC.prototype.createBufferSource = function () { window.__audio.noise++; return b.call(this); };
    }
  }, [saveWith(sound)]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  const float = page.locator('[data-testid="god-float"]');
  await float.waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  // No Lab button (policy 1.0.0): a role with lab:view opens the Lab game from the practice list, here by its #/play route.
  await page.evaluate(() => { window.location.hash = '#/play/stirfry-grandma'; });
  await page.locator('[data-testid="sfg-intro"]').waitFor({ timeout: 20000 });
  return { ctx, page };
}

const tapAt = async (page, touch, x, y) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
const num = (s) => Number(s);

/** Asset rim of the 640² wok photo, as fractions of the image. */
const WOK_RIM = { cx: 322 / 640, cy: 304 / 640, r: 276 / 640 };

/** Expected rim in viewport pixels, mapped through the rendered wok image (object-fit: cover). */
async function expectedRim(page) {
  return page.evaluate((rim) => {
    const wok = document.querySelector('[data-testid="rhythm-wok"]') || document.querySelector('.sf .wok');
    const img = wok.querySelector('[data-testid="wok-pan"] img.on') || wok.querySelector('[data-testid="wok-pan"] img');
    const wr = wok.getBoundingClientRect();
    const natW = img.naturalWidth || 640;
    const natH = img.naturalHeight || 640;
    const scale = Math.max(wr.width / natW, wr.height / natH);
    const dispW = natW * scale;
    const dispH = natH * scale;
    const ox = wr.left + (wr.width - dispW) / 2;
    const oy = wr.top + (wr.height - dispH) / 2;
    return { cx: ox + rim.cx * dispW, cy: oy + rim.cy * dispH, r: rim.r * natW * scale };
  }, WOK_RIM);
}

/** Mid-stroke of the orange hit-zone ring. */
async function hitZone(page) {
  return page.evaluate(() => {
    const z = document.querySelector('[data-testid="rhythm-hit-zone"]');
    const b = z.getBoundingClientRect();
    const stroke = parseFloat(getComputedStyle(z).borderTopWidth) || 0;
    return { cx: b.left + b.width / 2, cy: b.top + b.height / 2, r: b.width / 2 - stroke / 2 };
  });
}

async function assertRimAlign(page, label) {
  const exp = await expectedRim(page);
  const hit = await hitZone(page);
  const dc = Math.hypot(hit.cx - exp.cx, hit.cy - exp.cy);
  const dr = Math.abs(hit.r - exp.r);
  assert.ok(dc <= 2, `${label}: hit-zone centre is ${dc.toFixed(2)}px from the wok centre (need ≤ 2)`);
  assert.ok(dr <= 3, `${label}: hit-zone radius is ${dr.toFixed(2)}px from the rim (need ≤ 3; hit ${hit.r.toFixed(1)} vs rim ${exp.r.toFixed(1)})`);
  const rings = await page.evaluate(() => [...document.querySelectorAll('[data-testid="rhythm-approach"]')].map((el) => {
    const b = el.getBoundingClientRect();
    return { cx: b.left + b.width / 2, cy: b.top + b.height / 2 };
  }));
  for (const [i, ring] of rings.entries()) {
    const d = Math.hypot(ring.cx - hit.cx, ring.cy - hit.cy);
    assert.ok(d <= 2, `${label}: approach ring ${i} centre is ${d.toFixed(2)}px off the hit-zone centre`);
  }
  return { exp, hit };
}

async function run(width, height, { touch, video = false }) {
  const name = `${width}x${height}`;
  const { ctx, page } = await open(width, height, { sound: true, touch, video });
  const shot = async (label) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, `after-${name}-${label}.png`) });
  };
  await shot('intro');
  await press(page.locator('[data-testid="sfg-accept"]'), touch);
  await page.locator('[data-testid="mgc-countdown"]').waitFor({ timeout: 10000 });
  await page.locator('[data-testid="mgc-countdown"]').waitFor({ state: 'detached', timeout: 15000 });
  await page.locator('[data-testid="rhythm-play"]').waitFor({ timeout: 10000 });

  // One input: no stir / add-ingredient button pair, a play helper instead, a single wok target.
  assert.equal(await page.locator('.sf .controls').count(), 0, `${name}: the two-button row is gone`);
  assert.equal(await page.locator('.sf button.stir, .sf button.ing').count(), 0, `${name}: no separate stir / ingredient button`);
  assert.equal(await page.locator('.sf .play button').count(), 1, `${name}: exactly one tap button (the wok)`);
  const assist = page.locator('[data-testid="rhythm-assist"]');
  assert.equal(await assist.locator('.chip').count(), 2, `${name}: play helper has the two steps`);
  assert.equal(await assist.getAttribute('data-phase'), 'stir', `${name}: starts in stir`);
  assert.equal(await page.locator('[data-testid="rhythm-mash"]').count(), 0, `${name}: no mash readout before the first cue`);
  await assertRimAlign(page, `${name} before mash`);
  // A ring that has crossed the wok rim fades instead of popping off.
  await page.waitForFunction(() => !!document.querySelector('[data-testid="rhythm-approach"][data-past="1"]'), { timeout: 8000 });
  const faded = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="rhythm-approach"][data-past="1"]');
    return { p: Number(el.dataset.p), op: parseFloat(getComputedStyle(el).opacity) };
  });
  assert.ok(faded.p > 1 && faded.op < 1 && faded.op > 0, `${name}: a ring past the rim is fading (p=${faded.p}, op=${faded.op})`);

  // A tap anywhere (here the assist bar, not the wok) stirs and is judged.
  const box = await assist.boundingBox();
  await tapAt(page, touch, box.x + box.width / 2, box.y + box.height / 2);
  const judged = await page.locator('[data-testid="rhythm-judgement"]').getAttribute('data-judgement');
  assert.ok(['perfect', 'good', 'miss'].includes(judged), `${name}: a stir tap anywhere is judged (${judged})`);

  const gains = [];
  const rings = [5, 10, 20];
  for (const [i, taps] of rings.entries()) {
    const ring = page.locator('[data-testid="rhythm-mash"]');
    await ring.waitFor({ timeout: 15000 });
    assert.equal(await assist.getAttribute('data-phase'), 'mash', `${name} ring ${i + 1}: helper says mash`);
    const cue = await page.locator('.prompt').innerText();
    assert.ok(cue.includes('กดรัว'), `${name} ring ${i + 1}: cue text "${cue}"`);
    if (i === 0) {
      await page.locator('[data-testid="rhythm-mash-band"]').waitFor({ timeout: 2000 });
      await assertRimAlign(page, `${name} during mash`);
      const look = await page.evaluate(() => {
        const band = document.querySelector('[data-testid="rhythm-mash-band"]');
        const hit = document.querySelector('[data-testid="rhythm-hit-zone"]');
        const rings = [...document.querySelectorAll('[data-testid="rhythm-approach"]')].map((el) => {
          const b = el.getBoundingClientRect();
          return { p: Number(el.dataset.p), r: b.width / 2, cx: b.left + b.width / 2, cy: b.top + b.height / 2 };
        });
        const bb = band.getBoundingClientRect();
        const cs = getComputedStyle(band);
        const bg = cs.backgroundColor;
        let r = 0, g = 0, b = 0, a = 1;
        const rgb = bg.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?/);
        const srgb = bg.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?/);
        if (rgb) { r = +rgb[1]; g = +rgb[2]; b = +rgb[3]; a = rgb[4] !== undefined ? +rgb[4] : 1; }
        else if (srgb) { r = +srgb[1] * 255; g = +srgb[2] * 255; b = +srgb[3] * 255; a = srgb[4] !== undefined ? +srgb[4] : 1; }
        return {
          inner: Number(band.getAttribute('data-inner')),
          outer: Number(band.getAttribute('data-outer')),
          overHit: band.getAttribute('data-over-hit'),
          bg,
          greenish: g > r && g > b,
          alpha: a,
          widthPx: bb.width,
          hitColor: getComputedStyle(hit).borderTopColor,
          rings: rings.length,
          bandCx: bb.left + bb.width / 2,
          bandCy: bb.top + bb.height / 2,
        };
      });
      assert.equal(look.overHit, '1', `${name}: mash counts while the band is over the rim`);
      assert.ok(look.inner > look.outer, `${name}: band fills the space between rings (inner p ${look.inner} > outer ${look.outer})`);
      assert.ok(look.rings >= 1, `${name}: approach rings keep moving during the mash window`);
      assert.ok(look.greenish && look.alpha < 1, `${name}: band is a translucent green fill (${look.bg})`);
      assert.ok(look.widthPx >= 40, `${name}: the traveling band is thick (${look.widthPx.toFixed(1)}px)`);
      const inner0 = look.inner, outer0 = look.outer;
      await page.waitForTimeout(400);
      const later = await page.locator('[data-testid="rhythm-mash-band"]').getAttribute('data-inner');
      const outer1 = await page.locator('[data-testid="rhythm-mash-band"]').getAttribute('data-outer');
      assert.ok(num(later) >= inner0 - 0.001, `${name}: band inner edge moves inward (${inner0} -> ${later})`);
      assert.ok(num(outer1) > outer0, `${name}: band outer edge moves inward (${outer0} -> ${outer1})`);
    }
    // Mash: real taps (touch on mobile), alternating the wok and the helper bar to prove any spot works.
    const scoreBefore = num(await page.locator('.score .num').innerText());
    const wok = await page.locator('.sf .play button.wok').boundingBox();
    const bar = await assist.boundingBox();
    for (let n = 0; n < taps; n++) {
      const spot = n % 2 ? { x: bar.x + bar.width / 2, y: bar.y + bar.height / 2 } : { x: wok.x + wok.width / 2, y: wok.y + wok.height / 2 };
      await tapAt(page, touch, spot.x, spot.y);
      await page.waitForTimeout(touch ? 40 : 60);
      if (i === 2 && n === 9) {
        await shot('mash-mid');
        if (SHOTS) {
          await page.locator('[data-testid="god-float"]').evaluate((el) => { el.style.visibility = 'hidden'; });
          const box = await page.locator('[data-testid="rhythm-wok"]').boundingBox();
          if (box) {
            mkdirSync(SHOTS, { recursive: true });
            const pad = 8;
            await page.screenshot({
              path: join(SHOTS, `after-${name}-wok-closeup.png`),
              clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.width + pad * 2, height: box.height + pad * 2 },
            });
          }
          await page.locator('[data-testid="god-float"]').evaluate((el) => { el.style.visibility = ''; });
        }
      }
    }
    const taken = num(await ring.getAttribute('data-taps'));
    assert.equal(taken, taps, `${name} ring ${i + 1}: ${taps} taps counted once each (got ${taken})`);
    const gain = num(await ring.getAttribute('data-gain'));
    gains.push(gain);
    const scoreAfter = num(await page.locator('.score .num').innerText());
    assert.ok(scoreAfter > scoreBefore, `${name} ring ${i + 1}: HUD score rose (${scoreBefore} -> ${scoreAfter})`);
    if (i === 0) await shot('mash-start');
    // wait for the ring to close, then it is stir time again
    await ring.waitFor({ state: 'detached', timeout: 6000 });
    assert.notEqual(await assist.getAttribute('data-phase'), 'mash', `${name} ring ${i + 1}: back to stir after the ring`);
  }
  // Exponential: gains match base*(factor^n - 1) and grow faster than linearly.
  const expected = [5, 10, 20].map((n) => Math.round(8 * (1.2 ** n - 1)));
  assert.deepEqual(gains, expected, `${name}: gains follow the curve`);
  assert.ok(gains[1] > 2 * gains[0] && gains[2] > 2 * gains[1], `${name}: score is non-linear in taps (${gains.join(', ')})`);
  assert.ok(gains[2] / 20 > gains[0] / 5, `${name}: points per tap rise with the tap count`);

  // Sound followed the rhythm: stir knock, ring cues and tap pops all came out of the synth.
  const audio = await page.evaluate(() => window.__audio);
  assert.ok(audio.osc >= 40, `${name}: oscillator voices played (${audio.osc})`);
  assert.ok(audio.noise >= 35, `${name}: sizzle bursts played (${audio.noise})`);
  console.log(`ok ${name}: one input, ring, gains ${gains.join('/')}, audio osc=${audio.osc} noise=${audio.noise}`);
  await ctx.close();
}

async function silence() {
  const { ctx, page } = await open(412, 915, { sound: false, touch: true, video: false });
  await press(page.locator('[data-testid="sfg-accept"]'), true);
  await page.locator('[data-testid="mgc-countdown"]').waitFor({ timeout: 10000 });
  await page.locator('[data-testid="mgc-countdown"]').waitFor({ state: 'detached', timeout: 15000 });
  const ring = page.locator('[data-testid="rhythm-mash"]');
  await ring.waitFor({ timeout: 15000 });
  for (let n = 0; n < 6; n++) { await page.touchscreen.tap(206, 400); await page.waitForTimeout(50); }
  assert.ok(num(await ring.getAttribute('data-taps')) >= 6, 'taps still count with sound off');
  const audio = await page.evaluate(() => window.__audio);
  assert.deepEqual(audio, { osc: 0, noise: 0 }, 'sound off means no synth voices at all');
  console.log('ok sound setting respected: silent when off');
  await ctx.close();
}

await run(412, 915, { touch: true, video: true });
await run(1280, 800, { touch: false });
await silence();
assert.deepEqual(errors, [], 'no page errors');
await browser.close();
console.log('ok stirfryMash e2e');
