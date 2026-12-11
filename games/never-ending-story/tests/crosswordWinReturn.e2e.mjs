// Crossword win → Continue inside the event returns to a RENDERED Uncle Mek scene (story nes-crossword-win-blank-screen).
// Tester (iPhone): after "Well done!" → Continue, header/back/hint/bottom buttons showed but the scene was blank.
// Needs `vite preview` of a build. Run under both engines (iPhone profile for WebKit):
//   BASE=http://127.0.0.1:4331/ ENGINE=webkit   SHOTS=/workspace/nes-shots-crossword-blank node --experimental-strip-types tests/crosswordWinReturn.e2e.mjs
//   BASE=http://127.0.0.1:4331/ ENGINE=chromium CHROME=/usr/bin/google-chrome-stable   ...
// FIRST_CLEAR=1 / 0 runs only the first-clear-page / repeat-clear variant (default: both).
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit, devices } from 'playwright';
import { CROSS_PUZZLES, cellId, cells } from '../src/modules/crossword/puzzle.ts';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const ENGINE = process.env.ENGINE ?? 'chromium';
const VIEWPORT = { width: 412, height: 915 };

const browser = ENGINE === 'webkit'
  ? await webkit.launch()
  : await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });

function save(achievements) {
  return JSON.stringify({
    version: 1,
    player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original' } },
    knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
    caseState: { facts: {} },
    flow: {
      evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false,
      difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], clearedPuzzles: [],
      achievements,
      nav: { screen: 'uncle', history: ['player-room', 'event-select', 'living-room'], slot: 'now', page: 0, talkSlug: null, context: 'event', schema: 2, practice: false },
    },
  });
}

async function shot(page, name) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${ENGINE}-${name}.png`), type: 'png' });
}

/** The scene must actually be visible: stage opaque, image decoded and sized, hotspot present. */
async function sceneState(page) {
  return page.evaluate(() => {
    const stage = document.querySelector('.stage');
    const img = document.querySelector('.stage .photo img');
    const hit = document.querySelector('.stage .photo circle.hit');
    const r = img?.getBoundingClientRect();
    return {
      fading: !!stage?.classList.contains('is-fading'),
      opacity: stage ? Number(getComputedStyle(stage).opacity) : -1,
      img: !!img,
      decoded: !!img && img.complete && img.naturalWidth > 0,
      w: Math.round(r?.width ?? 0),
      h: Math.round(r?.height ?? 0),
      hit: !!hit,
      spots: document.querySelectorAll('.stage .photo circle.hit').length,
    };
  });
}

async function run(firstClear) {
  const label = firstClear ? 'firstclear' : 'repeat';
  // A pre-granted first-clear achievement skips FirstClearPage (the "repeat" variant).
  const achievements = firstClear ? [] : ['first-clear:cross'];
  const ctx = await browser.newContext(
    ENGINE === 'webkit'
      ? { ...devices['iPhone 13'], viewport: VIEWPORT }
      : { viewport: VIEWPORT, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  );
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', (route) => route.abort());
  await page.addInitScript(([s]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    sessionStorage.setItem('seeded', '1');
  }, [save(achievements)]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="dialog"]', { timeout: 20000 });
  await page.waitForFunction(() => document.querySelector('.stage .photo img')?.complete, null, { timeout: 15000 });
  const before = await sceneState(page);
  assert.ok(before.decoded && before.hit, `scene visible before crossword (${label}) ${JSON.stringify(before)}`);
  await shot(page, `${label}-1-before-crossword`);

  await page.getByRole('button', { name: 'ช่วยเติมครอสเวิร์ด' }).click();
  await page.waitForSelector('[data-testid="crossword-grid"]', { timeout: 15000 });
  await page.waitForFunction(() => !document.querySelector('.stage.is-fading'), null, { timeout: 5000 });

  // Identify the dealt puzzle from its clues, then fill every cell from the tray.
  const clues = await page.locator('[data-testid="crossword-clues"] .txt').allTextContents();
  const puzzle = CROSS_PUZZLES.find((p) => p.words.every((w) => clues.includes(w.clueTh)) && p.words.length === clues.length);
  assert.ok(puzzle, `puzzle for clues ${JSON.stringify(clues)}`);
  const cellButtons = page.locator('[data-testid="crossword-grid"] button.cwc');
  let i = 0;
  const order = [];
  puzzle.rows.forEach((row, r) => cells(row).forEach((ch, c) => { if (ch !== '#') order.push({ ch, id: cellId(r, c) }); }));
  for (const { ch } of order) {
    await cellButtons.nth(i).click();
    const key = page.locator(`[data-testid="crossword-keys"] button[aria-label="${ch}"]:not([disabled])`).first();
    await key.click();
    i += 1;
  }
  await page.locator('[data-testid="crossword-submit"]').click();
  await page.locator('[data-testid="minigame-win-dialog"]').waitFor({ timeout: 10000 });
  await page.waitForTimeout(400);
  await shot(page, `${label}-2-well-done`);

  await page.locator('[data-testid="minigame-win-continue"]').click();
  if (firstClear) {
    await page.locator('[data-testid="first-clear-continue"]').waitFor({ timeout: 5000 });
    await shot(page, `${label}-3-first-clear-page`);
    await page.locator('[data-testid="first-clear-continue"]').click();
  }
  try {
    await page.waitForSelector('[data-testid="dialog"]', { timeout: 10000 });
  } catch (e) {
    await shot(page, `${label}-FAIL-no-dialog`);
    throw new Error(`no Uncle Mek dialog after Continue; scene=${JSON.stringify(await sceneState(page))}`, { cause: e });
  }
  // Let every fade/timer settle, then the scene must be there and stay there.
  for (const ms of [0, 400, 1500]) {
    await page.waitForTimeout(ms);
    const s = await sceneState(page);
    assert.equal(s.fading, false, `stage stuck fading ${JSON.stringify(s)}`);
    assert.equal(s.opacity, 1, `stage opaque ${JSON.stringify(s)}`);
    assert.ok(s.img && s.decoded, `scene image rendered ${JSON.stringify(s)}`);
    assert.ok(s.w > 300 && s.h > 400, `scene image has size ${JSON.stringify(s)}`);
    assert.ok(s.hit, `scene hotspots rendered ${JSON.stringify(s)}`);
  }
  assert.match(await page.locator('[data-testid="dialog"]').innerText(), /กล่องที่ติดรูปดาว/, 'Uncle Mek thank-you dialog');
  await shot(page, `${label}-4-after-continue`);
  assert.deepEqual(errors, [], `page errors ${errors.join(' | ')}`);
  await ctx.close();
  console.log(`ok ${ENGINE} ${label}`);
}

const variants = process.env.FIRST_CLEAR === '1' ? [true] : process.env.FIRST_CLEAR === '0' ? [false] : [true, false];
for (const firstClear of variants) await run(firstClear);
await browser.close();
console.log(`crosswordWinReturn e2e (${ENGINE}) passed`);
