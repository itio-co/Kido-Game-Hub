// Meawdoku lab (GAME-0014): GOD opens #/play/meawdoku; how-to, hamdoku tap / double-tap / drag,
// hint cancel is free and accept counts, resume, a loss at 3 mackerel, and a 3-star win.
// Star checklist on the win dialog and rules sheet, replay adds only the star delta, lobby star bank.
// /api is mocked. 390x844 touch. Not in npm test (needs a browser):
//   BASE=http://127.0.0.1:4173/ CHROME=/usr/bin/google-chrome-stable node tests/meawdoku.e2e.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { labPuzzle } from '../src/modules/meawdoku/boards.ts';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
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
await page.addInitScript((s) => {
  if (sessionStorage.getItem('seeded')) return;
  localStorage.setItem('nesg.player.v1', s);
  localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.97, y: 0.06 }));
  sessionStorage.setItem('seeded', '1');
}, seed);

const stage = page.locator('[data-testid="mwd-stage"]');
const cell = (c) => page.locator('[data-testid="mwd-cell"][data-cell="' + c + '"]');
const open = async () => {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  await page.evaluate(() => { window.location.hash = '#/play/meawdoku'; });
  await page.locator('[data-testid="mwd-intro"]').waitFor({ timeout: 20000 });
};
const scoreNum = async (id) => Number((await page.locator('[data-testid="' + id + '"]').innerText()).replace(/\D+/g, ''));

await open();
assert.equal(await page.locator('[data-testid="mwd-intro"] [data-testid="mwd-rule"]').count(), 3, 'three rule icons on the intro');
assert.equal(await page.locator('[data-testid="mwd-howto"] li').count(), 5, 'each tip is its own bullet');
assert.match(await page.locator('[data-testid="mwd-howto"]').innerText(), /ปลาทู/, 'a wrong cat costs a mackerel');
assert.doesNotMatch(await page.locator('[data-testid="mwd-howto"]').innerText(), /ตั้งค่า/, 'sound tip is not in the list');
assert.equal(await stage.getAttribute('data-sfx'), 'ready', 'sound buffers preloaded on the intro');
await page.locator('[data-testid="mwd-diff-btn"][data-diff="normal"]').click();
assert.match(await page.locator('[data-testid="mwd-diff-btn"][data-diff="normal"]').innerText(), /^ปานกลาง/, 'normal shows ปานกลาง');
assert.match(await page.locator('[data-testid="mwd-rules"]').innerText(), /8×8/, 'normal is 8×8');
assert.match(await page.locator('[data-testid="mwd-rules"]').innerText(), /ปลาทู 3 ตัว/, 'three mackerel');
assert.match(await page.locator('[data-testid="mwd-rules"]').innerText(), /คำใบ้ไม่จำกัด/, 'unlimited hints');

const easy = labPuzzle('easy', 1);
const row0 = [0, 1, 2, 3, 4, 5].filter((c) => c !== easy.solution[0]);
const wrong = row0[0];
const dragA = row0[1];
const dragB = row0[2];
await page.locator('[data-testid="mwd-diff-btn"][data-diff="easy"]').click();
await page.locator('[data-testid="mwd-start"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
assert.equal(await stage.getAttribute('data-phase'), 'play');
assert.equal(await page.locator('[data-testid="mwd-strip"] [data-testid="mwd-rule"]').count(), 3, 'three rule cards above the board');
await cell(wrong).click();
await page.waitForTimeout(400);
assert.equal(await cell(wrong).getAttribute('data-mark'), '1', 'a single tap becomes X');
assert.equal(await stage.getAttribute('data-mistakes'), '0', 'X is not a mistake');
const catCell = easy.solution[0];
await cell(catCell).click({ clickCount: 2, delay: 40 });
await page.waitForTimeout(200);
assert.equal(await cell(catCell).getAttribute('data-mark'), '2', 'double tap places the cat');
assert.equal(await stage.getAttribute('data-mistakes'), '0');

const box = await cell(dragA).boundingBox();
const box2 = await cell(dragB).boundingBox();
assert.ok(box && box2, 'drag cells');
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(200);
assert.equal(await cell(dragA).getAttribute('data-mark'), '1', 'drag marks the first cell');
assert.equal(await cell(dragB).getAttribute('data-mark'), '1', 'drag marks the next cell');

await page.locator('[data-testid="mwd-hint-btn"]').click();
await page.locator('[data-testid="mwd-hint"]').waitFor();
assert.ok((await page.locator('[data-testid="mwd-hint-why"]').innerText()).length > 8, 'a reason');
const hud0 = await scoreNum('mwd-score');
await page.locator('[data-testid="mwd-hint-cancel"]').click();
assert.equal(await stage.getAttribute('data-hints'), '0', 'cancel does not count');
const hudCancel = await scoreNum('mwd-score');
assert.ok(Math.abs(hud0 - hudCancel) < 30, 'cancel costs no score');
await page.locator('[data-testid="mwd-hint-btn"]').click();
await page.locator('[data-testid="mwd-hint-accept"]').click();
assert.equal(await stage.getAttribute('data-hints'), '1', 'accept counts');

await page.reload({ waitUntil: 'domcontentloaded' });
await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
await page.evaluate(() => { window.location.hash = '#/play/meawdoku'; });
await page.locator('[data-testid="mwd-resume"]').click();
assert.equal(await stage.getAttribute('data-hints'), '1', 'resume keeps the hint');
assert.equal(await cell(catCell).getAttribute('data-mark'), '2', 'resume keeps the cat');

await cell(wrong).click({ clickCount: 2, delay: 40 });
await cell(wrong).click({ clickCount: 2, delay: 40 });
await cell(wrong).click({ clickCount: 2, delay: 40 });
await page.locator('[data-testid="mwd-lose"]').waitFor();
assert.equal(await page.locator('[data-testid="mwd-stars"]').getAttribute('data-stars'), '0', 'loss is 0 stars');
assert.equal(await scoreNum('mwd-final-score'), 0, 'loss score is 0');
assert.equal(await page.locator('[data-testid="mwd-lives"]').getAttribute('data-left'), '0', 'no mackerel left');

await page.locator('[data-testid="mwd-close"]').click();
await open();
await page.locator('[data-testid="mwd-diff-btn"][data-diff="easy"]').click();
await page.locator('[data-testid="mwd-start"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
for (let row = 0; row < easy.size; row++) {
  await cell(row * easy.size + easy.solution[row]).click({ clickCount: 2, delay: 30 });
}
await page.locator('[data-testid="mwd-win"]').waitFor({ timeout: 8000 });
assert.equal(await page.locator('[data-testid="mwd-stars"]').getAttribute('data-stars'), '3', 'clean fast win is 3 stars');
const finalScore = await scoreNum('mwd-final-score');
assert.ok(finalScore > 900 && finalScore <= 1000, 'easy score near 1000: ' + finalScore);
// --- star checklist + star bank (nes-meawdoku-star-checklist-bank) ---
const bankTotal = async () => Number(await page.locator('[data-testid="mwd-star-bank"]').getAttribute('data-total'));
const diffStars = async (d) => Number(await page.locator('[data-testid="mwd-diff-stars"][data-diff="' + d + '"]').getAttribute('data-stars'));
const checks = async () => page.locator('[data-testid="mwd-star-check"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-check') + ':' + e.getAttribute('data-earned')));
const newStars = async () => (await page.locator('[data-testid="mwd-star-new"]').count()) ? Number(await page.locator('[data-testid="mwd-star-new"]').getAttribute('data-delta')) : 0;
const storedBank = async () => page.evaluate(() => JSON.parse(localStorage.getItem('nes.meawdoku.lab.v1') || '{}'));
const toLobby = async () => {
  await page.locator('[data-testid="mwd-close"]').click();
  await open();
};
const solve = async (p, skip = []) => {
  for (let row = 0; row < p.size; row++) {
    if (skip.includes(row)) continue;
    await cell(row * p.size + p.solution[row]).click({ clickCount: 2, delay: 30 });
  }
};
const wrongIn = (p, row) => row * p.size + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].slice(0, p.size).filter((c) => c !== p.solution[row])[0];

// Fresh device with an older save (no star bank) keeps its board numbers and starts the bank at 0.
await page.evaluate(() => { localStorage.setItem('nes.meawdoku.lab.v1', JSON.stringify({ difficulty: 'easy', profile: '', boards: { easy: 1, normal: 1, hard: 1 } })); localStorage.removeItem('nes.meawdoku.run.v1'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await open();
assert.equal(await bankTotal(), 0, 'old save without a bank starts at 0 stars');
assert.deepEqual([await diffStars('easy'), await diffStars('normal'), await diffStars('hard')], [0, 0, 0], 'per-difficulty stars start at 0');

// Rules sheet lists the star conditions before finishing a board.
await page.locator('[data-testid="mwd-open-howto"]').click();
await page.locator('[data-testid="mwd-help-stars"]').waitFor();
assert.match(await page.locator('[data-testid="mwd-help-stars-title"]').innerText(), /เงื่อนไขการได้ดาว/, 'rules sheet has the star section');
assert.deepEqual((await page.locator('[data-testid="mwd-help-stars"] li').allInnerTexts()).map((s) => s.replace(/^★\s*/, '').trim()), ['1. ผ่านกระดาน', '2. ไม่เสียปลาทู', '3. ไม่ใช้คำใบ้'], 'easy star conditions');
await page.locator('[data-testid="mwd-help-close"]').click();

// Easy board 1: one mistake + one hint → 1 star.
await page.locator('[data-testid="mwd-diff-btn"][data-diff="easy"]').click();
await page.locator('[data-testid="mwd-start"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
assert.equal(await stage.getAttribute('data-board'), '1');
await cell(wrongIn(easy, 1)).click({ clickCount: 2, delay: 40 });
await page.waitForTimeout(200);
await page.locator('[data-testid="mwd-hint-btn"]').click();
await page.locator('[data-testid="mwd-hint-accept"]').click();
await page.waitForTimeout(200);
await solve(easy);
await page.locator('[data-testid="mwd-win"]').waitFor({ timeout: 8000 });
assert.equal(await page.locator('[data-testid="mwd-stars"]').getAttribute('data-stars'), '1', 'mistake + hint → 1 star');
assert.deepEqual(await checks(), ['clear:true', 'clean:false', 'goal:false'], 'checklist shows which stars were missed');
assert.equal(await newStars(), 1, 'first win 1 star → +1 new star');

// Replay the same board clean → 3 stars, only +2.
await page.locator('[data-testid="mwd-retry"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
assert.equal(await stage.getAttribute('data-board'), '1', 'retry replays the same board');
await solve(easy);
await page.locator('[data-testid="mwd-win"]').waitFor({ timeout: 8000 });
assert.equal(await page.locator('[data-testid="mwd-stars"]').getAttribute('data-stars'), '3', 'clean easy win is 3 stars');
assert.deepEqual(await checks(), ['clear:true', 'clean:true', 'goal:true'], 'all three conditions met');
assert.equal(await newStars(), 2, 'replay to 3 stars → +2');

// Replay 3 stars again → no new stars.
await page.locator('[data-testid="mwd-retry"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
await solve(easy);
await page.locator('[data-testid="mwd-win"]').waitFor({ timeout: 8000 });
assert.equal(await page.locator('[data-testid="mwd-stars"]').getAttribute('data-stars'), '3');
assert.equal(await newStars(), 0, 'replay 3 stars again → +0');
let savedPrefs = await storedBank();
assert.deepEqual(savedPrefs.starBest.easy, { 1: 3 }, 'bank keeps best 3 for easy board 1');
assert.equal(savedPrefs.boards.easy, 1, 'board number kept');

// Normal: a hint costs the goal star; the checklist names the target time.
await toLobby();
assert.equal(await bankTotal(), 3, 'lobby total after easy board 1');
await page.locator('[data-testid="mwd-diff-btn"][data-diff="normal"]').click();
await page.locator('[data-testid="mwd-open-howto"]').click();
await page.locator('[data-testid="mwd-help-stars"]').waitFor();
assert.match((await page.locator('[data-testid="mwd-help-stars"] li').allInnerTexts())[2], /ไม่ใช้คำใบ้และทัน 6 นาที/, 'normal goal names 6 min');
await page.locator('[data-testid="mwd-help-close"]').click();
await page.locator('[data-testid="mwd-start"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
const normal = labPuzzle('normal', 1);
await page.locator('[data-testid="mwd-hint-btn"]').click();
await page.locator('[data-testid="mwd-hint-accept"]').click();
await page.waitForTimeout(200);
await solve(normal);
await page.locator('[data-testid="mwd-win"]').waitFor({ timeout: 8000 });
assert.equal(await page.locator('[data-testid="mwd-stars"]').getAttribute('data-stars'), '2', 'normal with a hint → 2 stars');
assert.deepEqual(await checks(), ['clear:true', 'clean:true', 'goal:false'], 'normal goal missed');
assert.match((await page.locator('[data-testid="mwd-star-check"][data-check="goal"]').innerText()), /ไม่ใช้คำใบ้และทัน 6 นาที/, 'win checklist names the target time');
assert.equal(await newStars(), 2, 'normal first win 2 stars → +2');

// A loss adds nothing.
await page.locator('[data-testid="mwd-next"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
const normal2 = labPuzzle('normal', 2);
for (let i = 0; i < 3; i++) { await cell(wrongIn(normal2, 0)).click({ clickCount: 2, delay: 40 }); await page.waitForTimeout(150); }
await page.locator('[data-testid="mwd-lose"]').waitFor();
assert.equal(await page.locator('[data-testid="mwd-star-checks"]').count(), 0, 'loss dialog has no win checklist');

await toLobby();
assert.equal(await bankTotal(), 5, 'lobby total 3 + 2, loss adds nothing');
assert.equal(await diffStars('easy'), 3, 'easy stars 3');
assert.equal(await diffStars('normal'), 2, 'normal stars 2');
assert.equal(await diffStars('hard'), 0, 'hard stars 0');
await page.reload({ waitUntil: 'domcontentloaded' });
await open();
assert.equal(await bankTotal(), 5, 'bank survives a reload');
assert.equal(errors.length, 0, errors.join('\n'));
assert.equal(errors.length, 0, errors.join('\n'));
await browser.close();
console.log('meawdoku e2e ok');
