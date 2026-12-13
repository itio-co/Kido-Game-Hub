// Squirrel Go Nuts lab (GDP-0004): GOD opens it from the practice list / #/play route, plans routes, hits trees and the step budget, runs short plans,
// clears, home levels, hints, first clear. /api is mocked. 412x915 (touch) and 1280x800. Not in `npm test` (needs a browser and a static or Vite server):
//   BASE=http://127.0.0.1:4731/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-squirrel-go-nuts node tests/squirrelNuts.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const LEVELS = JSON.parse(readFileSync(new URL('../src/modules/squirrel-go-nuts/levels.json', import.meta.url), 'utf8'));
const startOf = (l) => l.rows.join('').indexOf('S');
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
  const stage = page.locator('[data-testid="sq-stage"]');
  const attr = async (a) => stage.getAttribute(a);
  const plan = async () => JSON.parse(await page.locator('[data-testid="sq-board"]').getAttribute('data-plan'));
  const msg = async () => page.locator('[data-testid="sq-msg"]').innerText();
  const noOverflow = async (label) => {
    const o = await page.evaluate(() => {
      const s = document.querySelector('[data-testid="sq-stage"]');
      const b = document.querySelector('[data-testid="sq-board"]')?.getBoundingClientRect();
      const r = s?.getBoundingClientRect();
      return s ? { sw: s.scrollWidth, w: s.clientWidth, sh: s.scrollHeight, h: s.clientHeight, board: b && { l: b.left, t: b.top, r: b.right, b: b.bottom }, stage: r && { l: r.left, t: r.top, r: r.right, b: r.bottom } } : null;
    });
    assert.ok(o && o.sw <= o.w + 1 && o.sh <= o.h + 1, `${name} ${label}: stage overflows ${JSON.stringify(o)}`);
    assert.ok(o.board.l >= o.stage.l - 1 && o.board.r <= o.stage.r + 1 && o.board.t >= o.stage.t - 1 && o.board.b <= o.stage.b + 1, `${name} ${label}: board outside the stage ${JSON.stringify(o)}`);
    assert.ok(o.board.r - o.board.l >= 200 && o.board.b - o.board.t >= 200, `${name} ${label}: board too small ${JSON.stringify(o)}`);
  };
  const buttonsReachable = async (label) => {
    // every control the player needs sits fully inside the stage (nothing pushed off the bottom)
    const bad = await page.evaluate(() => {
      const s = document.querySelector('[data-testid="sq-stage"]').getBoundingClientRect();
      return [...document.querySelectorAll('[data-testid="sq-stage"] button')].filter((b) => { const r = b.getBoundingClientRect(); return r.bottom > s.bottom + 1 || r.top < s.top - 1 || r.height < 36; }).map((b) => b.dataset.testid);
    });
    assert.deepEqual(bad, [], `${name} ${label}: buttons inside the stage and tall enough`);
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
    const b = await page.locator(`[data-testid="sq-cell"][data-cell="${cell}"]`).boundingBox();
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
  const planLevel = async (id) => { const l = LEVELS[id]; await drag([startOf(l), ...l.solution]); };
  const runAndWait = async (phaseAfter) => {
    await page.locator('[data-testid="sq-run"]').click();
    await stage.and(page.locator('[data-phase="run"]')).waitFor({ timeout: 3000 });
    await stage.and(page.locator(`[data-phase="${phaseAfter}"]`)).waitFor({ timeout: 20000 });
  };
  const phase = () => attr('data-phase');
  const lvl = (id) => page.locator(`[data-testid="sq-level-btn"][data-level="${id}"]`);
  const selected = () => page.locator('[data-testid="sq-level"]').getAttribute('data-selected');
  const lockedFlags = async () => page.locator('[data-testid="sq-level-btn"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-locked') === 'true'));
  // Sequential levels: to reach level n in a test, seed clears of levels 1..n-1 (as if played earlier) and reopen.
  const goto = async (id) => {
    const n = Number(id.slice(1));
    await page.evaluate((n) => {
      const b = JSON.parse(localStorage.getItem('nesg.minigame-best.v1') ?? '{}');
      for (let k = 1; k < n; k++) if (!b[`squirrel-go-nuts:practice:${k}`]) b[`squirrel-go-nuts:practice:${k}`] = { timeMs: 1000, stars: 1 };
      localStorage.setItem('nesg.minigame-best.v1', JSON.stringify(b));
    }, n);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.evaluate(() => { window.location.hash = '#/play/squirrel-go-nuts'; });
    await page.locator('[data-testid="sq-intro"]').waitFor({ timeout: 8000 });
    await lvl(id).click();
    await page.locator('[data-testid="sq-accept"]').click();
    await stage.and(page.locator(`[data-phase="play"][data-level="${id}"]`)).waitFor({ timeout: 5000 });
  };

  await seedFor('player-room');
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  // No Lab button: the game opens from the practice list for a role with lab:view (here by its #/play route).
  await page.evaluate(() => { window.location.hash = '#/play/squirrel-go-nuts'; });

  // Intro: how-to only (no story, no stars/hints), level picker, GOD bubble clear
  await page.locator('[data-testid="sq-intro"]').waitFor({ timeout: 20000 });
  assert.equal(await page.locator('[data-testid="lab-badge"]').count(), 0, 'no LAB badge on the play screen');
  assert.equal(await selected(), 'l1');
  assert.equal(await page.locator('[data-testid="sq-level-btn"]').count(), 100, '100 levels in the picker');
  const fresh = await lockedFlags();
  assert.ok(fresh[0] === false && fresh.slice(1).every(Boolean), 'fresh: only level 1 open');
  assert.equal(await lvl('l2').locator('.sq-lock').innerText(), '🔒', 'locked level shows a lock icon');
  assert.ok(Number(await lvl('l5').evaluate((e) => getComputedStyle(e).opacity)) < 0.6, 'locked level is dimmed');
  await lvl('l5').click({ force: true });
  assert.equal(await selected(), 'l1', 'a locked level cannot be picked');
  assert.match(await page.locator('[data-testid="sq-lock-msg"]').innerText(), /ผ่านด่าน 4 ก่อน/, 'locked tap explains');
  await shot('intro-locked');
  const howto = await page.locator('[data-testid="sq-howto"]').innerText();
  assert.match(howto, /วางเส้นทางให้กระรอกเก็บลูกไม้ครบภายในจำนวนก้าว/);
  assert.match(howto, /ลากจากรัง แล้วกดวิ่ง/);
  assert.equal(await page.locator('[data-testid="sq-howto"] li').count(), 2, 'two how-to lines');
  assert.ok(!/[123] ดาว|คำใบ้|ไม่มีแพ้/.test(howto), 'intro how-to has no star, hint or no-lose line');
  assert.equal(await page.locator('[data-testid="sq-accept"]').innerText(), 'เริ่มเล่น');
  // close is rightmost in the lab header
  assert.equal(await page.locator('[data-testid="lab-close"]').count(), 0);
  assert.ok(await page.locator('[data-testid="game-status-back"]').count());
  await titleClear();
  await shot('intro');
  await page.locator('[data-testid="sq-accept"]').click();

  // Play start: grid, trees, nest, nuts with their own art, status, hint button, Run disabled
  await stage.and(page.locator('[data-phase="play"]')).waitFor({ timeout: 5000 });
  const L1 = LEVELS.l1;
  assert.equal(await page.locator('[data-testid="sq-cell"]').count(), 25);
  assert.equal(await page.locator('[data-testid="sq-tree"]').count(), 2, 'two trees');
  assert.equal(await page.locator('[data-testid="sq-nest"]').count(), 1, 'one nest');
  assert.equal(await page.locator('[data-testid="sq-nut"]').count(), 2, 'two nuts');
  assert.equal(await page.locator('[data-testid="sq-squirrel"]').getAttribute('data-cell'), String(startOf(L1)), 'squirrel starts in the nest');
  assert.match(await page.locator('[data-testid="sq-status"]').innerText(), /ก้าว 0\/10[\s\S]*ลูกไม้ 0\/2/);
  assert.equal(await page.locator('[data-testid="sq-bonus-count"]').count(), 0, 'no bonus counter on a level without bonus nuts');
  assert.equal(await page.locator('[data-testid="sq-home-count"]').count(), 0, 'no home marker on a level without return');
  assert.equal(await page.locator('[data-testid="sq-hint"]').count(), 1, 'hint button on a level with hints');
  assert.equal(await page.locator('[data-testid="sq-run"]').isDisabled(), true, 'Run needs a plan');
  await noOverflow('play');
  await buttonsReachable('play');
  await shot('play-start');

  // Plan by dragging: finger still down mid-plan (mid-action shot), then lift; the plan stays
  const sol = L1.solution, nest = startOf(L1);
  await drag([nest, ...sol.slice(0, 4)], true);
  assert.deepEqual(await plan(), sol.slice(0, 4), 'plan follows the finger');
  assert.equal(await attr('data-steps'), '4');
  assert.equal(await page.locator('[data-testid="sq-tip"]').getAttribute('data-cell'), String(sol[3]), 'tip marks the end of the route');
  await shot('mid-plan');
  await page.mouse.up();
  assert.deepEqual(await plan(), sol.slice(0, 4), 'plan stays after lifting');
  assert.match(await page.locator('[data-testid="sq-status"]').innerText(), /ก้าว 4\/10/);
  // tap the tip takes a step back; Undo button takes another; resuming from the tip continues
  const tipCell = page.locator(`[data-testid="sq-cell"][data-cell="${sol[3]}"]`);
  await tipCell.click();
  assert.deepEqual(await plan(), sol.slice(0, 3), 'tap on the tip: one step back');
  await page.locator('[data-testid="sq-undo"]').click();
  assert.deepEqual(await plan(), sol.slice(0, 2), 'Undo: one step back');
  await drag([sol[1], ...sol.slice(2, 5)]);
  assert.deepEqual(await plan(), sol.slice(0, 5), 'resumed from the tip');
  // a tap on a cell next to the tip adds one step
  await page.locator(`[data-testid="sq-cell"][data-cell="${sol[5]}"]`).click();
  assert.deepEqual(await plan(), sol.slice(0, 6), 'tap next to the tip: one step forward');

  // Tree: dragging into a tree is refused with a note; the plan does not change
  const trees = await page.locator('[data-testid="sq-cell"][data-kind="tree"]').evaluateAll((els) => els.map((e) => Number(e.dataset.cell)));
  const before = await plan();
  const tip = before.at(-1);
  const W = 5;
  const nextToTree = trees.flatMap((t) => [t - 1, t + 1, t - W, t + W].filter((c) => c >= 0 && c < 25 && !trees.includes(c) && Math.abs((c % W) - (t % W)) + Math.abs(Math.floor(c / W) - Math.floor(t / W)) === 1).map((c) => ({ c, t })));
  await page.locator('[data-testid="sq-clear"]').click();
  assert.deepEqual(await plan(), [], 'Clear route');
  // walk the stored route up to the cell beside a tree on it, else just probe from the nest
  const probe = nextToTree.find(({ c }) => c === nest) ?? null;
  let treeProbe = probe;
  if (!treeProbe) {
    // find any tree adjacent to a cell of the stored route and walk there
    for (const t of trees) {
      const i = sol.findIndex((c) => Math.abs((c % W) - (t % W)) + Math.abs(Math.floor(c / W) - Math.floor(t / W)) === 1);
      if (i >= 0) { treeProbe = { c: sol[i], t, i }; break; }
    }
  }
  assert.ok(treeProbe, 'a tree beside the route');
  await drag([nest, ...sol.slice(0, (treeProbe.i ?? -1) + 1)]);
  const atTree = await plan();
  await drag([atTree.at(-1) ?? nest, treeProbe.t]);
  assert.deepEqual(await plan(), atTree, 'a tree is never entered');
  assert.match(await msg(), /มีต้นไม้ขวางอยู่/);
  await shot('tree-blocked');
  void tip;

  // Budget: fill every step back and forth, then one more is refused
  await page.locator('[data-testid="sq-clear"]').click();
  const nb = [nest + 1 < 25 && trees.every((t) => t !== nest + 1) && (nest % W) < W - 1 ? nest + 1 : nest - 1];
  const toggle = [];
  for (let i = 0; i < L1.steps; i++) toggle.push(i % 2 ? nest : nb[0]);
  await drag([nest, ...toggle]);
  assert.equal((await plan()).length, L1.steps, 'the plan fills the budget');
  assert.match(await page.locator('[data-testid="sq-status"]').innerText(), /ก้าว 10\/10/);
  await drag([(await plan()).at(-1), (await plan()).at(-1) === nest ? nb[0] : nest]);
  assert.equal((await plan()).length, L1.steps, 'no step beyond the budget');
  assert.match(await msg(), /ก้าวหมดแล้ว/);
  await shot('budget-full');

  // A short plan runs, falls short, the squirrel is back in the nest, the plan is kept, nothing lost
  await page.locator('[data-testid="sq-clear"]').click();
  await drag([nest, ...sol.slice(0, 2)]);
  await page.locator('[data-testid="sq-run"]').click();
  await stage.and(page.locator('[data-phase="run"]')).waitFor({ timeout: 3000 });
  assert.equal(await page.locator('[data-testid="sq-run"]').isDisabled(), true, 'Run locked while running');
  assert.equal(await page.locator('[data-testid="sq-hint"]').count(), 0, 'no hint while running');
  await stage.and(page.locator('[data-phase="play"]')).waitFor({ timeout: 8000 });
  assert.deepEqual(await plan(), sol.slice(0, 2), 'the plan is kept');
  assert.equal(await page.locator('[data-testid="sq-squirrel"]').getAttribute('data-cell'), String(nest), 'squirrel back in the nest');
  assert.match(await msg(), /ยังมีลูกไม้ตกค้าง/);
  assert.equal(await attr('data-runs'), '1');
  await shot('short-run-back-in-nest');

  // Clear level 1 with no hint: 3 stars; mid-run shot while the squirrel walks
  await page.locator('[data-testid="sq-clear"]').click();
  await planLevel('l1');
  assert.deepEqual(await plan(), sol);
  assert.equal(await attr('data-nuts'), '2', 'both nuts are on the plan (preview ticks)');
  assert.equal(await page.locator('[data-testid="sq-nut"].planned').count(), 2, 'planned nuts carry a mark');
  await shot('planned');
  await page.locator('[data-testid="sq-run"]').click();
  await stage.and(page.locator('[data-phase="run"]')).waitFor({ timeout: 3000 });
  await page.waitForTimeout(260 * 4 + 120);
  const mid = await page.locator('[data-testid="sq-squirrel"]').getAttribute('data-cell');
  assert.ok(mid !== String(nest), 'the squirrel is walking');
  await shot('mid-run');
  await stage.and(page.locator('[data-phase="reveal"]')).waitFor({ timeout: 15000 });
  assert.equal(await page.locator('[data-testid="sq-stars"] .on').count(), 3, 'no hint -> 3 stars');
  assert.match(await page.locator('[data-testid="sq-result"]').innerText(), /ได้ 3 ดาว · ใช้ 7 จาก 10 ก้าว/);
  assert.equal(await page.locator('[data-testid="lab-meta"]').count(), 0);
  assert.match(await page.locator('[data-testid="sq-result"]').innerText(), /ได้ 3 ดาว/);
  await noOverflow('reveal');
  await buttonsReachable('reveal');
  await shot('clear-3stars');
  const order = await page.locator('[data-testid="sq-reveal"] button').evaluateAll((els) => els.map((e) => e.dataset.testid));
  assert.equal(order[order.length - 1], 'sq-close', 'close is the last button');

  // First clear shows the shared achievement page once
  await page.locator('[data-testid="sq-retry"]').click();
  await page.locator('[data-testid="first-clear-page"]').waitFor({ timeout: 5000 });
  const saved = await page.evaluate(() => localStorage.getItem('nesg.player.v1'));
  assert.ok(saved.includes('first-clear:squirrel-go-nuts'), 'first clear saved');
  await shot('first-clear-unlock');
  await page.locator('[data-testid="first-clear-continue"]').click();
  await stage.and(page.locator('[data-phase="play"]')).waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="first-clear-page"]').count(), 0);
  await planLevel('l1'); // second clear, no first-clear page this time
  await runAndWait('reveal');
  await page.locator('[data-testid="sq-again"]').click();
  await stage.and(page.locator('[data-phase="play"][data-level="l2"]')).waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="first-clear-page"]').count(), 0, 'first clear page only once');

  // Level 2 by hints: the ghost route shows (a few steps), hints are counted, following them clears; stars follow the shared hint rule
  await page.locator('[data-testid="sq-hint"]').click();
  assert.equal(await page.locator('[data-testid="sq-hint-line"]').count(), 1, 'ghost route drawn');
  assert.equal(await attr('data-hints'), '1');
  assert.ok((await page.locator('[data-testid="sq-hint-line"]').getAttribute('points')).split(' ').length <= 5, 'a short hint (at most 4 steps)');
  assert.match(await msg(), /เส้นประ/);
  await shot('hint');
  const l2 = LEVELS.l2;
  for (let i = 0; i < 12 && Number(await attr('data-nuts')) < 3; i++) {
    if (await page.locator('[data-testid="sq-hint-line"]').count() === 0) await page.locator('[data-testid="sq-hint"]').click();
    const pts = await page.locator('[data-testid="sq-hint-line"]').getAttribute('points');
    // the hint draws as the next steps from the tip; replay it as a drag
    const cells = pts.split(' ').map((pt) => { const [x, y] = pt.split(',').map(Number); return Math.floor(y / 100) * 5 + Math.floor(x / 100); });
    await drag(cells);
  }
  assert.equal(await attr('data-nuts'), '3', 'hints led to every nut');
  assert.ok((await plan()).length <= l2.steps, 'within the budget');
  await runAndWait('reveal');
  const hintsUsed = Number(await attr('data-hints'));
  const expected = hintsUsed === 0 ? 3 : hintsUsed === 1 ? 2 : 1;
  assert.equal(await page.locator('[data-testid="sq-stars"] .on').count(), expected, `${hintsUsed} hints -> ${expected} stars`);
  await shot(`clear-${expected}star-hints`);

  // Sequential levels: levels 1 and 2 were cleared above, so the picker opens on level 3; 4.. are locked
  await page.locator('[data-testid="sq-close"]').click();
  await page.evaluate(() => { window.location.hash = '#/play/squirrel-go-nuts'; });
  await page.locator('[data-testid="sq-intro"]').waitFor({ timeout: 8000 });
  assert.equal(await selected(), 'l3', 'picker lands on the next uncleared level');
  const afterTwo = await lockedFlags();
  assert.ok(afterTwo.slice(0, 3).every((x) => !x) && afterTwo.slice(3).every(Boolean), 'after clearing 1 and 2: levels 1-3 open');
  assert.ok(Number(await lvl('l1').getAttribute('data-stars')) >= 1, 'cleared level 1 shows its stars and stays replayable');
  await lvl('l6').click({ force: true });
  assert.equal(await selected(), 'l3', 'level 6 is locked before level 5 is cleared');
  await lvl('l1').click();
  assert.equal(await selected(), 'l1', 'a cleared level can be picked again');

  // A wasteful plan: the hint says to clear it and shows the way from the nest
  await goto('l6');
  assert.equal(await page.locator('[data-testid="sq-cell"]').count(), 49);
  assert.equal(await page.locator('[data-testid="sq-bonus-count"]').count(), 1, 'bonus counter on a level with bonus nuts');
  assert.equal(await page.locator('[data-testid="sq-home-count"]').count(), 1, 'home marker on a return level');
  assert.equal(await page.locator('[data-testid="sq-bonus"]').count(), 3, 'three bonus nuts, each with its own art');
  assert.notEqual(await page.locator('[data-testid="sq-bonus"] text').first().textContent(), await page.locator('[data-testid="sq-nut"] text').first().textContent(), 'bonus nut looks different from a nut');
  await noOverflow('l6-play');
  await buttonsReachable('l6-play');
  await shot('l6-play-start');
  const l6 = LEVELS.l6, n6 = startOf(l6);
  const out = l6.solution[0];
  await drag([n6, ...Array.from({ length: l6.steps - 2 }, (_, i) => (i % 2 ? n6 : out))]);
  await page.locator('[data-testid="sq-hint"]').click();
  assert.match(await msg(), /ล้างแล้วเดินตามเส้นประจากรัง/);
  assert.equal((await page.locator('[data-testid="sq-hint-line"]').getAttribute('points')).split(' ')[0], `${(n6 % 7) * 100 + 50},${Math.floor(n6 / 7) * 100 + 50}`, 'restart hint starts in the nest');
  await shot('hint-restart');
  await page.locator('[data-testid="sq-clear"]').click();

  // Home level (l4): collecting every nut but ending away from the nest falls short with its own message; the full route clears with the bonus line
  await page.locator('[data-testid="game-status-back"]').click();
  await goto('l4');
  const l4 = LEVELS.l4, n4 = startOf(l4);
  const end = l4.solution.length - 1;
  // the stored route minus its last stretch home: stop right after the last nut is taken
  const nutCells = l4.rows.join('').split('').flatMap((ch, i) => (ch === 'n' ? [i] : []));
  const lastNut = Math.max(...nutCells.map((c) => l4.solution.indexOf(c)));
  await drag([n4, ...l4.solution.slice(0, lastNut + 1)]);
  assert.match(await page.locator('[data-testid="sq-home-count"]').innerText(), /กลับรัง ·/, 'not home yet');
  await page.locator('[data-testid="sq-run"]').click();
  await stage.and(page.locator('[data-phase="play"]')).waitFor({ timeout: 20000 });
  assert.match(await msg(), /ต้องกลับถึงรังด้วย/);
  await shot('home-needed');
  await drag([l4.solution[lastNut], ...l4.solution.slice(lastNut + 1)]);
  assert.equal((await plan()).length, l4.solution.length);
  assert.match(await page.locator('[data-testid="sq-home-count"]').innerText(), /กลับรัง ✓/, 'home marker ticks');
  await shot('home-planned');
  await runAndWait('reveal');
  assert.equal(await page.locator('[data-testid="sq-stars"] .on').count(), 3);
  assert.match(await page.locator('[data-testid="sq-result"]').innerText(), /ลูกไม้โบนัส 2\/2/);
  void end;
  await shot('l4-clear');

  // Biggest level fits the screen and clears (squirrel crosses the whole board)
  await page.locator('[data-testid="sq-close"]').click();
  await goto('l6');
  await planLevel('l6');
  await noOverflow('l6-planned');
  await runAndWait('reveal');
  assert.equal(await page.locator('[data-testid="sq-stars"] .on').count(), 3, '7x7 clear');
  assert.match(await page.locator('[data-testid="sq-result"]').innerText(), /ลูกไม้โบนัส 3\/3/);
  await noOverflow('l6-reveal');
  await page.locator('[data-testid="sq-close"]').click();
  await page.locator('[data-testid="sq-stage"]').waitFor({ state: 'detached', timeout: 5000 });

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
  const card = p2.locator('.gcardwrap[data-game="squirrel-go-nuts"]');
  await card.waitFor({ timeout: 5000 });
  assert.equal(await card.locator('[data-testid="gcard-lab"]').innerText(), 'LAB');
  assert.notEqual(await card.locator('.gic').innerText(), '🔒');
  await card.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await p2.waitForTimeout(500);
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p2.screenshot({ path: join(SHOTS, `${name}-lab-list.png`) }); }
  await (mobile ? card.locator('.gcard').tap() : card.locator('.gcard').click());
  await p2.locator('[data-testid="sq-intro"]').waitFor({ timeout: 8000 });
  await ctx2.close();
  console.log(`ok ${name}`);
}

await run('412x915', 412, 915, true);
await run('1280x800', 1280, 800, false);
await browser.close();
console.log('squirrelNuts e2e ok');
