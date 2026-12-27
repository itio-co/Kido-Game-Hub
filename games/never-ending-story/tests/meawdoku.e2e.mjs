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

// season-fish 0.1.3 (Revision 4): a Meawdoku win that drew seasonal fish shows the leftover summary, then the card draw,
// before the score summary (mwd-win). Step through both when they appear; a win with no fish shows mwd-win directly.
async function reachWinSummary(page, timeout = 8000) {
  const win = page.locator('[data-testid="mwd-win"]');
  const leftover = page.locator('[data-testid="season-leftover"]');
  const cards = page.locator('[data-testid="season-card-draw"]');
  await win.or(leftover).or(cards).first().waitFor({ timeout });
  if (await leftover.isVisible()) {
    await page.locator('[data-testid="season-leftover-continue"]').click();
    await cards.or(win).first().waitFor({ timeout });
  }
  if (await cards.isVisible()) {
    await page.locator('[data-testid="season-card-draw-continue"]').click({ timeout });
  }
  await win.waitFor({ timeout });
}

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', locale: 'th-TH' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.route('**/api/**', async (route) => {
  const url = new URL(route.request().url());
  if (url.pathname.endsWith('/api/god/me')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use', 'feature:share-every-game'] }) });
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
// Full-screen Lobby: no dialog wrapper, and the rule icons / tip bullets moved off the Lobby face into the how-to sheet (?).
assert.equal(await page.locator('.mg-lab-dialog [data-testid="mwd-intro"]').count(), 0, 'Lobby is not a dialog');
assert.equal(await page.locator('[data-testid="mwd-intro"] [data-testid="mwd-rule"]').count(), 0, 'no rule icons on the Lobby face');
assert.equal(await page.locator('[data-testid="mwd-intro"] [data-testid="mwd-howto"]').count(), 0, 'no tip bullets on the Lobby face');
assert.equal(await page.locator('[data-testid="mwd-lobby-title"]').innerText(), 'เหมียวดูกุ', 'Lobby shows the title badge');
await page.locator('[data-testid="mwd-open-howto"]').click();
await page.locator('[data-testid="mwd-help-card"]').waitFor();
assert.equal(await page.locator('[data-testid="mwd-help-card"] [data-testid="mwd-rule"]').count(), 3, 'three rule icons in the how-to sheet');
assert.match(await page.locator('[data-testid="mwd-help-tips"]').innerText(), /ปลาทู/, 'a wrong cat costs a mackerel');
assert.doesNotMatch(await page.locator('[data-testid="mwd-help-tips"]').innerText(), /ตั้งค่า/, 'sound tip is not in the list');
await page.locator('[data-testid="mwd-help-close"]').click();
await page.locator('[data-testid="mwd-help-card"]').waitFor({ state: 'detached' });
// Profile picker moved into the gear sheet.
await page.locator('[data-testid="mwd-profile-btn"]').click();
await page.locator('[data-testid="mwd-profile-sheet"]').waitFor();
assert.ok(await page.locator('[data-testid="mwd-profile"] [data-testid="mwd-profile-opt"]').count() >= 2, 'profile sheet lists profiles');
await page.locator('[data-testid="mwd-profile-close"]').click();
await page.locator('[data-testid="mwd-profile-sheet"]').waitFor({ state: 'detached' });
assert.equal(await stage.getAttribute('data-sfx'), 'ready', 'sound buffers preloaded on the intro');
await page.locator('[data-testid="mwd-diff-btn"][data-diff="normal"]').click();
assert.match(await page.locator('[data-testid="mwd-diff-btn"][data-diff="normal"]').innerText(), /^ปานกลาง/, 'normal shows ปานกลาง');
assert.match(await page.locator('[data-testid="mwd-rules"]').innerText(), /8×8/, 'normal is 8×8');
assert.match(await page.locator('[data-testid="mwd-rules"]').innerText(), /ปลาทู 3 ตัว/, 'three mackerel');
assert.match(await page.locator('[data-testid="mwd-rules"]').innerText(), /คำใบ้ 3 ครั้ง/, 'normal hint quota 3');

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

const boardY = async () => (await page.locator('[data-testid="mwd-board"]').boundingBox()).y;
const slotH = async () => (await page.locator('.mwd-stripbox').boundingBox()).height;
const boardYNormal = await boardY();
const slotHNormal = await slotH();
await page.locator('[data-testid="mwd-hint-btn"]').click();
await page.locator('[data-testid="mwd-hint"]').waitFor();
await page.waitForTimeout(300);
const boardYHint = await boardY();
assert.ok(Math.abs(boardYHint - boardYNormal) <= 1, 'an active hint does not shift the board (normal ' + boardYNormal + ', hint ' + boardYHint + ')');
assert.ok(Math.abs((await slotH()) - slotHNormal) <= 1, 'the rules-strip slot keeps its height while the hint shows');
const hintBox = await page.locator('[data-testid="mwd-hint"]').boundingBox();
const slotBox = await page.locator('.mwd-stripbox').boundingBox();
assert.ok(hintBox.y >= slotBox.y - 1 && hintBox.y + hintBox.height <= slotBox.y + slotBox.height + 1, 'the hint renders inside the rules-strip slot');
assert.equal(await page.locator('.mwd-stripbox [data-testid="mwd-hint"]').count(), 1, 'the hint lives in the rules-strip slot');
assert.ok((await page.locator('[data-testid="mwd-hint-why"]').innerText()).length > 8, 'a reason');
const hud0 = await scoreNum('mwd-score');
await page.locator('[data-testid="mwd-hint-cancel"]').click();
assert.equal(await stage.getAttribute('data-hints'), '0', 'cancel does not count');
await page.waitForTimeout(300);
assert.equal(await page.locator('[data-testid="mwd-strip"]').isVisible(), true, 'cancel brings the rules strip back');
assert.ok(Math.abs((await boardY()) - boardYNormal) <= 1, 'cancel does not shift the board');

const hudCancel = await scoreNum('mwd-score');
assert.ok(Math.abs(hud0 - hudCancel) < 30, 'cancel costs no score');
await page.locator('[data-testid="mwd-hint-btn"]').click();
await page.locator('[data-testid="mwd-hint-accept"]').click();
assert.equal(await stage.getAttribute('data-hints'), '1', 'accept counts');
await page.waitForTimeout(300);
assert.ok(Math.abs((await boardY()) - boardYNormal) <= 1, 'accept does not shift the board');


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
assert.equal(await stage.getAttribute('data-mistakes'), '3', 'no mackerel left (3 mistakes ended the run)');
// Full-screen Results: not a dialog, and the finished board is no longer rendered behind it.
assert.equal(await page.locator('.mg-lab-dialog [data-testid="mwd-lose"]').count(), 0, 'lose Results is not a dialog');
assert.equal(await page.locator('[data-testid="mwd-results"]').count(), 1, 'lose Results is the full-screen Results view');
assert.equal(await page.locator('[data-testid="mwd-results"] [role="dialog"]').count(), 0, 'no dialog role inside Results');
assert.equal(await page.locator('[data-testid="mwd-board"]').count(), 0, 'the board is gone on the Results screen');

// No skip on loss: the loss dialog has retry (primary) and close, and no new-board button.
const lostBoard = await stage.getAttribute('data-board');
const loseDialog = page.locator('[data-testid="mwd-lose"]');
assert.match(await loseDialog.innerText(), /ปลาทูหมดแล้ว/, 'loss title');
assert.equal(await loseDialog.locator('[data-testid="mwd-next"]').count(), 0, 'loss dialog has no new-board button');
assert.doesNotMatch(await loseDialog.innerText(), /กระดานใหม่|กระดานถัดไป/, 'loss dialog offers no new or next board');
assert.equal(await loseDialog.locator('[data-testid="mwd-retry"]').innerText(), 'เล่นกระดานนี้ใหม่', 'retry label');
assert.ok(((await loseDialog.locator('[data-testid="mwd-retry"]').getAttribute('class')) ?? '').includes('mwd-primary'), 'retry is the primary button on a loss');
assert.equal(await loseDialog.locator('[data-testid="mwd-close"]').innerText(), 'ปิด', 'close stays');
assert.equal(await loseDialog.locator('button').count(), 2, 'loss dialog has exactly retry and close');
if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
await loseDialog.locator('[data-testid="mwd-retry"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
assert.equal(await stage.getAttribute('data-phase'), 'play', 'retry returns to play');
assert.equal(await stage.getAttribute('data-board'), lostBoard, 'retry restarts the same board number');
assert.equal(await stage.getAttribute('data-mistakes'), '0', 'retry starts the board fresh');
// Lose the same board again, then close: starting again still opens that board, not the next one.
await cell(wrong).click({ clickCount: 2, delay: 40 });
await cell(wrong).click({ clickCount: 2, delay: 40 });
await cell(wrong).click({ clickCount: 2, delay: 40 });
await page.locator('[data-testid="mwd-lose"]').waitFor();

await page.locator('[data-testid="mwd-close"]').click();
await open();
await page.locator('[data-testid="mwd-diff-btn"][data-diff="easy"]').click();
await page.locator('[data-testid="mwd-start"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
assert.equal(await stage.getAttribute('data-board'), lostBoard, 'after a loss, starting again opens the same uncleared board');
for (let row = 0; row < easy.size; row++) {
  await cell(row * easy.size + easy.solution[row]).click({ clickCount: 2, delay: 30 });
}
await reachWinSummary(page, 8000);
assert.equal(await page.locator('[data-testid="mwd-stars"]').getAttribute('data-stars'), '3', 'clean fast win is 3 stars');
assert.equal(await page.locator('.mg-lab-dialog [data-testid="mwd-win"]').count(), 0, 'win Results is not a dialog');
assert.equal(await page.locator('[data-testid="mwd-results"][data-won="yes"]').count(), 1, 'win Results is the full-screen Results view');
{
  const rb = await page.locator('[data-testid="mwd-results"]').boundingBox();
  const sb = await stage.boundingBox();
  assert.ok(rb && sb && Math.abs(rb.width - sb.width) <= 1 && Math.abs(rb.height - sb.height) <= 1, 'Results fills the whole Meawdoku stage');
  assert.equal(await page.locator('[data-testid="mwd-board"]').count(), 0, 'the board is gone on the win Results screen');
}
assert.equal(await page.locator('[data-testid="mwd-win"] [data-testid="mwd-next"]').innerText(), 'กระดานถัดไป', 'win dialog keeps next board');
assert.ok(!((await page.locator('[data-testid="mwd-win"] [data-testid="mwd-retry"]').getAttribute('class')) ?? '').includes('mwd-primary'), 'win dialog keeps retry secondary');
const earlyWinScore = await scoreNum('mwd-final-score');
assert.ok(earlyWinScore >= 1800, 'easy win score is all-positive (base 1000 + mackerel and hints left, plus any combo): ' + earlyWinScore);

// Guided lesson (สอนเล่น): step by step like a hint. Each step highlights its target cushions and says where to tap
// and why; only the player's own instructed move advances. Wrong taps nudge gently and cost no mackerel.
const stageLesson = () => stage.getAttribute('data-lesson');
const guide = page.locator('[data-testid="mwd-guide"]');
const highlighted = () => page.locator('.mwd-cell.hinted, .mwd-cell.hintlane, .mwd-cell.dim, .mwd-cell.pt, .mwd-cell.pr, .mwd-cell.pb, .mwd-cell.pl, .mwd-cell .mwd-tag, .mwd-cell .mwd-ghost, .mwd-cell .mwd-x.ghost').count();
await open();
await page.locator('[data-testid="mwd-tutorial"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
assert.equal(await stageLesson(), 'guide', 'lesson button opens the guided lesson');
assert.equal(await guide.getAttribute('data-step'), '1', 'starts at step 1');
assert.equal(await guide.getAttribute('data-action'), 'place_cat', 'step 1 places a cat');
assert.match(await page.locator('[data-testid="mwd-guide-where"]').innerText(), /แตะสองครั้ง/, 'says how to tap');
assert.ok((await page.locator('[data-testid="mwd-guide-why"]').innerText()).length > 8, 'says why');
assert.ok(await page.locator('.mwd-cell.hinted').count() >= 1, 'guided step highlights its target');
// Tutorial blink: only the preview cat animates and visibly fades; the cushion itself stays steady.
{
  const target = page.locator('.mwd-cell.hinted').first();
  const names = await target.evaluate((c) => [getComputedStyle(c).animationName, getComputedStyle(c.querySelector('.mwd-ghost')).animationName]);
  assert.ok(names[0] === 'none', 'step 1 target cushion stays steady (no animation): ' + names[0]);
  assert.ok(names[1].includes('mwd-ghost-blink'), 'step 1 preview cat blinks: ' + names[1]);
  const ops = [];
  for (let k = 0; k < 12; k++) { ops.push(await target.evaluate((c) => Number(getComputedStyle(c.querySelector('.mwd-ghost')).opacity))); await page.waitForTimeout(90); }
  assert.ok(Math.max(...ops) - Math.min(...ops) > 0.4, 'preview cat opacity swings clearly: ' + ops.map((o) => o.toFixed(2)).join(','));
  const shadows = [];
  for (let k = 0; k < 6; k++) { shadows.push(await target.evaluate((c) => getComputedStyle(c).boxShadow + '|' + getComputedStyle(c).filter)); await page.waitForTimeout(150); }
  assert.equal(new Set(shadows).size, 1, 'cushion ring and brightness do not pulse: ' + shadows.join(' / '));
}
for (const id of ['mwd-guide-exit', 'mwd-guide-back', 'mwd-guide-skip', 'mwd-guide-replay']) assert.equal(await page.locator('[data-testid="' + id + '"]').count(), 1, id + ' is available');
// Wrong tap: gentle nudge, nothing changes, no mackerel lost.
await cell(5).click({ clickCount: 2, delay: 40 });
await page.waitForTimeout(200);
assert.equal(await cell(5).getAttribute('data-mark'), '0', 'wrong guided tap does not change the board');
assert.equal(await stage.getAttribute('data-mistakes'), '0', 'wrong guided tap costs no mistake');
assert.equal(await page.locator('[data-testid="mwd-lives"]').getAttribute('data-left'), '3', 'wrong guided tap costs no mackerel');
assert.equal(await guide.getAttribute('data-step'), '1', 'wrong tap stays on the step');
assert.ok((await page.locator('[data-testid="mwd-guide-nudge"]').innerText()).length > 4, 'gentle nudge');
// A single tap on the cat target is not the move yet.
await cell(1).click();
await page.waitForTimeout(100);
assert.equal(await cell(1).getAttribute('data-mark'), '0', 'single tap does not put X on the cat target');
assert.equal(await guide.getAttribute('data-step'), '1');
let steps = 0;
for (let guard = 0; guard < 20 && (await guide.count()); guard++) {
  const step = await guide.getAttribute('data-step');
  const action = await guide.getAttribute('data-action');
  const targets = (await guide.getAttribute('data-targets')).split(',').filter(Boolean).map(Number);
  assert.ok(targets.length > 0, 'step has targets');
  for (const c of targets) assert.ok((await cell(c).getAttribute('class')).includes('hinted'), 'target ' + c + ' highlighted');
  if (action === 'place_cat') {
    await cell(targets[0]).click({ clickCount: 2, delay: 40 });
    await page.waitForTimeout(150);
    assert.equal(await cell(targets[0]).getAttribute('data-mark'), '2', 'double tap places the cat');
  } else {
    for (let k = 0; k < targets.length; k++) {
      await cell(targets[k]).click();
      await page.waitForTimeout(320);
      if (k < targets.length - 1) assert.equal(await guide.getAttribute('data-step'), step, 'multi-target step waits for every cushion');
    }
  }
  steps++;
}
assert.ok(steps >= 4, 'walked several guided steps: ' + steps);
await reachWinSummary(page, 8000);
assert.match(await page.locator('[data-testid="mwd-win"]').innerText(), /สอนจบแล้ว/, 'guided lesson finishes when the board is solved');
assert.equal(await page.locator('[data-testid="mwd-stars"]').count(), 0, 'lesson is not scored');

// Trial board (ลองเล่นกระดานทดลอง): text-only suggestion, no cushion highlighted, updates as the player solves it.
await page.locator('[data-testid="mwd-guide-trial"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
assert.equal(await stageLesson(), 'trial', 'after the lesson, try the trial board');
const trialText = page.locator('[data-testid="mwd-trial-hint-text"]');
const first = await trialText.innerText();
assert.match(first, /^ลองตรวจเบาะสีลาเต้/, 'trial hint suggests where to look: ' + first);
assert.equal(await highlighted(), 0, 'trial hint highlights no cushion');
assert.equal(await page.locator('[data-testid="mwd-hint-btn"]').count(), 0, 'no highlighting hint button on the trial board');
assert.equal(await page.locator('[data-testid="mwd-guide"]').count(), 0, 'no guided step on the trial board');
await cell(1).click({ clickCount: 2, delay: 40 });
await page.waitForTimeout(300);
const second = await trialText.innerText();
assert.notEqual(second, first, 'trial hint follows the board');
assert.match(second, /^ลองตรวจ/, 'still a suggestion');
assert.equal(await highlighted(), 0, 'still no highlight after placing a cat');
for (const c of [0, 2, 3, 4, 5, 6, 9, 13]) { await cell(c).click(); await page.waitForTimeout(320); }
const third = await trialText.innerText();
assert.match(third, /^ลองตรวจเบาะสีเขียว/, 'trial hint moves on after the X marks: ' + third);
assert.equal(await highlighted(), 0, 'still no highlight after X marks');
// The player finds the cells alone and solves the trial board.
for (const c of [7, 14, 8]) { await cell(c).click({ clickCount: 2, delay: 40 }); await page.waitForTimeout(320); }
await reachWinSummary(page, 8000);
assert.match(await page.locator('[data-testid="mwd-win"]').innerText(), /กระดานทดลอง/, 'trial board solved by the player');

// The how-to dialog's trial button opens the trial board too; guided skip / back / replay work.
await open();
await page.locator('[data-testid="mwd-open-howto"]').click();
await page.locator('[data-testid="mwd-help-lesson"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
assert.equal(await stageLesson(), 'trial', 'how-to trial button opens the trial board');
assert.equal(await highlighted(), 0, 'trial from how-to highlights nothing');
await open();
await page.locator('[data-testid="mwd-tutorial"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
await page.locator('[data-testid="mwd-guide-skip"]').click();
await page.waitForTimeout(150);
assert.equal(await guide.getAttribute('data-step'), '2', 'skip moves one step');
await page.locator('[data-testid="mwd-guide-back"]').click();
await page.waitForTimeout(150);
assert.equal(await guide.getAttribute('data-step'), '1', 'back returns a step');
await page.locator('[data-testid="mwd-guide-skip"]').click();
await page.locator('[data-testid="mwd-guide-replay"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
await page.waitForTimeout(150);
assert.equal(await guide.getAttribute('data-step'), '1', 'replay restarts the lesson');
assert.equal(await cell(1).getAttribute('data-mark'), '0', 'replay clears the board');
await page.locator('[data-testid="mwd-guide-exit"]').click();
await page.locator('[data-testid="mwd-intro"]').waitFor();
// 0.1.2: leaving a board / result returns to Meawdoku's Lobby; only Back from the Lobby leaves the game.
const topBack = page.locator('[data-testid="game-status-back"]');
const labHost = page.locator('[data-testid="practice-lab-host"]');
const phase = () => stage.getAttribute('data-phase');
const histLen = () => page.evaluate(() => history.length);
await open();
await page.locator('[data-testid="mwd-diff-btn"][data-diff="easy"]').click();
await page.locator('[data-testid="mwd-start"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
await cell(wrong).click();
await page.waitForTimeout(400);
const histBefore = await histLen();
await topBack.click();
await page.locator('[data-testid="mwd-intro"]').waitFor();
assert.equal(await labHost.count(), 1, 'Back from a board keeps Meawdoku open');
assert.equal(await phase(), 'intro', 'Back from a board returns to the Meawdoku Lobby');
assert.equal(await histLen(), histBefore, 'returning to the Lobby adds no history entry');
await page.locator('[data-testid="mwd-resume"]').waitFor();
assert.equal(await page.locator('[data-testid="mwd-resume"]').count(), 1, 'Lobby offers Resume for the unfinished board');
await page.locator('[data-testid="mwd-resume"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
assert.equal(await cell(wrong).getAttribute('data-mark'), '1', 'Resume restores the unfinished board');
// the lesson also returns to the Lobby
await topBack.click();
await page.locator('[data-testid="mwd-intro"]').waitFor();
await page.locator('[data-testid="mwd-tutorial"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
await topBack.click();
await page.locator('[data-testid="mwd-intro"]').waitFor();
assert.equal(await phase(), 'intro', 'Back from the lesson returns to the Lobby');
// win, then close the result -> Lobby
await page.locator('[data-testid="mwd-diff-btn"][data-diff="easy"]').click();
await page.locator('[data-testid="mwd-start"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
for (let row = 0; row < easy.size; row++) {
  await cell(row * easy.size + easy.solution[row]).click({ clickCount: 2, delay: 30 });
}
await reachWinSummary(page, 8000);
assert.equal(await page.locator('[data-testid="mwd-stars"]').getAttribute('data-stars'), '3', 'clean fast win is 3 stars');
const finalScore = await scoreNum('mwd-final-score');
assert.equal(finalScore, 3030, 'easy default: base 1000 + 3 mackerel left 300 + 5 hints left 500 + combo 750 for six quick cats + 6 clean cushions 480, time is not counted: ' + finalScore);
// Collapsible score breakdown (nes-meawdoku-collapse-score-breakdown): collapsed by default, right under the total score.
const breakToggle = page.locator('[data-testid="mwd-break-toggle"]');
assert.equal(await breakToggle.count(), 1, 'win screen has the score-details toggle under the score');
assert.equal(await breakToggle.getAttribute('aria-expanded'), 'false', 'score breakdown starts collapsed');
assert.equal(await breakToggle.getAttribute('aria-controls'), 'mwd-breakdown', 'toggle controls the breakdown');
assert.match(await breakToggle.innerText(), /ดูรายละเอียดคะแนน/, 'collapsed toggle invites «ดูรายละเอียดคะแนน»');
assert.equal(await page.locator('[data-testid="mwd-breakdown"]').isVisible(), false, 'score breakdown is hidden by default');
{
  const order = await page.evaluate(() => {
    const q = (id) => document.querySelector(`[data-testid="${id}"]`);
    const score = q('mwd-final-score'), toggle = q('mwd-break-toggle'), pct = q('mwd-percentile');
    return { scoreBottom: score.getBoundingClientRect().bottom, toggleTop: toggle.getBoundingClientRect().top, toggleBottom: toggle.getBoundingClientRect().bottom, pctTop: pct.getBoundingClientRect().top };
  });
  assert.ok(order.toggleTop >= order.scoreBottom - 1, 'toggle sits directly under the total score');
  assert.ok(order.pctTop >= order.toggleBottom - 1, 'toggle sits above the percentile line');
  const share = page.locator('[data-testid="mwd-results"] [data-testid="win-share"]');
  if (await share.count()) {
    const box = await share.boundingBox();
    assert.ok(box && box.y >= 0 && box.y + box.height <= 844, 'collapsed: «แชร์ผลนี้» is inside the 390x844 viewport: ' + JSON.stringify(box));
    assert.match(await share.innerText(), /แชร์ผลนี้/, 'share button label');
  } else {
    console.log('note: win-share not rendered (share flag off); viewport check skipped');
  }
}
await breakToggle.click();
assert.equal(await breakToggle.getAttribute('aria-expanded'), 'true', 'clicking the toggle expands the breakdown');
assert.equal(await page.locator('[data-testid="mwd-breakdown"]').isVisible(), true, 'expanded breakdown is visible');
assert.match(await breakToggle.innerText(), /ซ่อนรายละเอียดคะแนน/, 'expanded toggle reads «ซ่อนรายละเอียดคะแนน»');
{
  const pos = await page.evaluate(() => {
    const q = (id) => document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect();
    return { toggleBottom: q('mwd-break-toggle').bottom, breakTop: q('mwd-breakdown').top, breakBottom: q('mwd-breakdown').bottom, pctTop: q('mwd-percentile').top };
  });
  assert.ok(pos.breakTop >= pos.toggleBottom - 1 && pos.pctTop >= pos.breakBottom - 1, 'expanded breakdown opens between the toggle and the percentile line, under the score');
}
assert.equal(await page.locator('[data-testid="mwd-breakdown"]').count(), 1, 'win dialog shows the score breakdown');
assert.equal(await page.locator('[data-testid="mwd-break-base"]').count(), 1, 'breakdown lists the base score');
assert.equal((await page.locator('[data-testid="mwd-break-base"] dd').innerText()).trim(), '+1,000', 'base score uses a thousands comma');
assert.equal((await page.locator('[data-testid="mwd-final-score"]').innerText()).replace(/\D/g, ''), '3030', 'headline score digits');
assert.match(await page.locator('[data-testid="mwd-final-score"]').innerText(), /3,030/, 'headline score uses a thousands comma');
assert.match(await page.locator('[data-testid="mwd-break-timeBonus"]').innerText(), /เวลา \(\d{2}:\d{2}\)/, 'easy time row shows the clear time');
assert.equal((await page.locator('[data-testid="mwd-break-timeBonus"] dd').innerText()).trim(), '0', 'easy time row scores 0');
assert.match(await page.locator('[data-testid="mwd-break-lives"]').innerText(), /ปลาทูที่เหลือ \(3 ตัว\)/, 'remaining mackerel row');
assert.equal((await page.locator('[data-testid="mwd-break-lives"] dd').innerText()).trim(), '+300', '3 mackerel left = +300');
assert.match(await page.locator('[data-testid="mwd-break-hints"]').innerText(), /คำใบ้ที่เหลือ \(5 ครั้ง\)/, 'remaining hints row');
assert.equal((await page.locator('[data-testid="mwd-break-hints"] dd').innerText()).trim(), '+500', '5 hints left = +500');
assert.match(await page.locator('[data-testid="mwd-break-cleanCushions"]').innerText(), /เบาะสะอาด \(6 เบาะ\)/, 'clean-cushion row names the 6 clean cushions');
assert.equal((await page.locator('[data-testid="mwd-break-cleanCushions"] dd').innerText()).trim(), '+480', '6 clean cushions on easy = +480 (double taps keep cushions clean)');
assert.equal(await page.locator('[data-testid="mwd-break-total"] dd').innerText(), '3,030', 'breakdown total with thousands comma');
assert.equal(await page.locator('[data-testid="mwd-result"]').count(), 0, 'win dialog drops the bottom summary line');
// Keyboard: Enter on the focused toggle collapses it again.
await breakToggle.focus();
await page.keyboard.press('Enter');
assert.equal(await breakToggle.getAttribute('aria-expanded'), 'false', 'Enter on the toggle collapses the breakdown');
assert.equal(await page.locator('[data-testid="mwd-breakdown"]').isVisible(), false, 'collapsed again after Enter');
await breakToggle.click();
assert.equal(await breakToggle.getAttribute('aria-expanded'), 'true', 'second click expands again');
// Replay the same board: the next win screen starts collapsed again.
await page.locator('[data-testid="mwd-retry"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
for (let row = 0; row < easy.size; row++) {
  await cell(row * easy.size + easy.solution[row]).click({ clickCount: 2, delay: 30 });
}
await reachWinSummary(page, 8000);
assert.equal(await breakToggle.getAttribute('aria-expanded'), 'false', 'after replay the win screen starts collapsed');
assert.equal(await page.locator('[data-testid="mwd-breakdown"]').isVisible(), false, 'after replay the breakdown is hidden');
// Next board: expand, go to the next board, win it -> collapsed again.
await breakToggle.click();
assert.equal(await page.locator('[data-testid="mwd-breakdown"]').isVisible(), true, 'expand before going to the next board');
await page.locator('[data-testid="mwd-next"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
assert.equal(await stage.getAttribute('data-board'), '2', 'next board opened board 2');
{
  const easy2 = labPuzzle('easy', 2);
  for (let row = 0; row < easy2.size; row++) {
    await cell(row * easy2.size + easy2.solution[row]).click({ clickCount: 2, delay: 30 });
  }
}
await reachWinSummary(page, 8000);
assert.equal(await breakToggle.getAttribute('aria-expanded'), 'false', 'after the next board the win screen starts collapsed');
assert.equal(await page.locator('[data-testid="mwd-breakdown"]').isVisible(), false, 'after the next board the breakdown is hidden');
// Put the saved easy board back to 1 so the later star-bank checks still start on easy board 1.
await topBack.click();
await page.locator('[data-testid="mwd-intro"]').waitFor();
await page.evaluate(() => {
  const k = 'nes.meawdoku.lab.v1';
  const v = JSON.parse(localStorage.getItem(k) ?? '{}');
  v.boards = { ...(v.boards ?? {}), easy: 1 };
  localStorage.setItem(k, JSON.stringify(v));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await open();
await page.locator('[data-testid="mwd-diff-btn"][data-diff="easy"]').click();
await page.locator('[data-testid="mwd-start"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
assert.equal(await stage.getAttribute('data-board'), '1', 'easy board restored to 1');
for (let row = 0; row < easy.size; row++) {
  await cell(row * easy.size + easy.solution[row]).click({ clickCount: 2, delay: 30 });
}
await reachWinSummary(page, 8000);
await topBack.click();
await page.locator('[data-testid="mwd-intro"]').waitFor();
assert.equal(await page.locator('[data-testid="mwd-win"]').count(), 0, 'Back on the win dialog clears the result');
assert.equal(await labHost.count(), 1, 'Back on the win dialog keeps Meawdoku open');
// win again, then the result "close" button -> Lobby
await page.locator('[data-testid="mwd-start"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
for (let row = 0; row < easy.size; row++) {
  await cell(row * easy.size + easy.solution[row]).click({ clickCount: 2, delay: 30 });
}
await reachWinSummary(page, 8000);
await page.locator('[data-testid="mwd-close"]').click();
await page.locator('[data-testid="mwd-intro"]').waitFor();
assert.equal(await labHost.count(), 1, 'closing the win dialog keeps Meawdoku open');
assert.equal(await phase(), 'intro', 'closing the win dialog returns to the Meawdoku Lobby');
assert.equal(await page.locator('[data-testid="mwd-win"]').count(), 0, 'the result dialog is gone');
assert.equal(await page.locator('[data-testid="mwd-resume"]').count(), 0, 'a finished board leaves nothing to resume');
// lose, then close -> Lobby
await page.locator('[data-testid="mwd-start"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
await cell(wrong).click({ clickCount: 2, delay: 40 });
await cell(wrong).click({ clickCount: 2, delay: 40 });
await cell(wrong).click({ clickCount: 2, delay: 40 });
await page.locator('[data-testid="mwd-lose"]').waitFor();
await page.locator('[data-testid="mwd-close"]').click();
await page.locator('[data-testid="mwd-intro"]').waitFor();
assert.equal(await phase(), 'intro', 'closing the lose dialog returns to the Meawdoku Lobby');
// device / browser back from a board: leaves the lab route as before, never loops back into it
await page.locator('[data-testid="mwd-start"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
await page.goBack();
await page.waitForTimeout(600);
assert.ok(!page.url().includes('#/play/meawdoku'), 'browser back leaves the Meawdoku route: ' + page.url());
await page.goForward();
await page.waitForTimeout(600);
// Back from the Lobby leaves Meawdoku
await open();
await topBack.click();
await labHost.waitFor({ state: 'detached', timeout: 8000 });
assert.equal(await page.locator('[data-testid="lab-meawdoku"]').count(), 0, 'Back from the Lobby exits Meawdoku');
assert.ok(!page.url().includes('#/play/meawdoku'), 'Back from the Lobby leaves the Meawdoku route');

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
await reachWinSummary(page, 8000);
assert.equal(await page.locator('[data-testid="mwd-stars"]').getAttribute('data-stars'), '1', 'mistake + hint → 1 star');
assert.deepEqual(await checks(), ['clear:true', 'clean:false', 'goal:false'], 'checklist shows which stars were missed');
assert.equal(await newStars(), 1, 'first win 1 star → +1 new star');

// Replay the same board clean → 3 stars, only +2.
await page.locator('[data-testid="mwd-retry"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
assert.equal(await stage.getAttribute('data-board'), '1', 'retry replays the same board');
await solve(easy);
await reachWinSummary(page, 8000);
assert.equal(await page.locator('[data-testid="mwd-stars"]').getAttribute('data-stars'), '3', 'clean easy win is 3 stars');
assert.deepEqual(await checks(), ['clear:true', 'clean:true', 'goal:true'], 'all three conditions met');
assert.equal(await newStars(), 2, 'replay to 3 stars → +2');

// Replay 3 stars again → no new stars.
await page.locator('[data-testid="mwd-retry"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
await solve(easy);
await reachWinSummary(page, 8000);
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
await reachWinSummary(page, 8000);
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
// Six right cats in a row: combo x1..x6 adds +0 +50 +100 +150 +200 +250 = +750.
await page.locator('[data-testid="mwd-diff-btn"][data-diff="easy"]').click();
await page.locator('[data-testid="mwd-start"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
for (let row = 0; row < easy.size; row++) {
  await cell(row * easy.size + easy.solution[row]).click({ clickCount: 2, delay: 30 });
}
await reachWinSummary(page, 8000);
const comboWinScore = await scoreNum('mwd-final-score');
assert.equal(comboWinScore, 3030, 'easy default: base 1000 + 3 mackerel left 300 + 5 hints left 500 + combo 750 + 6 clean cushions 480, time is not counted: ' + comboWinScore);
assert.match(await page.locator('[data-testid="mwd-final-score"]').innerText(), /\d,\d{3}/, 'final score uses a thousand comma');
await page.locator('[data-testid="mwd-break-toggle"]').click(); // breakdown is collapsed by default
const comboRow = page.locator('[data-testid="mwd-combo-bonus"]');
assert.equal(await comboRow.count(), 1, 'win dialog shows the combo bonus row');
assert.match(await comboRow.innerText(), /โบนัสคอมโบ \(สูงสุด x6\)/, 'combo row names the best combo');
assert.match(await comboRow.innerText(), /\+750/, 'combo row is +750');
assert.equal(await page.locator('[data-testid="mwd-combo"]').count(), 0, 'combo badge is gone after the win');

// Combo + decay: rapid right cats raise the combo, the decay running out or a mistake resets it.
await page.locator('[data-testid="mwd-close"]').click();
await open();
await page.locator('[data-testid="mwd-diff-btn"][data-diff="easy"]').click();
await page.locator('[data-testid="mwd-start"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
const boardBefore = await page.locator('[data-testid="mwd-board"]').boundingBox();
const cat = (row) => cell(row * easy.size + easy.solution[row]);
await cat(0).click({ clickCount: 2, delay: 30 });
await page.waitForTimeout(150);
assert.equal(await stage.getAttribute('data-combo'), '1', 'first right cat is Combo x1');
assert.equal(await page.locator('[data-testid="mwd-combo"]').count(), 0, 'x1 has no praise word yet, so no callout above the cat');
await cat(1).click({ clickCount: 2, delay: 30 });
await page.waitForTimeout(150);
assert.equal(await page.locator('[data-testid="mwd-combo"]').getAttribute('data-combo'), '2', 'second right cat within the decay is Combo x2');
await page.locator('[data-testid="mwd-combo"]').waitFor();
assert.doesNotMatch(await page.locator('[data-testid="mwd-combo"]').innerText(), /คอมโบ|Combo|x2/, 'callout has no «คอมโบ xN» line');
assert.equal((await page.locator('[data-testid="mwd-combo-tier"]').innerText()).trim(), 'Great!!', 'callout shows only the big praise word');
assert.equal(await page.locator('.mwd-combo-track, .mwd-combo-fill, [data-testid="mwd-combo-bar"]').count(), 0, 'no countdown bar is rendered');
{
  const badge = await page.locator('[data-testid="mwd-combo"]').boundingBox();
  const head = await page.locator('.mwd-mate-cat').boundingBox();
  const strip = await page.locator('[data-testid="mwd-strip"]').boundingBox();
  assert.ok(badge && head && badge.y + badge.height <= head.y + 1, 'combo badge sits above the companion cat head: ' + JSON.stringify({ badge, head }));
  assert.ok(Math.abs((badge.x + badge.width / 2) - (head.x + head.width / 2)) <= 2, 'combo badge is centred over the companion cat');
  assert.ok(!strip || strip.y + strip.height <= badge.y + 1, 'combo badge does not overlap the rules strip: ' + JSON.stringify({ badge, strip }));
}
assert.equal(await stage.getAttribute('data-combo-bonus'), '50', 'x2 earns +50');
assert.equal(await page.locator('[data-testid="mwd-combo-tier"]').innerText(), 'Great!!', 'x2 shows Great!!');
await cat(2).click({ clickCount: 2, delay: 30 });
await page.waitForTimeout(150);
assert.equal(await page.locator('[data-testid="mwd-combo"]').getAttribute('data-combo'), '3', 'third right cat is Combo x3');
assert.equal(await page.locator('[data-testid="mwd-combo-tier"]').innerText(), 'Perfect!!', 'x3 shows Perfect!!');
// Rules sheet pauses the decay.
await page.locator('[data-testid="mwd-rules-btn"]').click();
await page.locator('[data-testid="mwd-help-card"]').waitFor();
await page.waitForTimeout(16000); // longer than the 15 s easy decay, so a running decay would have expired
await page.locator('[data-testid="mwd-help-close"]').click();
await page.waitForTimeout(200);
assert.equal(await stage.getAttribute('data-combo'), '3', 'decay is held while the rules sheet is open');
assert.equal(await page.locator('[data-testid="mwd-combo-tier"]').innerText(), 'Perfect!!', 'tier name stays while held');
const boardAfter = await page.locator('[data-testid="mwd-board"]').boundingBox();
assert.ok(boardBefore && boardAfter && Math.abs(boardBefore.y - boardAfter.y) < 1 && Math.abs(boardBefore.height - boardAfter.height) < 1, 'combo badge does not shift the board');
await page.waitForTimeout(1500);
assert.equal(await page.locator('[data-testid="mwd-combo"]').getAttribute('data-combo'), '3', 'combo still counts while the hidden decay runs');
await page.waitForTimeout(14500);
assert.equal(await page.locator('[data-testid="mwd-combo"]').count(), 0, 'combo badge disappears after the 15 s easy decay');
assert.equal(await stage.getAttribute('data-combo'), '0', 'decay resets combo to 0');
assert.equal(await stage.getAttribute('data-combo-bonus'), '150', 'earned combo bonus stays after decay');
await cat(3).click({ clickCount: 2, delay: 30 });
await cat(4).click({ clickCount: 2, delay: 30 });
await page.waitForTimeout(150);
assert.equal(await stage.getAttribute('data-combo'), '2', 'combo builds again');
const wrongCell = [0, 1, 2, 3, 4, 5].map((c) => 4 * easy.size + c).find((c) => c !== 4 * easy.size + easy.solution[4]);
await cell(wrongCell).click({ clickCount: 2, delay: 30 });
await page.waitForTimeout(200);
assert.equal(await stage.getAttribute('data-mistakes'), '1', 'wrong cat is a mistake');
assert.equal(await stage.getAttribute('data-combo'), '0', 'mistake resets combo to 0');
assert.equal(await page.locator('[data-testid="mwd-combo"]').count(), 0, 'badge gone after a mistake');
assert.equal(await stage.getAttribute('data-combo-bonus'), '200', 'earned combo bonus stays after a mistake');
// Challenge Intro (nes-meawdoku-challenge-intro-card): a shared challenge link shows the challenger's result card first.
{
  const cctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', locale: 'th-TH' });
  const cp = await cctx.newPage();
  cp.on('pageerror', (e) => errors.push('challenge: ' + String(e)));
  await cp.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/god/me')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'player', via: 'none', actions: [] }) });
    return route.abort();
  });
  await cp.addInitScript((s) => { localStorage.setItem('nesg.player.v1', s); }, seed);
  const cstage = cp.locator('[data-testid="mwd-stage"]');
  const card = cp.locator('[data-testid="mwd-challenge-intro"]');

  await cp.goto(BASE + '?invite=U382V5C9#/challenge/meawdoku/easy/26?score=2100&time=26&stars=3', { waitUntil: 'domcontentloaded' });
  await card.waitFor({ timeout: 20000 });
  assert.equal(await cstage.getAttribute('data-phase'), 'challenge', 'challenge link shows the Challenge Intro first');
  assert.equal(await cp.locator('[data-testid="mwd-board"]').count(), 0, 'no board before Start');
  assert.equal((await cp.locator('[data-testid="mwd-challenge-title"]').innerText()).trim(), 'เหมียวดูกุ', 'game title');
  assert.match(await cp.locator('[data-testid="mwd-challenge-about"]').innerText(), /เกมปริศนาวางแมว/, 'one-sentence game description');
  assert.equal(await card.locator('.mwd-cat').count(), 1, 'cat mascot');
  assert.equal((await cp.locator('[data-testid="mwd-challenge-board"]').innerText()).trim(), 'ง่าย · กระดาน 26', 'difficulty and board badge');
  assert.match(await cp.locator('[data-testid="mwd-challenge-record"]').innerText(), /สถิติผู้ท้า/, 'labelled as the challenger record');
  assert.equal(await cp.locator('[data-testid="mwd-challenge-stars"]').getAttribute('data-stars'), '3', '3 stars');
  assert.equal(await cp.locator('[data-testid="mwd-challenge-stars"] span.on').count(), 3, 'three filled stars');
  assert.equal((await cp.locator('[data-testid="mwd-challenge-score"]').innerText()).trim(), '2,100', 'total score');
  assert.equal((await cp.locator('[data-testid="mwd-challenge-time"]').innerText()).trim(), '00:26', 'clear time');
  assert.equal(await card.locator('[data-testid="mwd-breakdown"], .mwd-break-row').count(), 0, 'no itemised score breakdown');
  assert.doesNotMatch(await card.innerText(), /คะแนนฐาน|โบนัสเวลา|รวมคะแนน/, 'no breakdown labels');
  assert.equal((await cp.locator('[data-testid="mwd-challenge-howto"]').innerText()).trim(), 'วิธีเล่น', 'how-to-play button');
  assert.equal((await cp.locator('[data-testid="mwd-challenge-start"]').innerText()).trim(), 'เริ่มเล่นเลย', 'start button');
  const box = await card.boundingBox();
  assert.ok(box && box.x >= 0 && box.x + box.width <= 412 && box.y + box.height <= 915, 'card fits the 412x915 screen');
  await cp.screenshot({ path: process.env.CHALLENGE_SHOT ?? '/workspace/neg249/shots/challenge-intro-412x915.png' });

  // How to play opens the existing rules sheet and closes back to the card.
  await cp.locator('[data-testid="mwd-challenge-howto"]').click();
  await cp.locator('[data-testid="mwd-help-card"]').waitFor();
  assert.equal(await cp.locator('[data-testid="mwd-help-lesson"]').count(), 0, 'no trial-board button on the challenge rules sheet');
  await cp.locator('[data-testid="mwd-help-close"]').click();
  await cp.locator('[data-testid="mwd-help-card"]').waitFor({ state: 'detached' });
  await card.waitFor();
  assert.equal(await cstage.getAttribute('data-phase'), 'challenge', 'closing the rules returns to the Challenge Intro');

  // Waiting on the card does not run the timer; Start opens Easy board 26 with a fresh clock.
  await cp.waitForTimeout(3000);
  await cp.locator('[data-testid="mwd-challenge-start"]').click();
  await cp.locator('[data-testid="mwd-board"]').waitFor({ timeout: 20000 });
  assert.equal(await cstage.getAttribute('data-phase'), 'play', 'Start enters the board');
  assert.equal(await cstage.getAttribute('data-difficulty'), 'easy', 'easy');
  assert.equal(await cstage.getAttribute('data-board'), '26', 'board 26');
  assert.equal(await cp.locator('[data-testid="mwd-cell"]').count(), 36, '6x6 board');
  const clock = cp.locator('[data-testid="mwd-clock"]');
  if (await clock.count()) assert.ok(['00:00', '00:01'].includes((await clock.innerText()).trim()), 'timer starts fresh: ' + (await clock.innerText()));
  await cp.waitForTimeout(1500);
  if (await clock.count()) console.log('clock after 1.5 s:', (await clock.innerText()).trim());

  // Back from the challenge board returns to the Challenge Intro.
  await cp.locator('[data-testid="game-status-back"]').click();
  await card.waitFor({ timeout: 8000 });
  assert.equal(await cstage.getAttribute('data-phase'), 'challenge', 'Back from the challenge board returns to the Challenge Intro');

  // A link without stats shows the invite line, no blank or zero numbers.
  await cp.goto(BASE + '#/challenge/meawdoku/normal/7', { waitUntil: 'domcontentloaded' });
  await cp.reload({ waitUntil: 'domcontentloaded' });
  await card.waitFor({ timeout: 20000 });
  assert.equal((await cp.locator('[data-testid="mwd-challenge-board"]').innerText()).trim(), 'ปานกลาง · กระดาน 7', 'normal board 7 badge');
  assert.equal(await card.getAttribute('data-record'), 'no', 'no record without stats');
  assert.match(await cp.locator('[data-testid="mwd-challenge-invite"]').innerText(), /ชวนมาลองเล่นกระดานเดียวกัน/, 'invite subtitle');
  assert.equal(await cp.locator('[data-testid="mwd-challenge-score"], [data-testid="mwd-challenge-time"], [data-testid="mwd-challenge-stars"]').count(), 0, 'no blank or 0 numbers');
  await cp.screenshot({ path: '/workspace/neg249/shots/challenge-intro-nostats-412x915.png' });
  await cctx.close();
}
assert.equal(errors.length, 0, errors.join('\n'));
await browser.close();
console.log('meawdoku e2e ok');
