// Piano minigame in a real browser: landscape phone, portrait compatibility overlay, Musical Typing keyboard, polyphony, song run.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4175/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-piano-shots \
//     node tests/piano.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4175/';
const SHOTS = process.env.SHOTS ?? '/workspace/nes-piano-shots';

const playerSave = JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, locale: 'th', calendarTheme: null, decor: {}, room: { calendar: 'original' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
    difficulty: 'ง่าย', played: ['flow/practice/piano'], achievements: ['first-clear:piano'], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
    nav: { screen: 'player-room', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'hub', schema: 2, practice: false },
  },
});
const playerId = JSON.stringify({ playerId: 'e2e-piano', nickname: 'Tester' });

mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'] });

/** Counts oscillators so polyphony and release are observable without a sound card. */
const audioSpy = () => {
  const log = { started: 0, stopped: 0, freqs: [] };
  window.__audio = log;
  class Param { constructor() { this.value = 0; } setValueAtTime() {} exponentialRampToValueAtTime() {} cancelScheduledValues() {} }
  class Node { connect() {} disconnect() {} }
  class Gain extends Node { constructor() { super(); this.gain = new Param(); } }
  class Osc extends Node {
    constructor() { super(); this.frequency = new Param(); this.type = 'sine'; }
    start() { log.started += 1; log.freqs.push(this.frequency.value); }
    stop() { log.stopped += 1; }
  }
  window.AudioContext = class {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = new Node(); }
    createGain() { return new Gain(); }
    createOscillator() { return new Osc(); }
    createDynamicsCompressor() { return new Node(); }
    resume() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
  };
};

const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36';

async function open(hash, { viewport, touch = true, mobile = touch, reduced = false, extra = null } = {}) {
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: 2,
    hasTouch: touch,
    isMobile: mobile,
    userAgent: mobile ? PHONE_UA : undefined,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', (route) => route.abort());
  await page.addInitScript(audioSpy);
  await page.addInitScript(([save, id, ex]) => {
    localStorage.setItem('nesg.player.v1', save);
    localStorage.setItem('nesg.playerId.v1', id);
    sessionStorage.setItem('seeded', '1');
    if (ex) for (const [k, v] of Object.entries(ex)) localStorage.setItem(k, v);
  }, [playerSave, playerId, extra]);
  const url = new URL(BASE);
  url.hash = hash;
  await page.goto(url.toString(), { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="piano"]', { timeout: 15000 });
  return { ctx, page, errors };
}
const shot = (page, name) => page.screenshot({ path: join(SHOTS, name), type: 'png' });
const q = (page, id) => page.locator(`[data-testid="${id}"]`);
const rootAttr = (page, name) => q(page, 'piano').getAttribute(name);
const audio = (page) => page.evaluate(() => ({ ...window.__audio }));

const PHONE_LAND = { width: 844, height: 390 };

// ---------------------------------------------------------------- landscape phone: menu, difficulty, song run
{
  const { ctx, page, errors } = await open('#/play/piano', { viewport: PHONE_LAND });
  assert.equal(await rootAttr(page, 'data-screen'), 'menu');
  assert.equal(await rootAttr(page, 'data-version'), '1.4.1');
  const box = await q(page, 'piano').boundingBox();
  assert.ok(box.width >= 843 && box.y + box.height >= 389, `fills the landscape screen under the status bar ${JSON.stringify(box)}`);
  assert.ok(box.width > box.height, 'landscape');
  assert.equal(await page.locator('button[data-song]').count() >= 4, true, 'four songs');
  await page.locator('[data-diff="normal"]').click();
  assert.equal(await rootAttr(page, 'data-difficulty'), 'normal');
  await page.waitForTimeout(150);
  await shot(page, '1-difficulty-select.png');
  await page.locator('[data-diff="easy"]').click();

  await q(page, 'piano-start').click();
  assert.equal(await rootAttr(page, 'data-screen'), 'song');
  assert.equal(await rootAttr(page, 'data-lookahead'), '1', 'landscape keeps the original visual scale');
  assert.equal(await rootAttr(page, 'data-span'), '1', 'song mode shows one octave');
  assert.equal(await q(page, 'piano-oct-up').count(), 1, 'octave shift is available in song mode');
  assert.equal(await rootAttr(page, 'data-kb-octave'), '4', 'song auto-picks C4');
  assert.equal(await q(page, 'piano-range').innerText(), 'C4–F5');
  assert.equal(await page.locator('[data-testid="piano-keys"] .key.white').count(), 8);
  assert.equal(await page.locator('[data-testid="piano-keys"] .key.black').count(), 5);
  // one-hand reach: the whole keyboard is no wider than the screen, every white key is a big touch target
  const kb = await q(page, 'piano-keys').boundingBox();
  const k0 = await page.locator('[data-midi="60"]').boundingBox();
  assert.ok(kb.width <= 844 && k0.width >= 70 && k0.height >= 100, `big keys ${JSON.stringify(k0)}`);

  // Auto-player: tap the lane of every note as it reaches the hit line.
  await page.evaluate(() => {
    const midiOfCol = [60, 62, 64, 65, 67, 69, 71, 72];
    const done = new Set();
    const tap = (midi) => {
      const el = document.querySelector(`[data-testid="piano-keys"] [data-midi="${midi}"]`);
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7, pointerType: 'touch' }));
      setTimeout(() => el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, pointerType: 'touch' })), 40);
    };
    const loop = () => {
      const fall = document.querySelector('[data-testid="piano-fall"]');
      if (fall) {
        const H = fall.clientHeight;
        for (const n of fall.querySelectorAll('.note')) {
          const id = n.dataset.note;
          if (done.has(id)) continue;
          const y = new DOMMatrix(getComputedStyle(n).transform).m42;
          const bottom = y + n.offsetHeight;
          const line = H * 0.82; // hit line is 18% from the bottom
          if (bottom >= line - 6) {
            done.add(id);
            const col = Math.round((parseFloat(n.style.left) + parseFloat(n.style.width) / 2 - 6.25) / 12.5);
            tap(midiOfCol[col]);
          }
        }
      }
      requestAnimationFrame(loop);
    };
    loop();
  });
  await page.waitForFunction(() => Number(document.querySelector('[data-testid="piano-progress"]')?.dataset.pct) >= 45, null, { timeout: 40000 });
  await shot(page, '2-gameplay-mid-song.png');
  const mid = Number((await q(page, 'piano-score').innerText()).trim());
  assert.ok(mid > 0, `score grows mid-song (${mid})`);
  await q(page, 'minigame-win-dialog').waitFor({ state: 'visible', timeout: 40000 });
  assert.equal(await rootAttr(page, 'data-phase'), 'done');
  const stars = await q(page, 'minigame-win-stars').getAttribute('data-stars');
  assert.ok(Number(stars) >= 2, `bot gets at least two stars (${stars})`);
  assert.ok(Number((await q(page, 'minigame-win-score').innerText()).trim()) > 0);
  assert.ok((await q(page, 'minigame-win-game').innerText()).includes('เปียโน'), 'game label');
  await page.waitForTimeout(700);
  await shot(page, '3-result-screen.png');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('nesg.minigame-best.v1') ?? '{}'));
  assert.ok(stored['piano-twinkle:easy']?.score > 0, 'best score stored per song and level');
  // The summary must not sit in a different orientation from the game: portrait shows the engine overlay on top.
  await page.setViewportSize({ width: 390, height: 844 });
  await q(page, 'minigame-compat-overlay').waitFor({ state: 'visible', timeout: 8000 });
  assert.equal(await q(page, 'minigame-compat-overlay').getAttribute('data-issue'), 'orientation');
  const overlayBox = await q(page, 'minigame-compat-overlay').boundingBox();
  assert.ok(overlayBox && overlayBox.height >= 800 && overlayBox.width >= 380, `overlay fills the portrait screen ${JSON.stringify(overlayBox)}`);
  await shot(page, '3b-result-portrait-overlay.png');
  await page.setViewportSize(PHONE_LAND);
  await q(page, 'minigame-compat-overlay').waitFor({ state: 'hidden', timeout: 8000 });
  assert.ok(await q(page, 'minigame-win-dialog').isVisible(), 'summary still open after rotating back');
  await q(page, 'minigame-win-close').click();
  // minigame-core 1.12: the first clear of a song shows the full-screen first-clear page before the menu.
  if (await q(page, 'first-clear-page').isVisible().catch(() => false)) await q(page, 'first-clear-continue').click();
  else await page.locator('[data-testid="first-clear-page"]').waitFor({ timeout: 1500 }).then(() => q(page, 'first-clear-continue').click(), () => {});
  assert.equal(await rootAttr(page, 'data-screen'), 'menu');
  assert.ok((await page.locator('button[data-song="twinkle"] i').innerText()).includes('★'), 'menu shows earned stars');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
}

// ---------------------------------------------------------------- free play on a landscape phone: one octave + shift
{
  const { ctx, page, errors } = await open('#/play/piano', { viewport: PHONE_LAND });
  await q(page, 'piano-free').click();
  assert.equal(await rootAttr(page, 'data-screen'), 'free');
  assert.equal(await rootAttr(page, 'data-span'), '1', 'touch device starts with one octave');
  assert.equal(await q(page, 'piano-range').innerText(), 'C4–F5');
  await q(page, 'piano-oct-up').click();
  assert.equal(await q(page, 'piano-range').innerText(), 'C5–F6');
  assert.equal(await q(page, 'piano-oct-up').isDisabled(), true, 'top of the keyboard map is C5');
  await q(page, 'piano-oct-down').click();
  await q(page, 'piano-oct-down').click();
  await q(page, 'piano-oct-down').click();
  assert.equal(await q(page, 'piano-range').innerText(), 'C2–F3');
  assert.equal(await q(page, 'piano-oct-down').isDisabled(), true, 'bottom of the range is C2');
  await q(page, 'piano-oct-up').click();
  assert.equal(await q(page, 'piano-range').innerText(), 'C3–F4');
  await q(page, 'piano-oct-up').click();
  assert.equal(await q(page, 'piano-range').innerText(), 'C4–F5');
  // two fingers at once
  const a = await page.locator('[data-midi="60"]').boundingBox();
  const b = await page.locator('[data-midi="67"]').boundingBox();
  await page.evaluate(([x1, y1, x2, y2]) => {
    const fire = (x, y, id, type) => {
      const el = document.elementFromPoint(x, y);
      el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y }));
    };
    fire(x1, y1, 11, 'pointerdown');
    fire(x2, y2, 12, 'pointerdown');
    window.__fire = fire;
  }, [a.x + a.width / 2, a.y + a.height - 20, b.x + b.width / 2, b.y + b.height - 20]);
  assert.equal(await page.locator('[data-testid="piano-keys"] .key.down').count(), 2, 'two touches are two held keys');
  assert.equal((await audio(page)).started, 4, 'two voices (two oscillators each)');
  await shot(page, '4-free-play-shift-controls.png');
  await page.evaluate(([x1, y1, x2, y2]) => { window.__fire(x1, y1, 11, 'pointerup'); window.__fire(x2, y2, 12, 'pointerup'); }, [a.x + a.width / 2, a.y + a.height - 20, b.x + b.width / 2, b.y + b.height - 20]);
  assert.equal(await page.locator('[data-testid="piano-keys"] .key.down').count(), 0, 'released');
  // a physical key turns letter labels on but does not force more octaves on a narrow phone
  await page.keyboard.down('KeyA');
  assert.equal(await rootAttr(page, 'data-span'), '1', 'phone stays at one octave');
  assert.equal(await rootAttr(page, 'data-labels'), 'on');
  await page.keyboard.up('KeyA');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
}

// ---------------------------------------------------------------- desktop with a physical keyboard: two octaves, labels, chords
{
  const { ctx, page, errors } = await open('#/play/piano', { viewport: { width: 1280, height: 640 }, touch: false, mobile: false });
  await q(page, 'piano-free').click();
  assert.equal(await rootAttr(page, 'data-span'), '2', 'desktop shows two octaves');
  assert.equal(await rootAttr(page, 'data-labels'), 'on', 'desktop shows letters');
  assert.equal(await page.locator('[data-testid="piano-keys"] .key.white').count(), 15);
  assert.equal(await page.locator('[data-testid="piano-keys"] .key.black').count(), 10);
  assert.equal(await page.locator('[data-midi="60"] .lb').innerText(), 'A');
  assert.equal(await page.locator('[data-midi="61"] .lb').innerText(), 'W');
  assert.equal(await page.locator('[data-midi="72"] .lb').innerText(), 'K');
  assert.equal(await page.locator('[data-midi="73"] .lb').innerText(), 'O');
  assert.equal(await page.locator('[data-midi="77"] .lb').innerText(), "'");
  assert.equal(await page.locator('[data-midi="83"] .lb').count(), 0, 'notes past F5 have no letter');
  // chord in the mapped range: C major plus the C and E above (A D G K ;)
  await page.keyboard.down('KeyA');
  await page.keyboard.down('KeyD');
  await page.keyboard.down('KeyG');
  await page.keyboard.down('KeyK');
  await page.keyboard.down('Semicolon');
  assert.equal(await page.locator('[data-testid="piano-keys"] .key.down').count(), 5, 'five keys held together');
  const held = await q(page, 'piano-held').innerText();
  assert.ok(held.includes('C4') && held.includes('E4') && held.includes('G4') && held.includes('C5') && held.includes('E5'), `held notes ${held}`);
  assert.equal((await audio(page)).started, 10, 'five voices');
  await shot(page, '5-desktop-two-octaves-keyboard-labels.png');
  // key repeat is ignored: a repeated keydown does not restart the voice
  await page.keyboard.down('KeyA');
  await page.keyboard.down('KeyA');
  assert.equal((await audio(page)).started, 10, 'repeat ignored');
  await page.keyboard.up('KeyA');
  await page.keyboard.up('KeyD');
  assert.equal(await page.locator('[data-testid="piano-keys"] .key.down').count(), 3, 'keyup releases only that key');
  assert.ok((await audio(page)).stopped >= 4, 'released voices stop');
  await page.keyboard.up('KeyG');
  await page.keyboard.up('KeyK');
  await page.keyboard.up('Semicolon');
  assert.equal(await page.locator('[data-testid="piano-keys"] .key.down').count(), 0);
  // octave shift by keys: V down, N up (mapped range C2–F3 .. C5–F6)
  assert.equal(await q(page, 'piano-range').innerText(), 'C4–F5');
  await page.keyboard.press('KeyV');
  assert.equal(await q(page, 'piano-range').innerText(), 'C3–F4');
  await page.keyboard.press('KeyV');
  assert.equal(await q(page, 'piano-range').innerText(), 'C2–F3');
  await page.keyboard.press('KeyV');
  assert.equal(await q(page, 'piano-range').innerText(), 'C2–F3', 'clamped at C2');
  await page.keyboard.press('KeyN');
  assert.equal(await q(page, 'piano-range').innerText(), 'C3–F4');
  await page.keyboard.press('KeyN');
  assert.equal(await q(page, 'piano-range').innerText(), 'C4–F5');
  await page.keyboard.press('KeyN');
  assert.equal(await q(page, 'piano-range').innerText(), 'C5–F6');
  await page.keyboard.press('KeyN');
  assert.equal(await q(page, 'piano-range').innerText(), 'C5–F6', 'clamped at C5');
  // the home row follows the shift
  await page.keyboard.press('KeyV');
  await page.keyboard.press('KeyV');
  await page.keyboard.down('KeyA');
  assert.ok((await q(page, 'piano-held').innerText()).includes('C3'), 'A plays C3 after shifting down');
  await page.keyboard.up('KeyA');
  // labels toggle
  await q(page, 'piano-labels').click();
  assert.equal(await page.locator('[data-testid="piano-keys"] .lb').count(), 0, 'letters hidden');
  await q(page, 'piano-labels').click();
  // mute: no new voices
  const before = (await audio(page)).started;
  await q(page, 'piano-mute').click();
  await page.keyboard.down('KeyS');
  await page.keyboard.up('KeyS');
  assert.equal((await audio(page)).started, before, 'muted');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
}

// ---------------------------------------------------------------- song mode takes keyboard input
{
  const { ctx, page } = await open('#/play/piano', { viewport: { width: 1280, height: 640 }, touch: false, mobile: false });
  await q(page, 'piano-start').click();
  assert.equal(await rootAttr(page, 'data-span'), '2', 'wide desktop song mode shows two octaves');
  assert.equal(await page.locator('[data-midi="72"] .lb').innerText(), 'K', 'song high C is K in Musical Typing');
  assert.equal(await rootAttr(page, 'data-kb-octave'), '4');
  assert.equal(await q(page, 'piano-oct-up').count(), 1, 'octave buttons show in song mode');
  await page.keyboard.press('KeyN');
  assert.equal(await rootAttr(page, 'data-kb-octave'), '5', 'N shifts the keyboard octave');
  assert.equal(await rootAttr(page, 'data-octave'), '4', 'visible song window stays put');
  await page.keyboard.press('KeyV');
  assert.equal(await rootAttr(page, 'data-kb-octave'), '4');
  const whites = await page.locator('[data-testid="piano-keys"] .key.white').count();
  assert.equal(whites, 15, 'two octaves = 15 white keys');
  await ctx.close();
}

// ---------------------------------------------------------------- portrait phone: engine overlay blocks until the device is landscape
{
  const { ctx, page, errors } = await open('#/play/piano', { viewport: { width: 390, height: 844 } });
  const overlay = q(page, 'minigame-compat-overlay');
  await overlay.waitFor({ state: 'visible', timeout: 8000 });
  assert.equal(await overlay.getAttribute('data-issue'), 'orientation');
  assert.equal(await overlay.getAttribute('data-need'), 'landscape');
  assert.ok((await overlay.innerText()).includes('กรุณาหมุนจอ'), 'Thai rotate title');
  assert.ok((await q(page, 'minigame-compat-continue').innerText()).includes('เล่นต่อแนวตั้ง'), 'continue in portrait');
  assert.ok((await q(page, 'minigame-compat-exit').innerText()).includes('ออก'), 'exit');
  assert.equal(await q(page, 'piano-rotate').count(), 0, 'no CSS-rotate hint');
  assert.equal(await page.locator('[data-testid="minigame-host"]').getAttribute('data-compatible'), '0');
  const before = (await audio(page)).started;
  await page.touchscreen.tap(195, 700);
  assert.equal((await audio(page)).started, before, 'taps under the overlay do not play');
  await page.waitForTimeout(150);
  await shot(page, '6-portrait-compat-overlay.png');
  await page.setViewportSize(PHONE_LAND);
  await overlay.waitFor({ state: 'hidden', timeout: 8000 });
  assert.equal(await page.locator('[data-testid="minigame-host"]').getAttribute('data-compatible'), '1');
  await q(page, 'piano-free').click();
  const k = await page.locator('[data-midi="64"]').boundingBox();
  await page.touchscreen.tap(k.x + k.width / 2, k.y + k.height - 10);
  assert.ok((await audio(page)).freqs.some((f) => Math.abs(f - 329.63) < 0.1), 'E4 sounded after rotating');
  await shot(page, '6b-landscape-after-rotate.png');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
}

// ---------------------------------------------------------------- portrait phone: continue in portrait and stay dismissed on resize
{
  const { ctx, page, errors } = await open('#/play/piano', { viewport: { width: 390, height: 844 } });
  const overlay = q(page, 'minigame-compat-overlay');
  await overlay.waitFor({ state: 'visible', timeout: 8000 });
  await q(page, 'minigame-compat-continue').click();
  await overlay.waitFor({ state: 'hidden', timeout: 8000 });
  assert.equal(await page.locator('[data-testid="minigame-host"]').getAttribute('data-compatible'), '1');
  await shot(page, '6c-portrait-continue.png');
  await page.setViewportSize({ width: 400, height: 860 });
  await page.waitForTimeout(250);
  assert.equal(await overlay.count(), 0, 'overlay stays dismissed after a portrait resize');
  assert.equal(await page.locator('[data-testid="minigame-host"]').getAttribute('data-compatible'), '1');
  await q(page, 'piano-free').click();
  await q(page, 'piano-keys').waitFor({ state: 'visible', timeout: 5000 });
  await shot(page, '6d-portrait-playing.png');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
}

// ---------------------------------------------------------------- portrait phone: shorter keys, control row fits, note length follows duration
{
  const { ctx, page, errors } = await open('#/play/piano', { viewport: { width: 412, height: 915 } });
  const overlay = q(page, 'minigame-compat-overlay');
  await overlay.waitFor({ state: 'visible', timeout: 8000 });
  await q(page, 'minigame-compat-continue').click();
  await overlay.waitFor({ state: 'hidden', timeout: 8000 });
  await page.locator('[data-song="jingle"]').click();
  await q(page, 'piano-start').click();
  await q(page, 'piano-keys').waitFor({ state: 'visible', timeout: 5000 });
  const key = await page.locator('[data-testid="piano-keys"] .key.white').first().boundingBox();
  const ratio = key.height / key.width;
  assert.ok(ratio >= 3.4 && ratio <= 4.6, `portrait white key ratio ${ratio} (h=${key.height} w=${key.width})`);
  const mute = await q(page, 'piano-mute').boundingBox();
  assert.ok(mute.x >= 0 && mute.x + mute.width <= 412 + 1, `mute fits in 412px ${JSON.stringify(mute)}`);
  const labels = await q(page, 'piano-labels').boundingBox();
  const pause = await q(page, 'piano-pause').boundingBox();
  assert.ok(labels.x + labels.width <= 412 + 1 && pause.x + pause.width <= 412 + 1, 'labels and pause fit');
  await ctx.close();

  const url = new URL(BASE);
  url.searchParams.set('pianoE2e', '1');
  url.hash = '#/play/piano';
  const ctx2 = await browser.newContext({
    viewport: { width: 412, height: 915 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    userAgent: PHONE_UA,
  });
  const page2 = await ctx2.newPage();
  const errors2 = [];
  page2.on('pageerror', (e) => errors2.push(String(e)));
  await page2.route('**/api/**', (route) => route.abort());
  await page2.addInitScript(audioSpy);
  await page2.addInitScript(([save, id]) => {
    localStorage.setItem('nesg.player.v1', save);
    localStorage.setItem('nesg.playerId.v1', id);
    localStorage.setItem('nesg.piano.v1', JSON.stringify({ octave: 4, muted: true, metronome: false, difficulty: 'easy', song: 'jingle' }));
    sessionStorage.setItem('seeded', '1');
  }, [playerSave, playerId]);
  await page2.goto(url.toString(), { waitUntil: 'domcontentloaded' });
  await page2.waitForSelector('[data-testid="piano"]', { timeout: 15000 });
  const ov = page2.locator('[data-testid="minigame-compat-continue"]');
  if (await ov.count()) {
    await ov.click();
    await page2.locator('[data-testid="minigame-compat-overlay"]').waitFor({ state: 'hidden', timeout: 8000 });
  }
  await q(page2, 'piano-start').click();
  assert.equal(await page2.locator('[data-testid="piano"]').getAttribute('data-lookahead'), '2.25', 'portrait uses 2.25× lookahead');
  await page2.waitForFunction(() => typeof window.__pianoE2e?.setTime === 'function', null, { timeout: 8000 });
  await page2.evaluate(() => window.__pianoE2e.setTime(10000));
  const heights = await page2.evaluate(() => [...document.querySelectorAll('.fall .note')].map((el) => ({
    beats: Number(el.getAttribute('data-beats')),
    h: Number(el.getAttribute('data-h')),
  })));
  const byBeats = Object.fromEntries(heights.map((n) => [n.beats, n.h]));
  assert.ok(byBeats[0.5] && byBeats[1] && byBeats[1.5] && byBeats[4], `expected mixed durations, got ${JSON.stringify(heights)}`);
  assert.ok(byBeats[1] > byBeats[0.5] * 1.6 && byBeats[1] < byBeats[0.5] * 2.3, '1 beat is about twice 0.5 (min height may lift 0.5 a little)');
  assert.ok(byBeats[1.5] > byBeats[1] * 1.3 && byBeats[4] > byBeats[1] * 3, 'longer notes are taller');
  assert.ok(byBeats[1] <= 90, `portrait 1-beat note should be shorter than the old ~153px, got ${byBeats[1]}`);
  assert.ok(heights.length >= 5, `longer lookahead shows more notes at once (${heights.length})`);
  await shot(page2, '6f-portrait-412-duration-notes.png');
  assert.deepEqual(errors2, [], 'no page errors');
  await ctx2.close();
}

// ---------------------------------------------------------------- portrait overlay exit uses the same path as back
{
  const { ctx, page, errors } = await open('#/play/piano', { viewport: { width: 390, height: 844 } });
  await q(page, 'minigame-compat-exit').waitFor({ state: 'visible', timeout: 8000 });
  await q(page, 'minigame-compat-exit').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="piano"]'), null, { timeout: 8000 });
  const card = page.locator('.gcard', { hasText: 'เปียโน' });
  await card.waitFor({ state: 'visible', timeout: 10000 });
  assert.equal(await q(page, 'minigame-compat-overlay').count(), 0, 'left the piano overlay');
  await shot(page, '6e-portrait-exit-practice.png');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
}

// ---------------------------------------------------------------- reduced motion: no key transitions
{
  const { ctx, page } = await open('#/play/piano', { viewport: PHONE_LAND, reduced: true });
  await q(page, 'piano-free').click();
  const dur = await page.locator('[data-midi="60"]').evaluate((el) => getComputedStyle(el).transitionDuration);
  assert.ok(dur === '0s', `no transition under reduced motion (${dur})`);
  await ctx.close();
}

// ---------------------------------------------------------------- octave count follows width; keys stay finger-sized
{
  const sizes = [
    { name: 'phone-844x390', width: 844, height: 390, span: 1, songStart: 'C4' },
    { name: 'tablet-1024x768', width: 1024, height: 768, span: 2, songStart: 'C4' },
    { name: 'tablet-1180x820', width: 1180, height: 820, span: 2, songStart: 'C4' },
    { name: 'tablet-1366x1024', width: 1366, height: 1024, span: 3, songStart: 'C3' },
    { name: 'desktop-1440x900', width: 1440, height: 900, span: 3, songStart: 'C3' },
  ];
  const MIN_WHITE = 60;
  for (const size of sizes) {
    const { ctx, page, errors } = await open('#/play/piano', { viewport: { width: size.width, height: size.height }, touch: size.width < 1200, mobile: size.width < 1200 });
    await q(page, 'piano-free').click();
    await page.waitForTimeout(80);
    assert.equal(await rootAttr(page, 'data-span'), String(size.span), `${size.name} free span`);
    const whiteCount = 7 * size.span + 1;
    assert.equal(await page.locator('[data-testid="piano-keys"] .key.white').count(), whiteCount, `${size.name} white keys`);
    const k0 = await page.locator('[data-testid="piano-keys"] .key.white').first().boundingBox();
    assert.ok(k0.width >= MIN_WHITE - 0.5, `${size.name} white key ${k0.width}px`);
    await shot(page, `free-${size.name}.png`);
    await q(page, 'game-status-back').click();
    await q(page, 'piano-start').click();
    await page.waitForTimeout(80);
    assert.equal(await rootAttr(page, 'data-span'), String(size.span), `${size.name} song span`);
    assert.equal(await rootAttr(page, 'data-octave'), String({ C2: 2, C3: 3, C4: 4 }[size.songStart]), `${size.name} song start`);
    assert.equal(await page.locator('[data-midi="60"]').count(), 1, `${size.name} has C4`);
    assert.equal(await page.locator('[data-midi="72"]').count(), 1, `${size.name} has C5`);
    await page.waitForTimeout(1800);
    await shot(page, `song-${size.name}.png`);
    assert.deepEqual(errors, [], `${size.name} no page errors`);
    await ctx.close();
  }
  // resize: phone → tablet grows the span without a reload
  {
    const { ctx, page } = await open('#/play/piano', { viewport: PHONE_LAND });
    await q(page, 'piano-free').click();
    assert.equal(await rootAttr(page, 'data-span'), '1', 'start narrow');
    await page.setViewportSize({ width: 1366, height: 1024 });
    await page.waitForFunction(() => document.querySelector('[data-testid="piano"]')?.getAttribute('data-span') === '3', null, { timeout: 4000 });
    assert.equal(await page.locator('[data-testid="piano-keys"] .key.white').count(), 22, 'resized to three octaves');
    await page.setViewportSize(PHONE_LAND);
    await page.waitForFunction(() => document.querySelector('[data-testid="piano"]')?.getAttribute('data-span') === '1', null, { timeout: 4000 });
    await ctx.close();
  }
}

// ---------------------------------------------------------------- practice card opens the game; exiting returns to practice
{
  const { ctx, page } = await open('#/play/piano', { viewport: PHONE_LAND });
  await q(page, 'game-status-back').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="piano"]'));
  await page.waitForTimeout(400);
  // Practice is a portrait scene: a landscape phone shows the rotate overlay.
  const sceneGate = q(page, 'minigame-compat-overlay');
  if (await sceneGate.isVisible()) {
    await q(page, 'minigame-compat-continue').click();
    await sceneGate.waitFor({ state: 'hidden', timeout: 8000 });
  }
  const card = page.locator('.gcard', { hasText: 'เปียโน' });
  await card.waitFor({ state: 'visible', timeout: 10000 });
  assert.ok((await card.innerText()).includes('⭐'), 'card shows stars');
  await card.click();
  await page.waitForSelector('[data-testid="piano"]', { timeout: 8000 });
  assert.equal(await page.evaluate(() => location.hash), '#/play/piano');
  await shot(page, '0-practice-card-opens-piano.png');
  await ctx.close();
}

await browser.close();
console.log(`piano e2e: passed (shots in ${SHOTS})`);
