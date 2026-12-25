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
assert.equal(errors.length, 0, errors.join('\n'));
await browser.close();
console.log('meawdoku e2e ok');
