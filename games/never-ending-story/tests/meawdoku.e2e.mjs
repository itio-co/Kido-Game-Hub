// Meawdoku lab (GAME-0014): GOD opens #/play/meawdoku; how-to, hamdoku tap / double-tap / drag,
// hint cancel is free and accept counts, resume, a loss at 3 mackerel, and a 3-star win.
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
assert.equal(await page.locator('[data-testid="mwd-diff-btn"][data-diff="normal"]').innerText(), 'ปานกลาง', 'normal shows ปานกลาง');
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
await page.locator('[data-testid="mwd-win"]').waitFor({ timeout: 8000 });
assert.equal(await page.locator('[data-testid="mwd-stars"]').getAttribute('data-stars'), '3', 'clean fast win is 3 stars');
assert.equal(await page.locator('[data-testid="mwd-win"] [data-testid="mwd-next"]').innerText(), 'กระดานถัดไป', 'win dialog keeps next board');
assert.ok(!((await page.locator('[data-testid="mwd-win"] [data-testid="mwd-retry"]').getAttribute('class')) ?? '').includes('mwd-primary'), 'win dialog keeps retry secondary');
const finalScore = await scoreNum('mwd-final-score');
assert.ok(finalScore > 900 && finalScore <= 1000, 'easy score near 1000: ' + finalScore);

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
await page.locator('[data-testid="mwd-win"]').waitFor({ timeout: 8000 });
assert.match(await page.locator('[data-testid="mwd-win"]').innerText(), /สอนจบแล้ว/, 'guided lesson finishes when the board is solved');
assert.equal(await page.locator('[data-testid="mwd-stars"]').count(), 0, 'lesson is not scored');

// Trial board (ลองเล่นกระดานทดลอง): text-only suggestion, no cushion highlighted, updates as the player solves it.
await page.locator('[data-testid="mwd-guide-trial"]').click();
await page.locator('[data-testid="mwd-board"]').waitFor();
assert.equal(await stageLesson(), 'trial', 'after the lesson, try the trial board');
const trialText = page.locator('[data-testid="mwd-trial-hint-text"]');
const first = await trialText.innerText();
assert.match(first, /^ลองตรวจเบาะสีชมพู/, 'trial hint suggests where to look: ' + first);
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
assert.match(third, /^ลองตรวจเบาะสีพีช/, 'trial hint moves on after the X marks: ' + third);
assert.equal(await highlighted(), 0, 'still no highlight after X marks');
// The player finds the cells alone and solves the trial board.
for (const c of [7, 14, 8]) { await cell(c).click({ clickCount: 2, delay: 40 }); await page.waitForTimeout(320); }
await page.locator('[data-testid="mwd-win"]').waitFor({ timeout: 8000 });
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
await page.locator('[data-testid="mwd-win"]').waitFor({ timeout: 8000 });
assert.equal(await page.locator('[data-testid="mwd-stars"]').getAttribute('data-stars'), '3', 'clean fast win is 3 stars');
const finalScore = await scoreNum('mwd-final-score');
assert.equal(finalScore, 1800, 'easy default: base 1000 + 3 mackerel left + 5 hints left, time is not counted: ' + finalScore);
assert.equal(await page.locator('[data-testid="mwd-breakdown"]').count(), 1, 'win dialog shows the score breakdown');
assert.equal(await page.locator('[data-testid="mwd-break-base"]').count(), 1, 'breakdown lists the base score');
assert.equal((await page.locator('[data-testid="mwd-break-base"] dd').innerText()).trim(), '+1,000', 'base score uses a thousands comma');
assert.equal((await page.locator('[data-testid="mwd-final-score"]').innerText()).replace(/\D/g, ''), '1800', 'headline score digits');
assert.match(await page.locator('[data-testid="mwd-final-score"]').innerText(), /1,800/, 'headline score uses a thousands comma');
assert.match(await page.locator('[data-testid="mwd-break-timeBonus"]').innerText(), /เวลา \(\d{2}:\d{2}\)/, 'easy time row shows the clear time');
assert.equal((await page.locator('[data-testid="mwd-break-timeBonus"] dd').innerText()).trim(), '0', 'easy time row scores 0');
assert.match(await page.locator('[data-testid="mwd-break-lives"]').innerText(), /ปลาทูที่เหลือ \(3 ตัว\)/, 'remaining mackerel row');
assert.equal((await page.locator('[data-testid="mwd-break-lives"] dd').innerText()).trim(), '+300', '3 mackerel left = +300');
assert.match(await page.locator('[data-testid="mwd-break-hints"]').innerText(), /คำใบ้ที่เหลือ \(5 ครั้ง\)/, 'remaining hints row');
assert.equal((await page.locator('[data-testid="mwd-break-hints"] dd').innerText()).trim(), '+500', '5 hints left = +500');
assert.equal(await page.locator('[data-testid="mwd-break-total"] dd').innerText(), '1,800', 'breakdown total with thousands comma');
assert.equal(await page.locator('[data-testid="mwd-result"]').count(), 0, 'win dialog drops the bottom summary line');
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
await page.locator('[data-testid="mwd-win"]').waitFor({ timeout: 8000 });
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

assert.equal(errors.length, 0, errors.join('\n'));
await browser.close();
console.log('meawdoku e2e ok');
