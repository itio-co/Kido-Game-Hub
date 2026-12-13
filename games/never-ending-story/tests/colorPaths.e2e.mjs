// Color Paths lab (GDP-0011): GOD opens it from the practice list / #/play route, drags paths, cuts, hints, clears, first clear.
// /api is mocked. 412x915 (touch) and 1280x800. Not in `npm test` (needs a browser and a static or Vite server):
//   BASE=http://127.0.0.1:4731/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-color-paths node tests/colorPaths.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { solve, solved } from '../src/modules/color-paths/paths.ts';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const LEVELS = JSON.parse(readFileSync(new URL('../src/modules/color-paths/levels.json', import.meta.url), 'utf8'));
const mkSeed = (screen) => JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
    difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
    nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, screen, history: [], context: 'hub' },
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
  const seedFor = async (screen) => page.addInitScript(([s]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    // park the GOD bubble on the right edge, clear of the board and buttons
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.97, y: 0.965 }));
    sessionStorage.setItem('seeded', '1');
  }, [mkSeed(screen)]);
  let n = 0;
  const shot = async (label) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(SHOTS, `${name}-${String(++n).padStart(2, '0')}-${label}.png`) });
  };
  const stage = page.locator('[data-testid="cp-stage"]');
  const attr = async (a) => stage.getAttribute(a);
  const paths = async () => JSON.parse(await page.locator('[data-testid="cp-board"]').getAttribute('data-paths'));
  const noOverflow = async (label) => {
    const o = await page.evaluate(() => {
      const s = document.querySelector('[data-testid="cp-stage"]');
      const b = document.querySelector('[data-testid="cp-board"]')?.getBoundingClientRect();
      const r = s?.getBoundingClientRect();
      return s ? { sw: s.scrollWidth, w: s.clientWidth, sh: s.scrollHeight, h: s.clientHeight, board: b && { l: b.left, t: b.top, r: b.right, b: b.bottom }, stage: r && { l: r.left, t: r.top, r: r.right, b: r.bottom } } : null;
    });
    assert.ok(o && o.sw <= o.w + 1 && o.sh <= o.h + 1, `${name} ${label}: stage overflows ${JSON.stringify(o)}`);
    assert.ok(o.board.l >= o.stage.l - 1 && o.board.r <= o.stage.r + 1 && o.board.t >= o.stage.t - 1 && o.board.b <= o.stage.b + 1, `${name} ${label}: board outside the stage ${JSON.stringify(o)}`);
    assert.ok(o.board.r - o.board.l >= 200 && o.board.b - o.board.t >= 200, `${name} ${label}: board too small ${JSON.stringify(o)}`);
  };
  const titleClear = async () => {
    const r = await page.evaluate(() => {
      const box = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
      return { a: box(document.querySelector('[data-testid="game-status-title"]')), b: box(document.querySelector('[data-testid="god-float"]')) };
    });
    const { a, b } = r;
    assert.ok(!(a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t), `${name}: GOD bubble covers the lab title ${JSON.stringify(r)}`);
  };
  /** Centre of a grid cell in page coordinates. */
  const centerOf = async (cell) => {
    const b = await page.locator(`[data-testid="cp-cell"][data-cell="${cell}"]`).boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  /** Press on the first cell and drag through the rest (a real finger/mouse), optionally leaving the pointer down. */
  const drag = async (cells, hold = false) => {
    const p0 = await centerOf(cells[0]);
    await page.mouse.move(p0.x, p0.y);
    await page.mouse.down();
    for (const c of cells.slice(1)) { const p = await centerOf(c); await page.mouse.move(p.x, p.y, { steps: 3 }); }
    if (!hold) await page.mouse.up();
  };
  const drawLevel = async (id, sol) => {
    for (const p of LEVELS[id].pairs) await drag(sol[p.id]);
  };
  const phase = () => attr('data-phase');

  await seedFor('player-room');
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  // No Lab button: the game opens from the practice list for a role with lab:view (here by its #/play route).
  await page.evaluate(() => { window.location.hash = '#/play/color-paths'; });

  // Intro: how-to only (no story, no stars/hints), level picker, GOD bubble clear
  await page.locator('[data-testid="cp-intro"]').waitFor({ timeout: 20000 });
  assert.equal(await page.locator('[data-testid="lab-badge"]').count(), 0, 'no LAB badge on the play screen');
  const lvl = (id) => page.locator(`[data-testid="cp-level-btn"][data-level="${id}"]`);
  const selected = () => page.locator('[data-testid="cp-level"]').getAttribute('data-selected');
  const lockedFlags = async () => page.locator('[data-testid="cp-level-btn"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-locked') === 'true'));
  assert.equal(await selected(), 'l1');
  assert.equal(await page.locator('[data-testid="cp-level-btn"]').count(), 100, '100 levels in the picker');
  // Sequential levels: a fresh player sees only level 1 open; the rest show a lock and are dimmed
  const fresh = await lockedFlags();
  assert.ok(fresh[0] === false && fresh.slice(1).every(Boolean), 'fresh: only level 1 open');
  assert.equal(await lvl('l2').locator('.cp-lock').innerText(), '🔒', 'locked level shows a lock icon');
  assert.ok(Number(await lvl('l5').evaluate((e) => getComputedStyle(e).opacity)) < 0.6, 'locked level is dimmed');
  await lvl('l5').click({ force: true });
  assert.equal(await selected(), 'l1', 'a locked level cannot be picked');
  assert.match(await page.locator('[data-testid="cp-lock-msg"]').innerText(), /ผ่านด่าน 4 ก่อน/, 'locked tap explains');
  await shot('intro-locked');
  const howto = await page.locator('[data-testid="cp-howto"]').innerText();
  assert.match(howto, /ลากทางจากแต่ละรูปไปหารูปคู่ของมัน/);
  assert.match(howto, /ทางห้ามตัดกัน/);
  assert.equal(await page.locator('[data-testid="cp-howto"] li').count(), 2, 'two how-to lines');
  assert.ok(!/[123] ดาว|คำใบ้|ไม่มีแพ้/.test(howto), 'intro how-to has no star, hint or no-lose line');
  assert.equal(await page.locator('[data-testid="cp-accept"]').innerText(), 'เริ่มเล่น');
  // close is rightmost in the lab header
  assert.equal(await page.locator('[data-testid="lab-close"]').count(), 0);
  assert.ok(await page.locator('[data-testid="game-status-back"]').count());
  await titleClear();
  await shot('intro');
  await page.locator('[data-testid="cp-accept"]').click();
  await stage.and(page.locator('[data-phase="play"]')).waitFor({ timeout: 5000 });
  // level 1 of the 100-level ladder: 4x4 with 3 colours
  const W1 = LEVELS.l1.w, N1 = W1 * LEVELS.l1.h, K1 = LEVELS.l1.pairs.length;
  assert.equal(await page.locator('[data-testid="cp-end"]').count(), 2 * K1, 'two ends per pair');
  assert.equal(await page.locator('[data-testid="cp-cell"]').count(), N1);
  assert.equal(new Set(await page.locator('[data-testid="cp-end"]').evaluateAll((els) => els.map((e) => e.dataset.shape))).size, K1, 'one shape per pair');
  assert.match(await page.locator('[data-testid="cp-status"]').innerText(), new RegExp(`เชื่อมแล้ว 0/${K1}[\\s\\S]*ช่อง 0/${N1}`));
  assert.equal(await page.locator('[data-testid="cp-hint"]').count(), 1, 'hint button on a level with hints');
  await noOverflow('play');
  await shot('play-start');

  // Drag: c1 half way, finger still down (mid-play shot), then lift; the path stays
  const sol1 = LEVELS.l1.solution;
  await drag(sol1.c1.slice(0, 4), true);
  assert.deepEqual((await paths()).c1, sol1.c1.slice(0, 4), 'path follows the finger');
  assert.equal(await page.locator('[data-testid="cp-path"][data-color="c1"]').count(), 1);
  await shot('mid-drag');
  await page.mouse.up();
  assert.deepEqual((await paths()).c1, sol1.c1.slice(0, 4), 'path stays after lifting');
  // resume from the tip (press a path cell) and finish c1: joined
  await drag(sol1.c1.slice(3));
  assert.deepEqual((await paths()).c1, sol1.c1, 'resumed from the tip and joined');
  assert.equal(await attr('data-joined'), '1');
  assert.match(await page.locator('[data-testid="cp-msg"]').innerText(), /เชื่อมกันแล้ว/);

  // Cut: c2 dragged into the middle of c1's joined path cuts c1 back and takes the cell; the board never overlaps
  const ends = new Set(LEVELS.l1.pairs.flatMap((p) => [p.a, p.b]));
  const nbrs = (c) => [c - W1, c + W1, ...(c % W1 ? [c - 1] : []), ...(c % W1 < W1 - 1 ? [c + 1] : [])].filter((x) => x >= 0 && x < N1);
  const free = (c) => !sol1.c1.includes(c) && (!ends.has(c) || c === LEVELS.l1.pairs[1].a);
  const bfs = (crossAt) => { // shortest free route from c2's start to a free neighbour of the cut cell
    const from = LEVELS.l1.pairs[1].a, prev = new Map([[from, -1]]), queue = [from];
    while (queue.length) {
      const c = queue.shift();
      if (nbrs(c).includes(crossAt)) { const out = []; for (let x = c; x !== -1; x = prev.get(x)) out.unshift(x); return out; }
      for (const m of nbrs(c)) if (!prev.has(m) && free(m)) { prev.set(m, c); queue.push(m); }
    }
    return null;
  };
  const idx = [3, 2, 4, 1].find((i) => bfs(sol1.c1[i]));
  assert.ok(idx, 'a free route to a cut cell exists');
  const crossAt = sol1.c1[idx];
  const way = bfs(crossAt);
  await drag([...way, crossAt]);
  const cutPaths = await paths();
  assert.equal(cutPaths.c2.at(-1), crossAt, 'c2 took the cell');
  assert.ok(!cutPaths.c1.includes(crossAt) && cutPaths.c1.length === idx, 'c1 was cut back to the cell before');
  assert.equal(await attr('data-joined'), '0', 'the cut path lost its join');
  assert.match(await page.locator('[data-testid="cp-msg"]').innerText(), /ตัดกันไม่ได้/);
  await shot('cut');
  const seen = new Set();
  for (const cs of Object.values(cutPaths)) for (const c of cs) { assert.ok(!seen.has(c), 'no overlap'); seen.add(c); }
  // a foreign end blocks: c2's tip dragged onto the start of c1's twin does not enter it
  await drag([crossAt, LEVELS.l1.pairs[0].b]);
  assert.ok(!(await paths()).c2.includes(LEVELS.l1.pairs[0].b), 'another colour\'s end is never entered');

  // Tap on a start clears that colour
  await page.locator(`[data-testid="cp-cell"][data-cell="${LEVELS.l1.pairs[0].a}"]`).click();
  assert.equal((await paths()).c1.length, 1, 'tap on a start clears the colour');
  // Reset clears everything
  await page.locator('[data-testid="cp-reset"]').click();
  assert.deepEqual(await paths(), {}, 'clear all');
  assert.equal(await attr('data-hints'), '0');

  // Clear level 1 with no hint: 3 stars
  await drawLevel('l1', sol1);
  await stage.and(page.locator('[data-phase="reveal"]')).waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="cp-stars"] .on').count(), 3, 'no hint -> 3 stars');
  assert.match(await page.locator('[data-testid="cp-result"]').innerText(), new RegExp(`ได้ 3 ดาว · เชื่อมครบ ${K1} คู่`));
  assert.equal(await page.locator('[data-testid="lab-meta"]').count(), 0);
  assert.match(await page.locator('[data-testid="cp-result"]').innerText(), /ได้ 3 ดาว/);
  await noOverflow('reveal');
  await shot('clear-3stars');
  // close is the last button of the result card
  const order = await page.locator('[data-testid="cp-reveal"] button').evaluateAll((els) => els.map((e) => e.dataset.testid));
  assert.equal(order[order.length - 1], 'cp-close', 'close is the last button');

  // First clear shows the shared achievement page once
  await page.locator('[data-testid="cp-retry"]').click();
  await page.locator('[data-testid="first-clear-page"]').waitFor({ timeout: 5000 });
  const saved = await page.evaluate(() => localStorage.getItem('nesg.player.v1'));
  assert.ok(saved.includes('first-clear:color-paths'), 'first clear saved');
  await shot('first-clear-unlock');
  await page.locator('[data-testid="first-clear-continue"]').click();
  await stage.and(page.locator('[data-phase="play"]')).waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="first-clear-page"]').count(), 0);

  // Level 2 by hints: the ghost route shows, hints are counted, following them clears; stars follow the shared hint rule
  await drawLevel('l1', sol1); // second clear, no first-clear page this time
  await stage.and(page.locator('[data-phase="reveal"]')).waitFor({ timeout: 5000 });
  await page.locator('[data-testid="cp-again"]').click();
  await stage.and(page.locator('[data-phase="play"][data-level="l2"]')).waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="first-clear-page"]').count(), 0, 'first clear page only once');
  await page.locator('[data-testid="cp-hint"]').click();
  assert.equal(await page.locator('[data-testid="cp-hint-line"]').count(), 1, 'ghost route drawn');
  assert.equal(await attr('data-hints'), '1');
  await shot('hint');
  for (let i = 0; i < 8 && (await phase()) === 'play'; i++) {
    if (await page.locator('[data-testid="cp-hint-line"]').count() === 0) await page.locator('[data-testid="cp-hint"]').click();
    const pts = await page.locator('[data-testid="cp-hint-line"]').getAttribute('points');
    const color = await page.locator('[data-testid="cp-hint-line"]').getAttribute('data-color');
    // the hint draws as the stored route of the hinted colour; replay it as a drag
    const cells = pts.split(' ').map((pt) => { const [x, y] = pt.split(',').map(Number); return Math.floor(y / 100) * LEVELS.l2.w + Math.floor(x / 100); });
    await drag(cells);
    assert.ok(color);
  }
  await stage.and(page.locator('[data-phase="reveal"]')).waitFor({ timeout: 5000 });
  const hintsUsed = Number(await attr('data-hints'));
  const expected = hintsUsed === 0 ? 3 : hintsUsed === 1 ? 2 : 1;
  assert.equal(await page.locator('[data-testid="cp-stars"] .on').count(), expected, `${hintsUsed} hints -> ${expected} stars`);
  await shot(`clear-${expected}star-hints`);

  // A cover-every-cell level (l10, 5x5): clear without covering every cell -> at most 2 stars and a note; then fill it -> 3
  const FILL = 'l10', NF = LEVELS[FILL].w * LEVELS[FILL].h;
  assert.ok(LEVELS[FILL].fill);
  await page.locator('[data-testid="cp-again"]').click();
  await stage.and(page.locator('[data-phase="play"][data-level="l3"]')).waitFor({ timeout: 5000 });
  await page.locator('[data-testid="game-status-back"]').click();
  await page.evaluate(() => { window.location.hash = '#/play/color-paths'; });
  await page.locator('[data-testid="cp-intro"]').waitFor({ timeout: 8000 });
  // levels 1 and 2 were cleared above, so 3 is open and 4..100 stay locked
  const afterTwo = await lockedFlags();
  assert.ok(afterTwo.slice(0, 3).every((x) => !x) && afterTwo.slice(3).every(Boolean), 'after clearing 1 and 2: levels 1-3 open');
  assert.ok(Number(await lvl('l1').getAttribute('data-stars')) >= 1, 'cleared level 1 shows its stars and stays replayable');
  await lvl('l10').click({ force: true });
  assert.notEqual(await selected(), FILL, 'level 10 is locked before level 9 is cleared');
  // seed clears of levels 3..9 (as if played earlier), then reopen
  await page.evaluate(() => {
    const b = JSON.parse(localStorage.getItem('nesg.minigame-best.v1') ?? '{}');
    for (let n = 3; n <= 9; n++) b[`color-paths:practice:${n}`] = { timeMs: 1000, stars: 1 };
    localStorage.setItem('nesg.minigame-best.v1', JSON.stringify(b));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { window.location.hash = '#/play/color-paths'; });
  await page.locator('[data-testid="cp-intro"]').waitFor({ timeout: 8000 });
  assert.equal(await selected(), FILL, 'picker lands on the next uncleared level (10)');
  const afterNine = await lockedFlags();
  assert.ok(afterNine.slice(0, 10).every((x) => !x) && afterNine.slice(10).every(Boolean), 'levels 1-10 open');
  await lvl('l2').click();
  assert.equal(await selected(), 'l2', 'a cleared level can be picked again');
  await lvl(FILL).click();
  await page.locator('[data-testid="cp-accept"]').click();
  await stage.and(page.locator(`[data-phase="play"][data-level="${FILL}"]`)).waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="cp-cell"]').count(), NF);
  await noOverflow('fill-play');
  const partial = solve(LEVELS[FILL], { fill: false });
  assert.ok(partial && solved(LEVELS[FILL], partial));
  const covered = Object.values(partial).reduce((a, p) => a + p.length, 0);
  assert.ok(covered < NF, 'the non-fill solution leaves cells uncovered');
  await drawLevel(FILL, partial);
  await stage.and(page.locator('[data-phase="reveal"]')).waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="cp-stars"] .on').count(), 2, 'fill level, not filled -> 2 stars');
  assert.match(await page.locator('[data-testid="cp-result"]').innerText(), /ปูให้เต็มทุกช่องจะได้ดาวที่ 3/);
  await noOverflow('fill-2star');
  await shot('fill-clear-2stars-not-filled');
  await page.locator('[data-testid="cp-retry"]').click();
  await stage.and(page.locator(`[data-phase="play"][data-level="${FILL}"]`)).waitFor({ timeout: 5000 });
  await drawLevel(FILL, LEVELS[FILL].solution);
  await stage.and(page.locator('[data-phase="reveal"]')).waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="cp-stars"] .on').count(), 3, 'fill level, filled, no hint -> 3 stars');
  assert.match(await page.locator('[data-testid="cp-result"]').innerText(), /ปูเต็มทุกช่อง/);
  await shot('fill-clear-3stars-filled');
  await page.locator('[data-testid="cp-again"]').click();
  await stage.and(page.locator('[data-phase="play"][data-level="l11"]')).waitFor({ timeout: 5000 });

  // Level 100 (9x9) fits the screen and its stored answer scores 3 stars
  await page.locator('[data-testid="game-status-back"]').click();
  await page.evaluate(() => { window.location.hash = '#/play/color-paths'; });
  await page.locator('[data-testid="cp-intro"]').waitFor({ timeout: 8000 });
  // skipped ahead earlier (levels 1-10 cleared, plus 50): cleared levels stay open, the first gap (11) is open
  await page.evaluate(() => {
    const b = JSON.parse(localStorage.getItem('nesg.minigame-best.v1') ?? '{}');
    for (let n = 1; n <= 99; n++) b[`color-paths:practice:${n}`] = { timeMs: 1000, stars: 2 };
    localStorage.setItem('nesg.minigame-best.v1', JSON.stringify(b));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { window.location.hash = '#/play/color-paths'; });
  await page.locator('[data-testid="cp-intro"]').waitFor({ timeout: 8000 });
  await lvl('l100').click();
  assert.equal(await selected(), 'l100');
  await shot('intro-l100');
  await page.locator('[data-testid="cp-accept"]').click();
  await stage.and(page.locator('[data-phase="play"][data-level="l100"]')).waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="cp-cell"]').count(), 81);
  await noOverflow('l100-play');
  await page.locator('[data-testid="cp-hint"]').click();
  assert.equal(await page.locator('[data-testid="cp-hint-line"]').count(), 1, 'a hint answers on the biggest board');
  await page.locator('[data-testid="game-status-back"]').click();
  await page.evaluate(() => { window.location.hash = '#/play/color-paths'; });
  await page.locator('[data-testid="cp-intro"]').waitFor({ timeout: 8000 });
  await lvl('l100').click();
  await page.locator('[data-testid="cp-accept"]').click();
  await stage.and(page.locator('[data-phase="play"][data-level="l100"]')).waitFor({ timeout: 5000 });
  await drawLevel('l100', LEVELS.l100.solution);
  await stage.and(page.locator('[data-phase="reveal"]')).waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="cp-stars"] .on').count(), 3, '9x9 clear, 3 stars');
  await shot('l100-clear-3stars');
  await page.locator('[data-testid="cp-close"]').click();
  await page.locator('[data-testid="cp-stage"]').waitFor({ state: 'detached', timeout: 5000 });

  assert.deepEqual(errors, [], `${name}: no page errors`);
  await ctx.close();

  // Practice list: the card shows for GOD with a LAB badge, opens the game
  const ctx2 = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block', locale: 'th-TH' });
  const p2 = await ctx2.newPage();
  await p2.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/god/me')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'super_god', via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use'] }) });
    return route.abort();
  });
  await p2.addInitScript(([s]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.9, y: 0.9 }));
    sessionStorage.setItem('seeded', '1');
  }, [mkSeed('practice')]);
  await p2.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p2.locator('.pgrid').waitFor({ timeout: 20000 });
  const chip = p2.locator('[data-testid="practice-chip-lab"]');
  await chip.waitFor({ timeout: 20000 });
  await (mobile ? chip.tap() : chip.click());
  const card = p2.locator('.gcardwrap[data-game="color-paths"]');
  await card.waitFor({ timeout: 5000 });
  assert.equal(await card.locator('[data-testid="gcard-lab"]').innerText(), 'LAB');
  assert.notEqual(await card.locator('.gic').innerText(), '🔒');
  await card.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await p2.waitForTimeout(500);
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p2.screenshot({ path: join(SHOTS, `${name}-lab-list.png`) }); }
  await (mobile ? card.locator('.gcard').tap() : card.locator('.gcard').click());
  await p2.locator('[data-testid="cp-intro"]').waitFor({ timeout: 8000 });
  await ctx2.close();
  console.log(`ok ${name}`);
}

await run('412x915', 412, 915, true);
await run('1280x800', 1280, 800, false);
await browser.close();
console.log('colorPaths e2e ok');
