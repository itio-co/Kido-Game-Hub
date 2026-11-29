// Typist game: opens on a random quote, shuffle from every category, category in the header,
// end-modal "สุ่มบทใหม่", and option-C / landscape portrait layout.
//   BASE=http://127.0.0.1:4257/never/ CHROME=/usr/bin/google-chrome \
//     SHOTS=/tmp/typist-e2e node tests/typist.e2e.mjs
// /api/ is aborted. The typist course fetch is allowed (or fulfilled from TYPIST_FILE / a stand-in).
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4257/never/';
const SHOTS = process.env.SHOTS ?? '/tmp/typist-e2e';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
mkdirSync(SHOTS, { recursive: true });
const REMOTE = 'https://raw.githubusercontent.com/rawitat/gtypist_lessons/main/programming_quotes.typ';
const INLINE_TYP = `*:MENU
B:Mini Quotes Course
M:"The mini course has these lessons"
 :ONE      "First lesson         Two short quotes"
 :TWO      "Second lesson        One drill, one tutorial"

*:ONE
B:First lesson

*:ONE_1
I:[1] Ada Lovelace, a note
S:Programs should be small.

*:ONE_2
I:[2] Bjarne Stroustrup
S:There are only two kinds of languages.

*:TWO
B:Second lesson

*:TWO_1
I:[3] Ken Thompson
S:One of my most productive days was throwing away code.
`;
const remoteBody = process.env.TYPIST_FILE && existsSync(process.env.TYPIST_FILE) ? readFileSync(process.env.TYPIST_FILE, 'utf8') : INLINE_TYP;
const real = Boolean(process.env.TYPIST_LIVE);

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
const playerId = JSON.stringify({ playerId: 'e2e-typist', nickname: 'นักสืบ100' });

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function open(hash, { viewport, touch = false, remote = 'ok', typ } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', (route) => route.abort());
  const course = typ ?? remoteBody;
  const stubCourse = remote === 'fail' ? false : Boolean(typ) || !real;
  if (remote === 'fail') {
    await page.route(REMOTE, (route) => route.abort('internetdisconnected'));
  } else if (stubCourse) {
    await page.route(REMOTE, (route) => route.fulfill({
      status: 200,
      contentType: 'text/plain; charset=utf-8',
      headers: { 'access-control-allow-origin': '*' },
      body: course,
    }));
  }
  await page.addInitScript(([save, id]) => {
    localStorage.setItem('nesg.player.v1', save);
    localStorage.setItem('nesg.playerId.v1', id);
    sessionStorage.setItem('seeded', '1');
  }, [playerSave, playerId]);
  const url = new URL(BASE);
  url.hash = hash;
  await page.goto(url.toString(), { waitUntil: 'domcontentloaded' });
  return { ctx, page, errors };
}

const q = (page, id) => page.locator(`[data-testid="${id}"]`);
const typableText = async (page) => (await page.locator('[data-testid="typist-text"] .ch').allTextContents()).join('').replaceAll('\u00a0', ' ');

async function waitQuote(page) {
  await page.waitForSelector('[data-testid="typist-quote-card"]', { timeout: 30000 });
}

async function finishQuote(page) {
  const text = await typableText(page);
  await q(page, 'typist-input').evaluate((el, value) => {
    el.focus();
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, text);
  await page.waitForSelector('[data-testid="minigame-win-dialog"]', { timeout: 10000 });
}

async function assertBackgroundPortrait(page, where) {
  const card = await q(page, 'typist-quote-card').boundingBox();
  const panel = await q(page, 'typist-text').boundingBox();
  const port = await q(page, 'typist-portrait-col').boundingBox();
  assert.ok(panel && port && card, `${where}: quote panel and portrait visible`);
  assert.ok(Math.abs(port.x - card.x) <= 2 && Math.abs(port.width - card.width) <= 4, `${where}: portrait should span the card width ${JSON.stringify({ card, port })}`);
  assert.ok(port.height >= card.height * 0.9, `${where}: portrait should fill the card height ${JSON.stringify({ card, port })}`);
  assert.ok(panel.y >= port.y - 1 && panel.y + panel.height <= port.y + port.height + 4, `${where}: quote panel should sit over the portrait ${JSON.stringify({ panel, port })}`);
  const theme = await readQuotePanelTheme(page);
  assert.equal(theme.rgb.replace(/\s/g, ''), '255,255,255', `${where}: default --typist-quote-panel-rgb should be white, got ${JSON.stringify(theme)}`);
  assert.ok(Math.abs(theme.alpha - 0.7) <= 0.001, `${where}: default --typist-quote-panel-alpha should be 0.7, got ${JSON.stringify(theme)}`);
  assertPanelMatchesToken(theme, where);
}

async function readQuotePanelTheme(page) {
  return page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const rgb = root.getPropertyValue('--typist-quote-panel-rgb').trim();
    const alphaRaw = root.getPropertyValue('--typist-quote-panel-alpha').trim();
    const tokenBg = root.getPropertyValue('--typist-quote-panel-bg').trim();
    const c = getComputedStyle(document.querySelector('[data-testid="typist-text"]')).backgroundColor;
    const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/);
    const bg = m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] == null ? 1 : +m[4] } : { raw: c };
    return { rgb, alpha: Number(alphaRaw), tokenBg, bg };
  });
}

function assertPanelMatchesToken(theme, where) {
  const parts = theme.rgb.split(',').map((s) => Number(s.trim()));
  assert.ok(parts.length === 3 && parts.every(Number.isFinite), `${where}: --typist-quote-panel-rgb should be r, g, b, got ${JSON.stringify(theme)}`);
  assert.ok(Number.isFinite(theme.alpha), `${where}: --typist-quote-panel-alpha should be a number, got ${JSON.stringify(theme)}`);
  assert.ok(theme.tokenBg.includes('var(--typist-quote-panel-rgb)') || theme.tokenBg.includes('rgba'), `${where}: --typist-quote-panel-bg should be defined, got ${JSON.stringify(theme)}`);
  assert.ok(Math.abs(theme.bg.r - parts[0]) <= 2 && Math.abs(theme.bg.g - parts[1]) <= 2 && Math.abs(theme.bg.b - parts[2]) <= 2, `${where}: panel color should follow the theme token, got ${JSON.stringify(theme)}`);
  assert.ok(theme.bg.a != null && Math.abs(theme.bg.a - theme.alpha) <= 0.05, `${where}: panel alpha should follow --typist-quote-panel-alpha, got ${JSON.stringify(theme)}`);
}

async function assertSideBySide(page, where) {
  const card = await q(page, 'typist-quote-card').boundingBox();
  const quote = await q(page, 'typist-quote').boundingBox();
  const port = await q(page, 'typist-portrait-col').boundingBox();
  assert.ok(quote && port && card, `${where}: quote and portrait visible`);
  assert.ok(port.x >= quote.x + quote.width - 8, `${where}: portrait should sit to the right of the quote ${JSON.stringify({ quote, port })}`);
}

async function assertCaretInView(page, where) {
  const cur = page.locator('[data-testid="typist-text"] .ch.cursor').first();
  await cur.waitFor({ state: 'visible' });
  const box = await cur.boundingBox();
  const header = await page.locator('.top').boundingBox();
  const foot = await page.locator('.foot').boundingBox();
  const vp = page.viewportSize();
  assert.ok(box && vp, `${where}: caret and viewport`);
  assert.ok(box.y >= 0 && box.y + box.height <= vp.height, `${where}: caret outside viewport ${JSON.stringify({ box, vp })}`);
  if (header) assert.ok(box.y + 0.5 >= header.y + header.height, `${where}: caret is under the header ${JSON.stringify({ box, header })}`);
  if (foot) assert.ok(box.y + box.height <= foot.y + 0.5, `${where}: caret is under the footer ${JSON.stringify({ box, foot })}`);
}

let step = 0;
const ok = (msg) => console.log(`ok ${++step} ${msg}`);

{
  const { ctx, page, errors } = await open('#/play/typist', { viewport: { width: 1280, height: 720 } });
  const flow = await page.evaluate((base) => fetch(new URL('data/case-flow.json', base).href).then((r) => r.json()), BASE);
  const typist = flow.practice.find((g) => g.game === 'typist');
  const typing = flow.practice.find((g) => g.game === 'typing');
  assert.ok(typist && typist.route === '#/play/typist' && typist.group === 'ฝีมือ' && typist.future === false, 'typist practice card');
  assert.ok(typing && typing.route === '#/play/typing', 'typing card remains');
  assert.equal(new Set(flow.practice.map((g) => g.id)).size, flow.practice.length, 'practice ids unique');
  await waitQuote(page);
  assert.equal(await page.getAttribute('[data-testid="typist"]', 'data-screen'), 'play');
  const category = (await q(page, 'typist-category').innerText()).trim();
  assert.ok(category.length > 0 && category !== 'Programming quotes' && category !== 'คำคมโปรแกรมมิ่ง', `category in header, got ${category}`);
  assert.equal(await q(page, 'typist-shuffle').count(), 1);
  assert.equal(await q(page, 'typist-restart').count(), 1);
  assert.equal(await q(page, 'typist-diff').count(), 1);
  assert.match(await page.locator('.ttl .ver').innerText(), /typist@1\.0\.2/);
  const before = {
    author: await page.getAttribute('[data-testid="typist"]', 'data-author'),
    drill: await page.getAttribute('[data-testid="typist"]', 'data-drill'),
    lesson: await page.getAttribute('[data-testid="typist"]', 'data-lesson'),
    category,
    diff: await page.getAttribute('[data-testid="typist"]', 'data-difficulty'),
  };
  await q(page, 'typist-shuffle').click();
  await page.waitForFunction((prev) => document.querySelector('[data-testid="typist"]')?.getAttribute('data-drill') !== prev, before.drill, { timeout: 8000 });
  const after = {
    author: await page.getAttribute('[data-testid="typist"]', 'data-author'),
    drill: await page.getAttribute('[data-testid="typist"]', 'data-drill'),
    lesson: await page.getAttribute('[data-testid="typist"]', 'data-lesson'),
    category: (await q(page, 'typist-category').innerText()).trim(),
    diff: await page.getAttribute('[data-testid="typist"]', 'data-difficulty'),
  };
  assert.notEqual(after.drill, before.drill, 'shuffle changes the quote');
  assert.equal(after.diff, before.diff, 'shuffle keeps difficulty');
  await finishQuote(page);
  const label = (await q(page, 'minigame-win-game').innerText()).trim();
  assert.match(label, new RegExp(after.category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  assert.equal((await q(page, 'typist-shuffle-again').innerText()).trim(), 'สุ่มบทใหม่');
  await q(page, 'typist-shuffle-again').click();
  await page.waitForSelector('[data-testid="minigame-win-dialog"]', { state: 'detached', timeout: 8000 });
  await waitQuote(page);
  const shuffled = await page.getAttribute('[data-testid="typist"]', 'data-drill');
  assert.notEqual(shuffled, after.drill, 'modal shuffle loads another quote');
  assert.equal(await page.getAttribute('[data-testid="typist"]', 'data-difficulty'), after.diff);
  assert.deepEqual(errors, []);
  await ctx.close();
  ok(`auto-start, header category (${after.category}), shuffle, end-modal shuffle`);
}

{
  const { ctx, page, errors } = await open('#/play/typist', { viewport: { width: 390, height: 844 }, touch: true });
  await waitQuote(page);
  await q(page, 'typist-input').evaluate((el) => el.focus());
  await assertBackgroundPortrait(page, '390x844');
  await page.evaluate(() => document.documentElement.style.setProperty('--typist-quote-panel-alpha', '0.4'));
  assertPanelMatchesToken(await readQuotePanelTheme(page), '390x844 override 0.4');
  await page.evaluate(() => document.documentElement.style.removeProperty('--typist-quote-panel-alpha'));
  await assertCaretInView(page, '390x844');
  const img = page.locator('[data-testid="typist-portrait"] img');
  if (await img.count()) {
    const w = await img.evaluate((el) => el.naturalWidth);
    if (w) assert.ok(w > 0, 'portrait loaded');
  }
  await ctx.close();
  assert.deepEqual(errors, []);
  ok('option C at 390x844: photo behind a translucent panel, caret in view');
}

{
  const { ctx, page, errors } = await open('#/play/typist', { viewport: { width: 390, height: 420 }, touch: true });
  await waitQuote(page);
  await q(page, 'typist-input').evaluate((el) => el.focus());
  await assertBackgroundPortrait(page, '390x420');
  await assertCaretInView(page, '390x420');
  await ctx.close();
  assert.deepEqual(errors, []);
  ok('option C at 390x420');
}

{
  const { ctx, page, errors } = await open('#/play/typist', { viewport: { width: 844, height: 390 }, touch: true });
  await waitQuote(page);
  await assertSideBySide(page, '844x390');
  await assertCaretInView(page, '844x390');
  await ctx.close();
  assert.deepEqual(errors, []);
  ok('landscape 844x390 keeps the photo on the right');
}

{
  const { ctx, page } = await open('#/play/typist', { viewport: { width: 1280, height: 720 }, remote: 'fail' });
  await page.waitForSelector('[data-testid="typist-error"]', { timeout: 15000 });
  await q(page, 'typist-use-sample').click();
  await waitQuote(page);
  await ctx.close();
  ok('load error shows fallback and sample starts a quote');
}


{
  const typ = `*:MENU
B:Mini Quotes Course
M:"lessons"
 :C_CPP       "C, C++, Objective-C            C family"
*:C_CPP
I:[1] Bjarne Stroustrup
S:There are only two kinds of languages.
`;
  const { ctx, page, errors } = await open('#/play/typist', { viewport: { width: 1280, height: 720 }, typ });
  await waitQuote(page);
  assert.equal(await page.getAttribute('[data-testid="typist-portrait"]', 'data-kind'), 'photo');
  const src = await page.locator('[data-testid="typist-portrait"] img').getAttribute('src');
  assert.match(src ?? '', /portraits/);
  assert.doesNotMatch(src ?? '', /typist\/stock/);
  assert.deepEqual(errors, []);
  await ctx.close();
  ok('a quote with a person image keeps the author portrait');
}

{
  const typ = `*:MENU
B:Mini Quotes Course
M:"lessons"
 :GENERAL       "General Wisdoms                Wisdoms"
*:GENERAL
I:[1] Zara Noportrait
S:A short quote without a person image.
`;
  const { ctx, page, errors } = await open('#/play/typist', { viewport: { width: 390, height: 844 }, touch: true, typ });
  await waitQuote(page);
  assert.equal((await q(page, 'typist-category').innerText()).trim(), 'General Wisdoms');
  assert.equal(await page.getAttribute('[data-testid="typist-portrait"]', 'data-kind'), 'stock');
  const src = await page.locator('[data-testid="typist-portrait"] img').getAttribute('src');
  assert.match(src ?? '', /typist\/stock\/general-wisdoms\//);
  const w = await page.locator('[data-testid="typist-portrait"] img').evaluate((el) => el.complete ? el.naturalWidth : new Promise((resolve, reject) => {
    el.addEventListener('load', () => resolve(el.naturalWidth), { once: true });
    el.addEventListener('error', () => reject(new Error('stock image error ' + el.src)), { once: true });
  }));
  assert.ok(w > 0, `stock image should load, naturalWidth=${w}, src=${src}`);
  const credit = (await q(page, 'typist-photo-credit').innerText()).trim();
  assert.ok(credit.length > 0, 'stock photo credit is shown');
  const ids = new Set([await page.getAttribute('[data-testid="typist-portrait"]', 'data-stock')]);
  for (let i = 0; i < 24; i++) {
    await q(page, 'typist-restart').click();
    await waitQuote(page);
    ids.add(await page.getAttribute('[data-testid="typist-portrait"]', 'data-stock'));
  }
  assert.ok(ids.size >= 2, `restart should re-roll the stock photo, got ${[...ids]}`);
  await assertBackgroundPortrait(page, '390x844 stock');
  assert.deepEqual(errors, []);
  await ctx.close();
  ok('a quote without a person image uses a category stock photo, and restart may re-roll it');
}

{
  // 0.7.0: red characters do not block the finish; they count as mistakes.
  const { ctx, page, errors } = await open('#/play/typist', { viewport: { width: 390, height: 844 }, touch: true });
  await waitQuote(page);
  const text = await typableText(page);
  const bad = text[0] + (text[1] === 'x' ? 'y' : 'x') + text.slice(2, -1) + (text.at(-1) === 'q' ? 'z' : 'q');
  await q(page, 'typist-input').evaluate((el, value) => { el.focus(); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); }, bad);
  await page.waitForSelector('[data-testid="minigame-win-dialog"]', { timeout: 8000 });
  assert.equal(await q(page, 'typist').getAttribute('data-phase'), 'done', 'finished with red characters left');
  assert.equal(await page.getAttribute('[data-testid="typist-text"]', 'data-errors'), '2', 'two red characters on the line');
  assert.match(await q(page, 'minigame-win-detail').innerText(), /พิมพ์ผิด 2|errors? 2/i, 'mistakes listed in the result');
  assert.deepEqual(errors, []);
  await ctx.close();
  ok('red characters do not block the finish; mistakes are counted');
}

{
  // 0.7.0 (t560u): the hidden field is a textarea outside any form with no credential/address-like name,
  // so Chrome Android shows no autofill bar (keys, cards, location). Keyboard suggestions stay on.
  const { ctx, page, errors } = await open('#/play/typist', { viewport: { width: 390, height: 844 }, touch: true });
  await waitQuote(page);
  const info = await q(page, 'typist-input').evaluate((el) => ({
    tag: el.tagName, form: el.closest('form') === null, name: el.getAttribute('name'), id: el.getAttribute('id'), type: el.getAttribute('type'),
    autocomplete: el.getAttribute('autocomplete'), formType: el.getAttribute('data-form-type'), aria: el.getAttribute('aria-autocomplete'),
    rows: el.getAttribute('rows'), autocorrect: el.getAttribute('autocorrect'), spellcheck: el.getAttribute('spellcheck'),
    inputmode: el.getAttribute('inputmode'), enterkeyhint: el.getAttribute('enterkeyhint'),
  }));
  assert.deepEqual(info, {
    tag: 'TEXTAREA', form: true, name: null, id: null, type: null, autocomplete: 'off', formType: 'other', aria: 'none',
    rows: '1', autocorrect: 'off', spellcheck: 'false', inputmode: 'text', enterkeyhint: 'done',
  });
  // Enter never adds a line break; typing goes on as before.
  await q(page, 'typist-input').focus();
  const text = await typableText(page);
  await page.keyboard.type(text.slice(0, 3));
  await page.keyboard.press('Enter');
  assert.equal(await q(page, 'typist-input').inputValue(), text.slice(0, 3), 'no newline in the field');
  assert.equal(await page.locator('[data-testid="typist-text"] .ch.ok').count(), 3);
  assert.deepEqual(errors, []);
  await ctx.close();
  ok('typing field is a textarea outside a form with autofill hints off');
}

{
  // 0.7.0 (t558u/t559u): keyboard suggestions / bursts are tagged on the win, never blocked.
  const readPending = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('nesg.streakPending.v1') ?? 'null'));
  const play = async (assisted) => {
    const { ctx, page, errors } = await open('#/play/typist', { viewport: { width: 390, height: 844 }, touch: true });
    await waitQuote(page);
    const text = await typableText(page);
    await q(page, 'typist-input').focus();
    if (assisted) {
      // A suggestion that replaces the word, then a multi-character burst for the rest.
      const cut = Math.min(4, text.length - 1);
      await q(page, 'typist-input').evaluate((el, [v]) => { el.value = v; el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' })); }, [text.slice(0, cut)]);
      await q(page, 'typist-input').evaluate((el, [v]) => { el.value = v; el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: v })); }, [text]);
    } else {
      await page.keyboard.type(text, { delay: 0 });
    }
    await page.waitForSelector('[data-testid="minigame-win-dialog"]', { timeout: 15000 });
    const pending = await readPending(page);
    assert.deepEqual(errors, []);
    await ctx.close();
    return pending;
  };
  const self = await play(false);
  assert.equal(self?.game, 'typist');
  assert.equal(self.tags?.autocomplete_used, false, 'normal key presses are not tagged');
  assert.equal(self.tags?.assisted_inputs, 0);
  assert.match(String(self.tags?.device_type), /^(mobile|tablet|web)$/, 'device tag present (headless UA reads as web)');
  assert.match(String(self.difficulty), /^(easy|normal|hard)$/);
  assert.ok(Number(self.score) > 0, 'score sent with the win');
  const helped = await play(true);
  assert.equal(helped.tags?.autocomplete_used, true, 'insertReplacementText / burst tagged');
  assert.equal(helped.tags?.assisted_inputs, 2);
  ok('assisted input is tagged on the win; normal typing is not');
}

await browser.close();
console.log(`typist e2e: ${step} groups passed (${real ? 'live typist file' : 'inline/mocked course'})`);
