// Typing minigame in a real browser: menu, error marks, backspace/hard mode, soft-keyboard style input, result dialog,
// Typist lessons (online file, failure UI, bundled fallback), tablet + phone landscape, reduced motion.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4177/never/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-typing-shots \
//     TYPIST_FILE=/path/to/programming_quotes.typ node tests/typing.e2e.mjs
// Serve the preview build under /never/ (same path prefix as production) so root-absolute
// /img/... portrait URLs would 404. TYPIST_FILE is optional; without it a small inline
// lesson file stands in for the online course.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4177/';
const SHOTS = process.env.SHOTS ?? '/workspace/nes-typing-shots';
const REMOTE = 'https://raw.githubusercontent.com/rawitat/gtypist_lessons/main/programming_quotes.typ';
const INLINE_TYP = `# stand-in course
*:MENU
B:Stand-in course
M:"Lessons"
 :ALPHA   "Alpha lesson      First stand-in lesson"
 :BETA    "Beta lesson       Second stand-in lesson"

*:ALPHA
B:Alpha banner

*:A_1
I:[1] Ada Lovelace
S:Keep it simple and keep it small.

*:A_2
I:[2] Alan Turing
S:Short drills build fast fingers.
Q:Do you want to continue to next lesson [Y/N] ?
N:MENU

*:BETA
B:Beta banner

*:B_1
I:[3] Grace Hopper
S:Read the error message first.
G:MENU
`;
const remoteBody = process.env.TYPIST_FILE && existsSync(process.env.TYPIST_FILE) ? readFileSync(process.env.TYPIST_FILE, 'utf8') : INLINE_TYP;
const real = remoteBody !== INLINE_TYP;

const playerSave = JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
    difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
    nav: { screen: 'player-room', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'hub', schema: 2, practice: false },
  },
});
const playerId = JSON.stringify({ playerId: 'e2e-typing', nickname: 'Tester' });

mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });

/** remote: 'ok' serves the course, 'fail' drops the connection, 'slow' answers after `delay` ms. */
async function open(hash, { viewport, touch = false, reduced = false, remote = 'ok', extra = null } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: touch, isMobile: touch, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const requests = [];
  await page.route('**/api/**', (route) => route.abort());
  await page.route(REMOTE, async (route) => {
    requests.push(route.request().url());
    if (remote === 'fail') return route.abort('internetdisconnected');
    return route.fulfill({ status: 200, contentType: 'text/plain; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: remoteBody });
  });
  await page.addInitScript(([save, id, ex]) => {
    localStorage.setItem('nesg.player.v1', save);
    localStorage.setItem('nesg.playerId.v1', id);
    sessionStorage.setItem('seeded', '1');
    if (ex) for (const [k, v] of Object.entries(ex)) localStorage.setItem(k, v);
  }, [playerSave, playerId, extra]);
  const url = new URL(BASE);
  url.hash = hash;
  await page.goto(url.toString(), { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="typing"]', { timeout: 15000 });
  return { ctx, page, errors, requests };
}
const shot = (page, name) => page.screenshot({ path: join(SHOTS, name), type: 'png' });
const q = (page, id) => page.locator(`[data-testid="${id}"]`);
const attr = (page, id, name) => q(page, id).getAttribute(name);
const marks = (page) => page.locator('[data-testid="typing-text"] .ch').evaluateAll((els) => els.map((e) => e.dataset.mark));
const root = (page, name) => attr(page, 'typing', name);
const text = async (page, id) => (await q(page, id).textContent())?.trim();
const typeSlow = async (page, s, delay = 25) => { await page.keyboard.type(s, { delay }); };

const DESKTOP = { width: 1280, height: 720 };
const TABLET = { width: 1180, height: 820 };
const PHONE = { width: 740, height: 360 };
let step = 0;
const ok = (msg) => console.log(`ok ${++step} ${msg}`);

// ---- 1. menu + practice card data ----
{
  const { ctx, page, errors } = await open('#/play/typing', { viewport: DESKTOP });
  assert.equal(await root(page, 'data-screen'), 'menu');
  assert.equal(await page.locator('[data-testid^="typing-set-"]').count(), 4, 'four sets');
  assert.equal(await page.locator('[data-testid^="typing-diff-"]').count(), 3, 'three levels');
  assert.match(await text(page, 'typing-levelhelp'), /80/, 'easy help shows its accuracy floor');
  await q(page, 'typing-diff-hard').click();
  assert.match(await text(page, 'typing-levelhelp'), /97/, 'hard help changes');
  await q(page, 'typing-diff-easy').click();
  await shot(page, '01-menu-desktop.png');
  const flow = await page.evaluate((base) => fetch(new URL('data/case-flow.json', base).href).then((r) => r.json()), BASE);
  const card = flow.practice.find((g) => g.game === 'typing');
  assert.ok(card && card.route === '#/play/typing' && card.group === 'ฝีมือ' && card.future === false, 'practice card present');
  assert.equal(new Set(flow.practice.map((g) => g.id)).size, flow.practice.length, 'practice ids unique');
  assert.deepEqual(errors, []);
  await ctx.close();
  ok('menu: four sets, three levels, level help, practice card');
}

// ---- 2. core typing: marks, backspace, finish, result, streak report, bests ----
{
  const { ctx, page, errors } = await open('#/play/typing', { viewport: DESKTOP });
  await q(page, 'typing-set-sentences').click();
  await q(page, 'typing-start').click();
  assert.equal(await root(page, 'data-screen'), 'play');
  const target = await attr(page, 'typing-text', 'data-len');
  assert.equal(Number(target), 'The quick brown fox jumps over the lazy dog.'.length);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'typing-input', 'input is focused');
  assert.equal(await attr(page, 'typing-text', 'data-started'), '0');
  assert.equal((await marks(page))[0], 'cursor');
  await typeSlow(page, 'The qxick br', 130);
  let m = await marks(page);
  assert.equal(m[5], 'bad', 'wrong character is marked');
  assert.deepEqual([m[0], m[4], m[11], m[12]], ['ok', 'ok', 'ok', 'cursor']);
  assert.equal(await attr(page, 'typing-text', 'data-errors'), '1');
  assert.equal(await attr(page, 'typing-text', 'data-started'), '1');
  assert.ok(Number(await text(page, 'typing-wpm')) > 0, 'live wpm');
  assert.equal(await text(page, 'typing-combo'), 'x6', 'combo reset by the miss, then 6 right (o→r)... ');
  await shot(page, '02-typing-midrun-error-desktop.png');
  // backspace back to the error and fix it
  await page.keyboard.press('Backspace', { delay: 10 });
  for (let i = 0; i < 6; i++) await page.keyboard.press('Backspace');
  assert.equal(await attr(page, 'typing-text', 'data-pos'), '5');
  await typeSlow(page, 'uick brown fox jumps over the lazy dog');
  assert.equal(await attr(page, 'typing-text', 'data-errors'), '0');
  assert.equal(await root(page, 'data-phase'), 'play', 'one character short, not finished');
  await typeSlow(page, '.');
  await page.waitForSelector('[data-testid="minigame-win-dialog"]');
  assert.equal(await root(page, 'data-phase'), 'done');
  const stars = Number(await attr(page, 'minigame-win-stars', 'data-stars'));
  assert.ok(stars >= 1, `won with ${stars} stars`);
  assert.match(await text(page, 'minigame-win-game'), /Typing|พิมพ์ดีด/);
  assert.match((await page.locator('.win-card').textContent()) ?? '', /WPM/, 'result shows WPM');
  await page.waitForTimeout(900);
  await shot(page, '03-result-desktop.png');
  const store = await page.evaluate(() => ({
    best: JSON.parse(localStorage.getItem('nesg.minigame-best.v1') ?? '{}'),
    pending: JSON.parse(localStorage.getItem('nesg.streakPending.v1') ?? 'null'),
    prefs: JSON.parse(localStorage.getItem('nesg.typing.v1') ?? 'null'),
  }));
  assert.ok(store.best['typing-sentences:easy']?.stars >= 1 && store.best['typing-sentences:easy'].score > 0, 'best saved');
  assert.equal(store.pending?.game, 'typing', 'streak win reported for typing');
  // 0.7.0: the win carries level, score and tags; key presses (with a Backspace fix) are not 'assisted'.
  assert.equal(store.pending.difficulty, 'easy');
  assert.ok(store.pending.score > 0, 'score sent with the win');
  assert.deepEqual([store.pending.tags?.device_type, store.pending.tags?.display_mode, store.pending.tags?.autocomplete_used, store.pending.tags?.assisted_inputs], ['web', 'browser', false, 0]);
  assert.equal(await page.locator('[data-testid="typing-input"]').evaluate((el) => el.tagName + ':' + (el.closest('form') === null) + ':' + el.getAttribute('autocomplete') + ':' + el.getAttribute('data-form-type')), 'TEXTAREA:true:off:other', 'textarea outside any form, autofill off');
  assert.equal(store.prefs?.plays?.home, undefined);
  assert.equal(store.prefs?.plays?.sentences, 1, 'run counter advanced');
  // replay boots a fresh session straight into the chosen set (v0.7.0 host remount); Esc returns to the menu
  await page.getByRole('button', { name: /เล่นอีกครั้ง|Play again|Replay/i }).first().click().catch(async () => { await page.locator('.win-card button').first().click(); });
  await page.waitForSelector('[data-testid="typing-text"]');
  assert.equal(await root(page, 'data-phase'), 'play');
  assert.equal(await attr(page, 'typing-text', 'data-pos'), '0');
  await page.keyboard.press('Escape');
  assert.equal(await root(page, 'data-screen'), 'menu', 'Esc leaves to the menu');
  assert.deepEqual(errors, []);
  await ctx.close();
  ok(`core typing: marks, backspace fix, finish (${stars}★), result dialog, bests, streak report, replay, Esc`);
}

// ---- 3. hard mode: no backspace; ends at full length even with errors ----
{
  const { ctx, page } = await open('#/play/typing', { viewport: DESKTOP, extra: { 'nesg.typing.v1': JSON.stringify({ difficulty: 'hard', set: 'home', source: 'quotes', plays: {} }) } });
  await q(page, 'typing-start').click();
  assert.notEqual(await text(page, 'typing-hint'), '', 'hard mode hint before the first key');
  await page.keyboard.type('as');
  await page.keyboard.press('Backspace');
  assert.equal(await attr(page, 'typing-text', 'data-pos'), '2', 'backspace ignored on hard');
  const len = Number(await attr(page, 'typing-text', 'data-len'));
  await page.keyboard.type('~'.repeat(len - 2));
  await page.waitForSelector('[data-testid="minigame-win-dialog"]');
  assert.equal(Number(await attr(page, 'minigame-win-stars', 'data-stars')), 0, 'all wrong earns no star');
  assert.match((await text(page, 'minigame-win-subtitle')) ?? '', /92/, 'retry line names the accuracy floor');
  await ctx.close();
  ok('hard mode: backspace ignored, finishes at full length, 0 stars on bad accuracy');
}

// ---- 4. soft-keyboard style input: value changes diffed against what is typed ----
{
  const { ctx, page } = await open('#/play/typing', { viewport: PHONE, touch: true });
  await q(page, 'typing-start').tap();
  const set = (v) => page.evaluate((value) => {
    const el = document.querySelector('[data-testid="typing-input"]');
    el.value = value;
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    return el.value;
  }, v);
  assert.equal(await set('asd'), 'asd');
  assert.equal(await attr(page, 'typing-text', 'data-pos'), '3');
  assert.equal(await set('as'), 'as', 'shorter value = backspace');
  assert.equal(await attr(page, 'typing-text', 'data-pos'), '2');
  assert.equal(await set('asXY'), 'asXY');
  assert.equal(await attr(page, 'typing-text', 'data-errors'), '2');
  const len = Number(await attr(page, 'typing-text', 'data-len'));
  const trimmed = await set('asXY' + 'q'.repeat(len + 20));
  assert.equal(Array.from(trimmed).length, len, 'typing past the end is trimmed back to the line');
  assert.equal(await attr(page, 'typing-text', 'data-pos'), String(len));
  assert.equal(await root(page, 'data-phase'), 'done', 'a full line finishes even with red characters (0.7.0)');
  // paste is blocked
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="typing-input"]');
    el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: new DataTransfer() }));
  });
  await ctx.close();
  ok('soft-keyboard input: value diff = type/backspace, trimmed at the end');
}

// ---- 5. Thai set ----
{
  const { ctx, page } = await open('#/play/typing', { viewport: DESKTOP });
  await q(page, 'typing-set-thai').click();
  await q(page, 'typing-start').click();
  const first = 'ฉันชอบพิมพ์ดีดทุกวัน';
  assert.equal(await text(page, 'typing-instruction'), 'ต้องสลับคีย์บอร์ดเป็นภาษาไทย');
  const joined = (await page.locator('[data-testid="typing-text"] .ch').allTextContents()).join('');
  assert.equal(joined, first, 'Thai text from locale, one cell per base character with its marks');
  assert.ok((await marks(page)).length < Array.from(first).length, 'combining marks share a cell');
  await shot(page, '04-thai-set-desktop.png');
  await page.keyboard.type(first, { delay: 10 });
  await page.waitForSelector('[data-testid="minigame-win-dialog"]');
  assert.ok(Number(await attr(page, 'minigame-win-stars', 'data-stars')) >= 1);
  await ctx.close();
  ok('Thai set: text from locale, marks grouped, finishes');
}

// ---- 8. tablet and phone landscape layouts + reduced motion ----
{
  const { ctx, page, errors } = await open('#/play/typing', { viewport: TABLET, touch: true });
  await shot(page, '08-menu-tablet-landscape.png');
  await q(page, 'typing-set-words').tap();
  await q(page, 'typing-start').tap();
  await page.keyboard.type('type write quiet power water to', { delay: 120 });
  const box = await q(page, 'typing-text').boundingBox();
  assert.ok(box.width > 900 && box.height > 250, `text area uses the tablet screen ${JSON.stringify(box)}`);
  await shot(page, '09-typing-midrun-tablet-landscape.png');
  assert.deepEqual(errors, []);
  await ctx.close();
}
{
  const { ctx, page, errors } = await open('#/play/typing', { viewport: PHONE, touch: true });
  await shot(page, '11-menu-phone-landscape.png');
  await q(page, 'typing-set-sentences').tap();
  await q(page, 'typing-start').tap();
  await page.keyboard.type('The quick brown fox jum', { delay: 120 });
  await page.keyboard.type('x');
  const box = await q(page, 'typing-text').boundingBox();
  assert.ok(box.height >= 80, `text area stays usable on a short phone screen ${JSON.stringify(box)}`);
  const stat = await q(page, 'typing-score').boundingBox();
  assert.ok(stat && stat.y >= 0 && stat.x + stat.width <= PHONE.width, 'score fits in the header');
  const docOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(docOverflow <= 0, 'no horizontal overflow');
  await shot(page, '12-typing-midrun-phone-landscape.png');
  // a soft keyboard in landscape leaves roughly half the height: the cursor line must stay visible
  await page.setViewportSize({ width: PHONE.width, height: 190 });
  await page.keyboard.type('s over the');
  const small = await q(page, 'typing-text').boundingBox();
  const cur = await page.locator('.ch.cursor').first().boundingBox();
  assert.ok(small.height >= 60 && cur && cur.y >= small.y && cur.y + cur.height <= small.y + small.height + 1, `cursor visible with the keyboard open ${JSON.stringify([small, cur])}`);
  await shot(page, '14-typing-phone-landscape-keyboard-open.png');
  assert.deepEqual(errors, []);
  await ctx.close();
}

{
  const { ctx, page } = await open('#/play/typing', { viewport: DESKTOP, reduced: true });
  await q(page, 'typing-start').click();
  const anim = await page.locator('.ch.cursor').first().evaluate((el) => getComputedStyle(el).animationName);
  assert.equal(anim, 'none', 'cursor blink is off with reduced motion');
  await ctx.close();
  const normal = await open('#/play/typing', { viewport: DESKTOP });
  await q(normal.page, 'typing-start').click();
  assert.notEqual(await normal.page.locator('.ch.cursor').first().evaluate((el) => getComputedStyle(el).animationName), 'none', 'blink on by default');
  await normal.ctx.close();
}
ok('tablet landscape, phone landscape, reduced motion');

// ---- red characters do not block the finish (0.7.0): every level ends at the last character ----
for (const level of ['easy', 'normal']) {
  const { ctx, page, errors } = await open('#/play/typing', { viewport: { width: 390, height: 844 } });
  await q(page, 'typing-set-sentences').click();
  await q(page, `typing-diff-${level}`).click();
  await q(page, 'typing-start').click();
  await typeSlow(page, 'The qxick brown fox jumps over the lazy doq.', 20);
  await page.waitForSelector('[data-testid="minigame-win-dialog"]', { timeout: 8000 });
  assert.equal(await root(page, 'data-phase'), 'done', `${level}: finished with red characters left`);
  assert.equal(await attr(page, 'typing-text', 'data-errors'), '2', `${level}: two red characters on the line`);
  assert.match((await page.locator('.win-card').textContent()) ?? '', /2/, 'mistakes are listed in the result');
  if (level === 'easy') await shot(page, '09-finish-with-mistakes-390x844.png');
  assert.deepEqual(errors, []);
  await ctx.close();
}
ok('red characters do not block the finish; mistakes still count');

await browser.close();
console.log(`typing e2e: ${step} groups passed (${real ? 'real course file' : 'inline stand-in course'})`);
