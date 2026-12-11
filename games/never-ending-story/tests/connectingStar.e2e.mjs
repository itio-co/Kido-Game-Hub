// Connecting Star lab (GDP-0002, one-stroke rule): GOD opens it from the GOD float Lab menu and clears one constellation in one
// stroke (drag across stars, taps, undo, start over; a reused line and a line from a star that is not the end star are refused);
// the figure is checked automatically (no Check button); a win shows Replay (restart this level);
// constellation stickers are awarded by the item module; the first clear grants first-clear:connecting-star and shows the shared achievement page. /api is mocked.
// 412x915 (real touch events through CDP) and 1280x800 (mouse). Not in `npm test` (needs a browser and a static or Vite server):
//   BASE=http://127.0.0.1:4391/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-connecting-star node tests/connectingStar.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const PUZZLES = JSON.parse(readFileSync(new URL('../src/modules/connecting-star/constellations.json', import.meta.url), 'utf8'));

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

/** An Euler path through the edges (start at an odd star if there is one), as star indices. */
function eulerTrail(edges) {
  const deg = new Map();
  for (const [a, b] of edges) { deg.set(a, (deg.get(a) ?? 0) + 1); deg.set(b, (deg.get(b) ?? 0) + 1); }
  const odd = [...deg].filter(([, n]) => n % 2).map(([v]) => v);
  const go = (at, left) => {
    if (!left.length) return [at];
    for (let i = 0; i < left.length; i++) {
      const [a, b] = left[i];
      if (a !== at && b !== at) continue;
      const rest = go(a === at ? b : a, left.filter((_, j) => j !== i));
      if (rest) return [at, ...rest];
    }
    return null;
  };
  for (const v of [...odd, ...deg.keys()]) { const t = go(v, edges); if (t) return t; }
  throw new Error('no Euler path');
}

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function run(name, width, height, mobile) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block', locale: 'th-TH' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => { errors.push(String(e)); if (process.env.DEBUG) console.error(String(e)); });
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/god/me')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use'] }) });
    return route.abort();
  });
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    // park the GOD bubble on the lab header so it never sits on a star
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.02, y: 0.0 }));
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
    const o = await page.evaluate(() => { const s = document.querySelector('[data-testid="cs-stage"]'); return s ? { sw: s.scrollWidth, w: s.clientWidth, sh: s.scrollHeight, h: s.clientHeight } : null; });
    assert.ok(o && o.sw <= o.w + 1 && o.sh <= o.h + 1, `${name} ${label}: stage overflows ${JSON.stringify(o)}`);
  };

  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  const float = page.locator('[data-testid="god-float"]');
  await float.waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  // No Lab button: the game opens from the practice list for a role with lab:view (here by its #/play route).
  await page.evaluate(() => { window.location.hash = '#/play/connecting-star'; });

  // Intro: how-to (no story), difficulty, constellation picker
  await page.locator('[data-testid="cs-intro"]').waitFor({ timeout: 20000 });
  assert.equal(await page.locator('[data-testid="lab-badge"]').count(), 0, 'no LAB badge on the play screen');
  assert.equal(await page.locator('[data-testid="cs-puzzle"]').inputValue(), 'house', 'lab opens on the easy house');
  const howto = await page.locator('[data-testid="cs-howto"]').innerText();
  assert.match(howto, /ลากเส้นผ่านดาวทุกดวงในครั้งเดียว/);
  assert.match(howto, /ห้ามยกนิ้ว ห้ามลากทับเส้นเดิม/);
  assert.ok(!/[123] ดาว|คำใบ้|ไม่มีแพ้/.test(howto), 'intro how-to has no star, hint or no-lose line');
  assert.equal(await page.locator('[data-testid="cs-accept"]').innerText(), 'เริ่มเล่น');
  await shot('intro');
  await page.locator('[data-testid="cs-accept"]').click();
  await page.locator('[data-testid="cs-lie"]').waitFor();
  await shot('lie-down');
  await page.locator('[data-testid="cs-stage"][data-phase="play"]').waitFor({ timeout: 5000 });

  // Play: house on easy (outline + name, 2 decoys). Hint button sits at the right of the name bar.
  const P = PUZZLES.house;
  assert.equal(await page.locator('[data-testid="cs-star"]').count(), P.stars.length + 2);
  assert.match(await page.locator('[data-testid="cs-name"]').innerText(), /บ้าน/);
  assert.equal(await page.locator('[data-testid="cs-outline"] line').count(), P.edges.length, 'easy shows the faint outline');
  const hintBox = await page.locator('[data-testid="cs-hint"]').boundingBox();
  const nameBox = await page.locator('[data-testid="cs-name"]').boundingBox();
  assert.ok(hintBox.x > nameBox.x, 'hint is right of the name');
  await noOverflow('play');
  await shot('play-empty');

  const center = async (i) => { const b = await page.locator(`[data-star="${i}"] .dot`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const cdp = mobile ? await ctx.newCDPSession(page) : null;
  /** Drag through the given star indices in one press: real touch on the phone run, mouse on desktop. */
  const drag = async (stars) => {
    const pts = [];
    for (const i of stars) pts.push(await center(i));
    const path = [pts[0]];
    for (let k = 1; k < pts.length; k++) for (let j = 1; j <= 8; j++) path.push([pts[k - 1][0] + ((pts[k][0] - pts[k - 1][0]) * j) / 8, pts[k - 1][1] + ((pts[k][1] - pts[k - 1][1]) * j) / 8]);
    if (cdp) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: path[0][0], y: path[0][1] }] });
      for (const [x, y] of path.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await page.mouse.move(path[0][0], path[0][1]);
      await page.mouse.down();
      for (const [x, y] of path.slice(1)) await page.mouse.move(x, y);
      await page.mouse.up();
    }
    await page.waitForTimeout(120);
  };
  const tap = async (i) => { const l = page.locator(`[data-star="${i}"] .dot`); await (mobile ? l.tap() : l.click()); await page.waitForTimeout(120); };
  const lineKeys = () => page.locator('[data-testid="cs-line"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-line')));
  const endStar = () => page.locator('.star.picked').evaluateAll((els) => els.map((e) => e.getAttribute('data-star')));
  const msgText = () => page.locator('[data-testid="cs-msg"]').innerText();

  // house: edges 0-1 0-2 1-2 1-3 2-4 3-4, odd stars 1 and 2 -> a one-stroke path starts at 1 or 2
  assert.match(await msgText(), /เส้นเดียว/, 'help line explains the one-stroke rule');
  // 0) hint 1 blinks a valid start star (an odd one)
  await page.locator('[data-testid="cs-hint"]').click();
  assert.equal(await page.locator('.star.blink').count(), 1, 'hint 1 blinks a start star');
  const blinkStar = Number(await page.locator('.star.blink').getAttribute('data-star'));
  assert.ok([1, 2].includes(blinkStar), `hint 1 start is an odd star, got ${blinkStar}`);
  assert.match(await page.locator('[data-testid="cs-hint"]').innerText(), /\(2\)/);
  await shot('hint-blink');
  // 1) start at the blinking star 1 and drag to star 0 in one press
  await drag([1, 0]);
  assert.deepEqual(await lineKeys(), ['0-1'], 'drag draws a line');
  assert.deepEqual(await endStar(), ['0'], 'the end star is lit');
  assert.equal(await page.locator('.star.blink').count(), 0, 'blink stops once drawing starts');
  await shot('first-line');
  // 2) lifting the finger did not fail anything: the same line again is refused (shake + message), nothing drawn
  await drag([0, 1]);
  assert.match(await msgText(), /ลากไปแล้ว/, 'reused line: message');
  assert.equal(await page.locator('.lines line.flash').count(), 1, 'reused line: the line flashes');
  assert.deepEqual(await lineKeys(), ['0-1'], 'reused line draws nothing');
  await shot('refused-reuse');
  // tapping a star that would repeat the line is refused too
  await tap(1);
  assert.deepEqual(await lineKeys(), ['0-1'], 'tap on a repeat draws nothing');
  // 3) a line that starts from a star that is not the end star is refused
  await drag([3, 4]);
  assert.match(await msgText(), /เริ่มจากดาวที่เรืองอยู่/, 'line from a non-end star: message');
  assert.deepEqual(await lineKeys(), ['0-1'], 'line from a non-end star draws nothing');
  assert.deepEqual(await endStar(), ['0'], 'end star unchanged');
  await shot('refused-not-end');
  // 4) incomplete stroke stays in play: there is no Check button
  assert.equal(await page.locator('[data-testid="cs-check"]').count(), 0, 'no manual check button');
  assert.equal(await page.locator('[data-testid="cs-stage"]').getAttribute('data-phase'), 'play', 'incomplete stroke does not auto-win');
  // 5) start over clears the stroke; any star starts again
  await page.locator('[data-testid="cs-restart"]').click();
  assert.deepEqual(await lineKeys(), [], 'start over clears the lines');
  assert.deepEqual(await endStar(), [], 'start over clears the end star');
  await tap(1);
  assert.deepEqual(await endStar(), ['1'], 'a tap starts the stroke at any star');
  // 6) tap star to star: 1-0, 0-2, 2-1
  await tap(0); await tap(2); await tap(1);
  assert.deepEqual(await lineKeys(), ['0-1', '0-2', '1-2']);
  // 7) a wrong line onto a decoy, then undo moves the end back
  const decoy = P.stars.length;
  await tap(decoy);
  assert.equal((await lineKeys()).length, 4);
  assert.deepEqual(await endStar(), [String(decoy)]);
  await page.locator('[data-testid="cs-undo"]').click();
  assert.deepEqual(await lineKeys(), ['0-1', '0-2', '1-2'], 'undo removes the last line');
  assert.deepEqual(await endStar(), ['1'], 'undo moves the end back');
  // 8) one continuous drag across stars: 1 -> 3 -> 4, still in play; the last line (4-2) auto-wins
  await drag([1, 3, 4]);
  assert.deepEqual(await lineKeys(), ['0-1', '0-2', '1-2', '1-3', '3-4'], 'one drag draws several lines');
  await noOverflow('play');
  await shot('play-done');
  await drag([4, 2]);

  // Win: auto-check as the last line is drawn — glowing figure, stars from hints (1 hint = 2 stars), sticker from the item module
  await page.locator('[data-testid="cs-reveal"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="cs-check"]').count(), 0, 'no check button on the win screen');
  assert.equal(await page.locator('[data-testid="cs-stars"] .on').count(), 2);
  assert.match(await page.locator('[data-testid="item-reward"]').innerText(), /กลุ่มดาวบ้าน/);
  assert.doesNotMatch(await page.locator('[data-testid="item-reward"]').innerText(), /ได้สติกเกอร์/);
  assert.equal(await page.locator('[data-testid="item-reward"]').getAttribute('data-slug'), 'cs-house');
  assert.equal(await page.locator('[data-testid="lab-meta"]').count(), 0);
  assert.match(await page.locator('[data-testid="cs-result"]').innerText(), /ได้ 2 ดาว/);
  const savedWin = await page.evaluate(() => localStorage.getItem('nesg.player.v1') ?? '');
  assert.ok(savedWin.includes('cs-house'), 'item module stored the house sticker in the save');
  await noOverflow('reveal');
  await shot('win');

  // Replay restarts this level (after the shared first-clear page)
  assert.match(await page.locator('[data-testid="minigame-win-replay"]').innerText(), /เล่นอีกครั้ง/);
  await page.locator('[data-testid="minigame-win-replay"]').click();
  await page.locator('[data-testid="first-clear-page"]').waitFor({ timeout: 5000 });
  await shot('first-clear');
  const saved = await page.evaluate(() => localStorage.getItem('nesg.player.v1') ?? '');
  assert.ok(saved.includes('first-clear:connecting-star'), 'first clear is in the save');
  await page.locator('[data-testid="first-clear-page"] button').first().click();
  await page.locator('[data-testid="cs-stage"][data-phase="play"][data-puzzle="house"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="cs-check"]').count(), 0, 'no check button after replay');
  await shot('replay-house');

  // Next constellation still works; second clear (fish) auto-wins; no first-clear page again
  // Back to the win of house? We are in play of house. Use the intro? We need to win again or open next from a win.
  // Finish house once more (no hints this time? hints reset on start()) then Next.
  // After start() the lie phase may already have become play (waited above).
  await tap(1); await tap(0); await tap(2); await tap(1);
  await drag([1, 3, 4, 2]);
  await page.locator('[data-testid="cs-reveal"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="item-reward"]').getAttribute('data-granted'), '0', 'repeat house win does not grant a second sticker');
  await page.locator('[data-testid="cs-again"]').click();
  await page.locator('[data-testid="cs-stage"][data-phase="play"][data-puzzle="fish"]').waitFor({ timeout: 5000 });
  await shot('next-fish');

  const trail = eulerTrail(PUZZLES.fish.edges);
  assert.equal(trail.length, PUZZLES.fish.edges.length + 1);
  await tap(trail[0]);
  for (const s2 of trail.slice(1)) await tap(s2);
  await page.locator('[data-testid="cs-reveal"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="cs-stars"] .on').count(), 3);
  assert.match(await page.locator('[data-testid="item-reward"]').innerText(), /กลุ่มดาวปลา/);
  await page.locator('[data-testid="cs-close"]').click();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('[data-testid="first-clear-page"]').count(), 0, 'page only once');
  assert.deepEqual(errors, [], 'no page errors');
  console.log(`ok ${name}: lab entry, one stroke by drag + taps, reused line and non-end start refused, undo, start over, hint, auto-check, item-module sticker, replay, first clear once`);
  await ctx.close();
}

await run('412x915', 412, 915, true);
await run('1280x800', 1280, 800, false);
await browser.close();
console.log('ok connectingStar e2e');
