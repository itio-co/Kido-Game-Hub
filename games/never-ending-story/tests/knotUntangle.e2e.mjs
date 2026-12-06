// Knot Untangle lab (GDP-0016 seed_rev 3): GOD opens it from the GOD float Lab menu, drags rope points (pins stay),
// reads the frame cost while dragging, takes a hint, clears the easy level (end hooks), sees the first-clear page once,
// then rearranges and clears the normal level and opens the hard one. /api is mocked. 412x915 (touch) and 1280x800.
// Not in `npm test` (needs a browser and a static or Vite server):
//   BASE=http://127.0.0.1:4394/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-knot-untangle node tests/knotUntangle.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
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


async function run(name, width, height, mobile) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block', locale: 'th-TH' });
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
    // park the GOD bubble low on the right edge, clear of the title, the board and the buttons
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.95, y: 0.97 }));
    sessionStorage.setItem('seeded', '1');
  }, seed);
  let n = 0;
  const shot = async (label) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(SHOTS, `${name}-${String(++n).padStart(2, '0')}-${label}.png`) });
  };
  const noOverflow = async (label) => {
    const o = await page.evaluate(() => { const s = document.querySelector('[data-testid="ku-stage"]'); return s ? { sw: s.scrollWidth, w: s.clientWidth, sh: s.scrollHeight, h: s.clientHeight } : null; });
    assert.ok(o && o.sw <= o.w + 1 && o.sh <= o.h + 1, `${name} ${label}: stage overflows ${JSON.stringify(o)}`);
  };
  const titleClear = async () => {
    const r = await page.evaluate(() => {
      const box = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
      return { a: box(document.querySelector('[data-testid="game-status-title"]')), b: box(document.querySelector('[data-testid="god-float"]')) };
    });
    const { a, b } = r;
    assert.ok(!(a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t), `${name}: GOD bubble covers the lab title ${JSON.stringify(r)}`);
  };
  /** The GOD bubble must not sit on the text, buttons or result card (right inset on the bottom items). */
  const floatClear = async (label, testids) => {
    const r = await page.evaluate((ids) => {
      const box = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
      const f = box(document.querySelector('[data-testid="god-float"]'));
      return ids.map((id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].map((el) => ({ id, ...box(el) })).filter((b) => b.r > b.l)).flat().map((b) => ({ id: b.id, hit: b.l < f.r && b.r > f.l && b.t < f.b && b.b > f.t }));
    }, testids);
    assert.ok(r.length > 0, `${name} ${label}: nothing measured`);
    assert.deepEqual(r.filter((x) => x.hit), [], `${name} ${label}: GOD bubble covers ${JSON.stringify(r.filter((x) => x.hit))}`);
  };
  const stage = page.locator('[data-testid="ku-stage"]');
  const attr = async (k) => stage.getAttribute(`data-${k}`);
  const node = (i) => page.locator(`[data-testid="ku-node"][data-node="${i}"]`);
  const at = async (i) => [Number(await node(i).getAttribute('data-x')), Number(await node(i).getAttribute('data-y'))];
  /** Board units -> screen px through the SVG's own transform. */
  const toScreen = (p) => page.evaluate(([x, y]) => {
    const svg = document.querySelector('[data-testid="ku-svg"]');
    const q = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
    return [q.x, q.y];
  }, p);
  /** Press on point i and drag it to board spot `to` in small steps (holds at the end when `hold`). */
  const drag = async (i, to, { steps = 14, hold = false } = {}) => {
    const [sx, sy] = await toScreen(await at(i));
    const [tx, ty] = await toScreen(to);
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    for (let k = 1; k <= steps; k++) { await page.mouse.move(sx + ((tx - sx) * k) / steps, sy + ((ty - sy) * k) / steps); await page.waitForTimeout(16); }
    if (!hold) { await page.mouse.up(); await page.waitForTimeout(60); }
  };
  const levels = JSON.parse(readFileSync(new URL('../src/modules/knot-untangle/levels.json', import.meta.url), 'utf8'));
  /** Drag every free point to its solved spot until the stage reports the win. */
  const solve = async (id) => {
    const l = levels[id];
    for (let round = 0; round < 5 && (await attr('phase')) === 'play'; round++) {
      for (let i = 0; i < l.nodes.length; i++) {
        if (l.pins.includes(i) || (await attr('phase')) !== 'play') continue;
        const [x, y] = await at(i);
        if (Math.hypot(x - l.nodes[i][0], y - l.nodes[i][1]) > 3) await drag(i, l.nodes[i], { steps: 10 });
      }
      await page.waitForTimeout(700);
    }
  };

  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  const float = page.locator('[data-testid="god-float"]');
  await float.waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  // No Lab button: the game opens from the practice list for a role with lab:view (here by its #/play route).
  await page.evaluate(() => { window.location.hash = '#/play/knot-untangle'; });

  // Intro: how-to (no story), level picker (easy 6 points first), the level rule line
  await page.locator('[data-testid="ku-intro"]').waitFor({ timeout: 20000 });
  assert.equal(await page.locator('[data-testid="lab-badge"]').count(), 0, 'no LAB badge on the play screen');
  assert.equal((await page.locator('[data-testid="game-status-title"]').innerText()).trim(), 'คลายปมเชือก', 'title pill is the game name from the room entry');
  assert.equal(await page.locator('[data-testid="ku-level"]').inputValue(), 'easy6');
  assert.deepEqual(await page.locator('[data-testid="ku-level"] option').allInnerTexts(), ['ง่าย · 6 จุด', 'ปานกลาง · 9 จุด', 'ยาก · 13 จุด']);
  const howto = await page.locator('[data-testid="ku-howto"]').innerText();
  assert.equal(howto.trim(), 'ลากจุดจนไม่มีเส้นไหนทับกัน');
  assert.ok(!/[123] ดาว|คำใบ้|ไม่มีแพ้/.test(howto), 'intro how-to has no star, hint or no-lose line');
  assert.equal(await page.locator('.ku-note').count(), 0, 'no extra rule sentence under the level picker');
  assert.equal(await page.locator('[data-testid="ku-accept"]').innerText(), 'เริ่มเล่น');
  await titleClear();
  await shot('intro');
  await page.locator('[data-testid="ku-accept"]').click();
  await page.locator('[data-testid="ku-stage"][data-phase="play"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="ku-node"]').count(), 6);
  assert.equal(await page.locator('[data-testid="ku-rope"]').count(), 5);
  await page.waitForTimeout(400);
  const start = Number(await attr('crossings'));
  assert.ok(start >= 1, `starts tangled (${start})`);
  assert.match(await page.locator('[data-testid="ku-count"]').innerText(), new RegExp(`จุดทับ ${start}`));
  assert.ok(await page.locator('[data-testid="ku-rope"][data-crossing="true"]').count() >= 2, 'crossing ropes highlighted');
  assert.equal(await page.locator('[data-testid="ku-hook"]').count(), 1, 'hook target shown');
  await noOverflow('play');
  await floatClear('play', ['ku-msg', 'ku-rearrange', 'ku-count', 'ku-hint']);
  await shot('play-start');

  // A pinned point does not move
  const pin = await at(0);
  await drag(0, [pin[0] + 200, pin[1] + 200]);
  assert.deepEqual(await at(0), pin, 'pin stays');
  assert.match(await page.locator('[data-testid="ku-msg"]').innerText(), /ตอกหมุด/);

  // Drag a free point and read the frame cost while the rope moves
  const p3 = await at(3);
  const before = { ms: Number(await attr('frame-ms')), frames: Number(await attr('frames')) };
  const fps = page.evaluate(() => new Promise((res) => { const ts = []; const f = (t) => { ts.push(t); if (ts.length < 61) requestAnimationFrame(f); else res(ts); }; requestAnimationFrame(f); }));
  await drag(3, [Math.min(900, p3[0] + 120), Math.max(120, p3[1] - 160)], { steps: 30, hold: true });
  const ts = await fps;
  const gaps = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b);
  const frameMs = Number(await attr('frame-ms'));
  assert.notDeepEqual(await at(3), p3, 'dragged point moved');
  assert.ok(Number(await attr('frames')) > before.frames + 20, 'sim kept running');
  console.log(`  ${name}: frame cost ${frameMs.toFixed(3)} ms (sim + crossings + view), rAF median ${gaps[30].toFixed(1)} ms, p90 ${gaps[54].toFixed(1)} ms`);
  assert.ok(frameMs < 8, `frame cost ${frameMs} ms`);
  await shot('drag');
  await page.mouse.up();
  await page.waitForTimeout(200);
  assert.equal(await attr('moves'), '1', 'one move counted (the pin press is not a move)');

  // Hint: a glowing point and a dashed ring at its spot
  await page.locator('[data-testid="ku-hint"]').click();
  await page.locator('[data-testid="ku-hint-to"]').waitFor({ timeout: 2000 });
  assert.equal(await page.locator('[data-testid="ku-node"].ku-hinted').count(), 1);
  await shot('hint');

  // Full clear: every free point to its spot; the end hooks and the level is won
  await solve('easy6');
  await page.locator('[data-testid="ku-stage"][data-phase="reveal"]').waitFor({ timeout: 8000 });
  assert.equal(await attr('crossings'), '0');
  assert.equal(await attr('hooked'), 'true');
  assert.match(await page.locator('[data-testid="ku-result"]').innerText(), /คำใบ้ 1 ครั้ง/);
  assert.equal(await page.locator('[data-testid="lab-meta"]').count(), 0);
  assert.match(await page.locator('[data-testid="ku-result"]').innerText(), /ย้าย \d+ ครั้ง · คำใบ้ 1/);
  assert.equal(await page.locator('[data-testid="ku-stars"]').count(), 0, 'no stars (GDP §8)');
  await noOverflow('reveal');
  await floatClear('reveal', ['ku-reveal', 'ku-retry', 'ku-again', 'ku-close']);
  await shot('win');
  assert.equal(await stage.getAttribute('data-gameplay'), 'minigame', 'stage marks gameplay so pull-to-refresh cannot fire');
  // A downward swipe after the win must not reload (iOS custom pull-to-refresh used to restart the level).
  const board = await page.locator('[data-testid="ku-svg"]').boundingBox();
  assert.ok(board, 'board still visible on the win screen');
  await page.evaluate(({ sx, sy, dy }) => {
    const target = document.elementFromPoint(sx, sy) ?? document.body;
    const touch = (x, y) => new Touch({ identifier: 1, target, clientX: x, clientY: y, screenX: x, screenY: y, pageX: x, pageY: y });
    const fire = (type, x, y, touches) => {
      const ev = new TouchEvent(type, { bubbles: true, cancelable: true, touches, changedTouches: [touch(x, y)], targetTouches: touches });
      target.dispatchEvent(ev);
    };
    fire('touchstart', sx, sy, [touch(sx, sy)]);
    for (let i = 1; i <= 8; i++) {
      const y = sy + (dy * i) / 8;
      fire('touchmove', sx, y, [touch(sx, y)]);
    }
    fire('touchend', sx, sy + dy, []);
  }, { sx: board.x + board.width / 2, sy: board.y + board.height / 2, dy: 120 });
  await page.waitForTimeout(800);
  assert.equal(await attr('phase'), 'reveal', 'downward swipe after a win must not reload the game');
  assert.equal(await page.locator('[data-testid="ku-intro"]').count(), 0, 'win result still showing');
  await shot('win-after-swipe');

  // First clear: the shared page once, then the normal level
  await page.locator('[data-testid="ku-again"]').click();
  await page.locator('[data-testid="first-clear-page"]').waitFor({ timeout: 5000 });
  const saved = await page.evaluate(() => localStorage.getItem('nesg.player.v1'));
  assert.ok(saved.includes('first-clear:knot-untangle'), 'first clear saved');
  await shot('first-clear');
  await page.locator('[data-testid="first-clear-continue"]').click();
  await page.locator('[data-testid="ku-stage"][data-phase="play"][data-level="normal9"]').waitFor({ timeout: 5000 });
  assert.match(await page.locator('[data-testid="ku-hint"]').innerText(), /เหลือ 2/);
  assert.equal(await page.locator('[data-testid="ku-hook"]').count(), 0, 'both ends pinned: no hook');
  const seed1 = await attr('seed');
  await page.locator('[data-testid="ku-rearrange"]').click();
  assert.notEqual(await attr('seed'), seed1, 'rearranged');
  assert.equal(await attr('phase'), 'play', 'rearrange is not a loss');
  assert.match(await page.locator('[data-testid="ku-msg"]').innerText(), /ไม่นับเป็นแพ้/);
  await noOverflow('normal');
  await shot('normal');
  await solve('normal9');
  await page.locator('[data-testid="ku-stage"][data-phase="reveal"]').waitFor({ timeout: 8000 });
  await shot('normal-win');

  // Hard: 13 points, counter only, no hint button, no highlight rings
  await page.locator('[data-testid="ku-again"]').click();
  await page.locator('[data-testid="ku-stage"][data-phase="play"][data-level="hard13"]').waitFor({ timeout: 5000 });
  await page.waitForTimeout(400);
  assert.equal(await page.locator('[data-testid="ku-node"]').count(), 13);
  assert.equal(await page.locator('[data-testid="ku-hint"]').count(), 0, 'no hints on hard');
  assert.equal(await page.locator('[data-testid="ku-xpt"]').count(), 0, 'no highlight on hard');
  assert.ok(Number(await attr('crossings')) >= 10, `hard starts with 10+ crossings (${await attr('crossings')})`);
  await page.locator('[data-testid="ku-count"]').waitFor();
  await noOverflow('hard');
  await shot('hard');
  // frame cost on the biggest level while a point is dragged
  const free = levels.hard13.nodes.findIndex((_, i) => !levels.hard13.pins.includes(i));
  const hp = await at(free);
  const f0 = Number(await attr('frames'));
  await drag(free, [Math.min(900, hp[0] + 150), Math.min(1100, hp[1] + 120)], { steps: 40, hold: true });
  const hardMs = Number(await attr('frame-ms'));
  await page.mouse.up();
  assert.ok(Number(await attr('frames')) > f0 + 30 && hardMs < 8, `hard frame cost ${hardMs} ms`);
  console.log(`  ${name}: hard frame cost ${hardMs.toFixed(3)} ms while dragging`);
  await page.locator('[data-testid="game-status-back"]').click();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('[data-testid="first-clear-page"]').count(), 0, 'page only once');
  await page.locator('[data-testid="room-theme-btn"]').waitFor({ timeout: 8000 });
  assert.equal(await page.locator('.pgrid').count(), 0, 'back from a room entry returns to the room, not the practice list');
  assert.deepEqual(errors, [], 'no page errors');
  console.log(`ok ${name}: lab entry, pin, drag + frame cost, hint, easy clear with hook, first clear once, rearrange, normal clear, hard view`);
  await ctx.close();
}

await run('412x915', 412, 915, true);
await run('1280x800', 1280, 800, false);
await browser.close();
console.log('ok knotUntangle e2e');
