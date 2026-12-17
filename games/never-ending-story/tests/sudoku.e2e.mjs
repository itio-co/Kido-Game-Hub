// Sudoku lab (GAME-0011): GOD opens it by its #/play route; intro (how-to only), a board with notes and highlights,
// hint (cancel is free, accept fills and counts), the score on the HUD and result, loss at the profile's mistake limit,
// a 3-star win, resume after reload, a hard board.
// /api is mocked. 390x844 touch. Not in npm test (needs a browser and a static or Vite server):
//   BASE=http://127.0.0.1:4741/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-sudoku/shots node tests/sudoku.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { labPuzzle } from '../src/modules/sudoku/boards.ts';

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
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', locale: 'th-TH' });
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
  // park the GOD bubble top-right by the status bar, off the board and keypad
  localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.97, y: 0.06 }));
  sessionStorage.setItem('seeded', '1');
}, [seed]);

let n = 0;
const shot = async (label) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, String(++n).padStart(2, '0') + '-' + label + '.png') });
};
const stage = page.locator('[data-testid="sdk-stage"]');
const cell = (c) => page.locator('[data-testid="sdk-cell"][data-cell="' + c + '"]');
const key = (d) => page.locator('[data-testid="sdk-key"][data-value="' + d + '"]');
const open = async () => {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  await page.evaluate(() => { window.location.hash = '#/play/sudoku'; });
  await page.locator('[data-testid="sdk-intro"]').waitFor({ timeout: 20000 });
};
const scoreNum = async (id) => Number((await page.locator('[data-testid="' + id + '"]').innerText()).replace(/\D+/g, ''));
const noOverflow = async (label) => {
  const o = await page.evaluate(() => {
    const s = document.querySelector('[data-testid="sdk-stage"]');
    const b = document.querySelector('[data-testid="sdk-board"]').getBoundingClientRect();
    const k = document.querySelector('[data-testid="sdk-keys"]')?.getBoundingClientRect();
    return { sw: s.scrollWidth, w: s.clientWidth, sh: s.scrollHeight, h: s.clientHeight, board: b.width, keysBottom: k?.bottom ?? 0, vh: innerHeight };
  });
  assert.ok(o.sw <= o.w + 1 && o.sh <= o.h + 1, label + ': stage overflows ' + JSON.stringify(o));
  assert.ok(o.board >= 340, label + ': board too small ' + JSON.stringify(o));
  assert.ok(o.keysBottom <= o.vh, label + ': keypad off screen ' + JSON.stringify(o));
};

// 1. intro: how-to only, difficulty + profile pickers
await open();
assert.equal(await page.locator('[data-testid="sdk-howto"] li').count(), 3, 'three how-to lines');
assert.match(await page.locator('[data-testid="sdk-rules"]').innerText(), /ไม่มีแพ้/, 'easy profile: no loss');
await page.locator('[data-testid="sdk-diff-btn"][data-diff="normal"]').click();
assert.equal(await page.locator('[data-testid="sdk-diff-btn"][data-diff="normal"]').innerText(), 'ปานกลาง', 'normal shows ปานกลาง');
assert.match(await page.locator('[data-testid="sdk-rules"]').innerText(), /ผิดครบ 5 ครั้งแพ้ · คำใบ้ไม่จำกัด/, 'normal profile line: unlimited hints');
await shot('lab-intro');

// 2. a normal board in play: select, notes, a right number, same-number highlight
const normal = labPuzzle('normal', 1);
await page.locator('[data-testid="sdk-start"]').click();
await page.locator('[data-testid="sdk-board"]').waitFor();
assert.equal(await stage.getAttribute('data-phase'), 'play');
const empties = normal.givens.map((g, i) => (g ? -1 : i)).filter((i) => i >= 0);
await cell(empties[1]).click();
await page.locator('[data-testid="sdk-pencil"]').click();
for (const d of [1, 4, 7]) await key(d).click();
await cell(empties[2]).click();
for (const d of [2, 5]) await key(d).click();
assert.equal(await page.locator('[data-testid="sdk-notes"]').count(), 2, 'two cells with notes');
await page.locator('[data-testid="sdk-pencil"]').click();
await cell(empties[0]).click();
await key(normal.solution[empties[0]]).click();
assert.equal(await cell(empties[0]).getAttribute('data-value'), String(normal.solution[empties[0]]), 'placed');
assert.equal(await stage.getAttribute('data-mistakes'), '0');
assert.ok(await page.locator('.sdk-cell.same').count() > 1, 'same-number highlight');
assert.ok(await page.locator('.sdk-cell.unit').count() >= 20, 'row/col/box highlight');
await noOverflow('play');
const hud0 = await scoreNum('sdk-score');
assert.ok(hud0 > 1500 && hud0 <= 2000, 'normal HUD score starts near 2000: ' + hud0);
await shot('board-in-play');

// 3. hint: cancel is free, accept fills and counts one
await page.locator('[data-testid="sdk-hint-btn"]').click();
await page.locator('[data-testid="sdk-hint"]').waitFor();
assert.ok((await page.locator('[data-testid="sdk-hint-why"]').innerText()).length > 10, 'a reason');
assert.equal(await page.locator('.sdk-cell.hinted').count(), 1, 'one target cell');
const target = Number(await page.locator('.sdk-cell.hinted').getAttribute('data-cell'));
assert.equal(await cell(target).getAttribute('data-value'), '0', 'not filled yet');
await shot('hint-dialog');
await page.locator('[data-testid="sdk-hint-cancel"]').click();
assert.equal(await stage.getAttribute('data-hints'), '0', 'cancel does not count');
const hudCancel = await scoreNum('sdk-score');
assert.ok(hud0 - hudCancel < 30, 'cancel costs no score: ' + hud0 + ' -> ' + hudCancel);
await page.locator('[data-testid="sdk-hint-btn"]').click();
await page.locator('[data-testid="sdk-hint-accept"]').click();
assert.equal(await stage.getAttribute('data-hints'), '1', 'accept counts');
assert.notEqual(await cell(target).getAttribute('data-value'), '0', 'accept fills');
const hudHint = await scoreNum('sdk-score');
assert.ok(hudCancel - hudHint >= 99 && hudCancel - hudHint < 130, 'an accepted hint costs 100: ' + hudCancel + ' -> ' + hudHint);

// 4. resume after reload
await page.reload({ waitUntil: 'domcontentloaded' });
await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
await page.evaluate(() => { window.location.hash = '#/play/sudoku'; });
await page.locator('[data-testid="sdk-resume"]').click();
assert.equal(await stage.getAttribute('data-hints'), '1', 'resumed run keeps hints');
assert.notEqual(await cell(target).getAttribute('data-value'), '0', 'resumed run keeps the board');

// 5. loss at 5 mistakes (normal profile)
const free = empties.find((c) => c !== target && c !== empties[0]);
await cell(free).click();
const wrong = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => d !== normal.solution[free]);
for (let i = 0; i < 5; i++) await key(wrong[i]).click();
await page.locator('[data-testid="sdk-lose"]').waitFor();
assert.equal(await page.locator('[data-testid="sdk-stars"]').getAttribute('data-stars'), '0', 'loss = 0 stars');
assert.equal(await scoreNum('sdk-final-score'), 0, 'loss = score 0');
await shot('loss-screen');

// 6. a 3-star win on easy board 1
await page.locator('[data-testid="sdk-close"]').click();
await open();
await page.locator('[data-testid="sdk-diff-btn"][data-diff="easy"]').click();
await page.locator('[data-testid="sdk-start"]').click();
await page.locator('[data-testid="sdk-board"]').waitFor();
const easy = labPuzzle('easy', 1);
for (let c = 0; c < 81; c++) {
  if (easy.givens[c]) continue;
  await cell(c).click();
  await key(easy.solution[c]).click();
}
await page.locator('[data-testid="sdk-win"]').waitFor();
assert.equal(await page.locator('[data-testid="sdk-stars"]').getAttribute('data-stars'), '3', 'clean fast win = 3 stars');
const winScore = await scoreNum('sdk-final-score');
assert.ok(winScore > 900 && winScore <= 1000, 'easy clean win score near 1000: ' + winScore);
await shot('win-screen');
// 7. a hard board
await page.locator('[data-testid="sdk-close"]').click();
const fc = page.locator('[data-testid="first-clear-continue"], [data-testid="mg-first-clear"] button');
if (await fc.count()) await fc.first().click();
await open();
await page.locator('[data-testid="sdk-diff-btn"][data-diff="hard"]').click();
await page.locator('[data-testid="sdk-start"]').click();
await page.locator('[data-testid="sdk-board"]').waitFor();
assert.equal(await stage.getAttribute('data-difficulty'), 'hard');
const hardHud = await scoreNum('sdk-score');
assert.ok(hardHud > 2500 && hardHud <= 3000, 'hard HUD score starts near 3000: ' + hardHud);
await noOverflow('hard');
await shot('hard-board');
assert.deepEqual(errors, [], 'no page errors');
await browser.close();
console.log('ok sudoku e2e');
