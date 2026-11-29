// Win flow, the same for every minigame (MinigameHost in minigame-core):
//   win → score summary → "play again" → streak-complete screen (only if this win counted today)
//   → splash/loading → a FRESH game session (old one unmounted, no carried-over round state, no leaked timers).
// Needs a browser and the Worker with a local D1 (the streak is counted by the real API code):
//   BASE=http://127.0.0.1:4259/never/ CHROME=/usr/bin/google-chrome-stable SHOTS=/tmp/winflow node tests/winFlow.e2e.mjs
// The streak reply is delayed on purpose so it lands AFTER "play again" is pressed (the race in the bug report).
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4259/never/';
const SHOTS = process.env.SHOTS ?? '/tmp/winflow';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
mkdirSync(SHOTS, { recursive: true });
const REMOTE = 'https://raw.githubusercontent.com/rawitat/gtypist_lessons/main/programming_quotes.typ';
const TYP = `*:MENU
B:Mini
M:"m"
 :ONE      "One"

*:ONE
B:One

*:ONE_1
I:[1] Ada
S:Hello world.

*:ONE_2
I:[2] Ken
S:Keep it simple.
`;
const nav = { screen: 'player-room', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'hub', schema: 2, practice: false };
const playerSave = JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 }, caseState: { facts: {} },
  flow: { evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false, difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], nav },
});
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });
const q = (page, id) => page.locator(`[data-testid="${id}"]`);

/** Records every flow state change with a timestamp, and counts live intervals and window keydown listeners. */
const probe = () => {
  const ivs = new Set();
  const si = window.setInterval.bind(window);
  const ci = window.clearInterval.bind(window);
  window.setInterval = (...a) => { const id = si(...a); ivs.add(id); return id; };
  window.clearInterval = (id) => { ivs.delete(id); return ci(id); };
  const keys = new Set();
  const ae = window.addEventListener.bind(window);
  const re = window.removeEventListener.bind(window);
  window.addEventListener = (type, fn, o) => { if (type === 'keydown') keys.add(fn); return ae(type, fn, o); };
  window.removeEventListener = (type, fn, o) => { if (type === 'keydown') keys.delete(fn); return re(type, fn, o); };
  window.__live = () => ({ intervals: ivs.size, keydown: keys.size });
  const log = [];
  window.__flow = log;
  let last = '';
  const state = () => {
    const host = document.querySelector('[data-testid="minigame-host"]');
    const parts = [
      document.querySelector('[data-testid="minigame-win-dialog"]') ? 'summary' : '',
      document.querySelector('[data-testid="streak-celebrate-dialog"]') ? 'streak' : '',
      document.querySelector('[data-testid="minigame-splash"][data-step="splash"]') ? 'splash' : '',
      host?.querySelector('[data-testid="typist"], .rhythm, .play, [data-testid="rhythm-seed"]') || document.querySelector('[data-testid="typist"]') ? `game#${host?.getAttribute('data-session')}` : '',
    ].filter(Boolean).join('+');
    if (parts !== last) { last = parts; log.push(parts || 'empty'); }
  };
  new MutationObserver(state).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-step', 'data-session'] });
};

async function open(hash, { extra, delayStreakMs = 0 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route(REMOTE, (route) => route.fulfill({ status: 200, contentType: 'text/plain; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: TYP }));
  if (delayStreakMs) {
    await page.route('**/api/players/me/streak/win', async (route) => { await new Promise((r) => setTimeout(r, delayStreakMs)); await route.continue(); });
  }
  const id = `e2e-winflow-${hash.replace(/\W/g, '')}-${Date.now()}`;
  await page.addInitScript(([save, pid, more]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', save);
    localStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId: pid, nickname: 'Tester' }));
    for (const [k, v] of Object.entries(more ?? {})) localStorage.setItem(k, v);
    sessionStorage.setItem('seeded', '1');
  }, [playerSave, id, extra ?? null]);
  await page.addInitScript(probe);
  const url = new URL(BASE);
  url.hash = hash;
  await page.goto(url.toString(), { waitUntil: 'domcontentloaded' });
  return { ctx, page, errors };
}

async function finishTypist(page) {
  await page.waitForSelector('[data-testid="typist-quote-card"]', { timeout: 30000 });
  const text = (await page.locator('[data-testid="typist-text"] .ch').allTextContents()).join('').replaceAll('\u00a0', ' ');
  await q(page, 'typist-input').evaluate((el, value) => { el.focus(); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); }, text);
  await q(page, 'minigame-win-dialog').waitFor({ timeout: 10000 });
}
const session = (page) => page.getAttribute('[data-testid="minigame-host"]', 'data-session');
const live = (page) => page.evaluate(() => window.__live());

// ---------- typist: the win counts today's streak ----------
{
  const { ctx, page, errors } = await open('#/play/typist', { delayStreakMs: 1500 });
  await finishTypist(page);
  assert.equal(await session(page), '1');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, 'typist-1-summary.png') });
  assert.equal(await q(page, 'streak-celebrate-dialog').count(), 0, 'no streak screen over the summary');
  const atWin = await live(page);

  // สุ่มบทใหม่ is the default action: first in the card, focused, primary style; play again / close are secondary.
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'typist-shuffle-again', 'shuffle has focus');
  assert.ok(await page.evaluate(() => {
    const sh = document.querySelector('[data-testid="typist-shuffle-again"]');
    const re = document.querySelector('[data-testid="minigame-win-replay"]');
    return !!(sh && re && sh.compareDocumentPosition(re) & Node.DOCUMENT_POSITION_FOLLOWING);
  }), 'shuffle comes before play again');
  assert.equal(await q(page, 'minigame-win-replay').getAttribute('class').then((c) => /\bghost\b/.test(c ?? '')), true, 'play again is secondary');
  const drill1 = await page.getAttribute('[data-testid="typist"]', 'data-drill');
  await page.keyboard.press('Enter'); // Enter on the summary = shuffle; the streak reply is still in flight
  await q(page, 'streak-celebrate-dialog').waitFor({ timeout: 8000 });
  await page.waitForTimeout(400);
  // The old session is gone and the new one has not started: no game component, no input, no timer.
  assert.equal(await q(page, 'typist').count(), 0, 'old session unmounted, new one not started while the streak screen is up');
  assert.equal(await q(page, 'typist-input').count(), 0, 'no input');
  assert.equal(await session(page), '1', 'no new session yet');
  assert.equal(await q(page, 'minigame-splash').getAttribute('data-step'), 'streak');
  await page.screenshot({ path: join(SHOTS, 'typist-2-streak.png') });

  await page.locator('[data-testid="streak-celebrate-dialog"] button').last().click();
  await page.locator('[data-testid="minigame-splash"][data-step="splash"]').waitFor({ timeout: 4000 });
  assert.equal(await q(page, 'typist').count(), 0, 'game not started while the splash/loading screen is up');
  assert.equal(await page.locator('[data-testid="minigame-splash"] .mg-splash-spinner').count(), 1, 'loading indicator');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, 'typist-3-splash.png') });

  await q(page, 'minigame-splash').waitFor({ state: 'detached', timeout: 8000 });
  await page.waitForSelector('[data-testid="typist-quote-card"]', { timeout: 15000 });
  assert.equal(await session(page), '2', 'a fresh session (new key)');
  assert.notEqual(await page.getAttribute('[data-testid="typist"]', 'data-drill'), drill1, 'สุ่มบทใหม่ gives a different quote in the new session');
  assert.equal(await q(page, 'typist-input').inputValue(), '', 'previous round text does not carry over');
  assert.equal(await q(page, 'minigame-win-dialog').count(), 0, 'previous result does not carry over');
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(SHOTS, 'typist-4-new-game.png') });
  const flow = await page.evaluate(() => window.__flow);
  // Each entry is the set of visible layers, e.g. "summary+game#1". Reduce to the first index where each step appears.
  const has = (k, tok) => flow[k].split('+').some((t) => t.replace(/#\d+/, '') === tok);
  const first = (tok, from = 0) => flow.findIndex((_, k) => k >= from && has(k, tok));
  const iSummary = first('summary');
  const iStreak = first('streak', iSummary + 1);
  const iSplash = first('splash', iStreak + 1);
  const iGame = first('game', iSplash + 1);
  assert.ok(iSummary >= 0 && iStreak > iSummary && iSplash > iStreak && iGame > iSplash, `order: ${flow.join(' → ')}`);
  for (let k = iSummary + 1; k < iGame; k++) assert.ok(!has(k, 'game'), `no game mounted between summary and the new game: ${flow.join(' → ')}`);
  assert.ok(!flow.some((s) => s.includes('streak') && s.includes('game')), `streak screen never over a running game: ${flow.join(' → ')}`);

  // Leak check: one more session; live timers and key listeners stay flat across sessions.
  const s2 = await live(page);
  await finishTypist(page);
  await q(page, 'minigame-win-replay').click();
  await q(page, 'minigame-splash').waitFor({ state: 'detached', timeout: 10000 });
  await page.waitForSelector('[data-testid="typist-quote-card"]', { timeout: 15000 });
  await page.waitForTimeout(400);
  const s3 = await live(page);
  assert.equal(await session(page), '3');
  assert.equal(await q(page, 'streak-celebrate-dialog').count(), 0, 'no duplicate streak screen on the second win');
  assert.equal(s3.keydown, s2.keydown, `keydown listeners do not pile up: ${JSON.stringify({ atWin, s2, s3 })}`);
  assert.equal(s3.intervals, s2.intervals, `intervals do not pile up: ${JSON.stringify({ atWin, s2, s3 })}`);
  assert.deepEqual(errors, []);
  console.log(`ok typist: ${flow.join(' → ')} | live ${JSON.stringify({ atWin, s2, s3 })}`);
  await ctx.close();
}

// ---------- stir-fry: restored result, no streak this time → splash → fresh run starts by itself ----------
{
  const stirfryRun = JSON.stringify({ phase: 'result', timeLeft: 12, score: 1520, combo: 6, heat: 50, progress: 100, stirBeat: 0, ingredientDue: null, ingredientHits: 4, ingredientMiss: 1, startedAt: Date.now() - 48000, bestScore: 1520, bestStars: 3, endReason: 'done', difficulty: 'easy', seed: 4242, cue: 0, bests: { easy: { bestScore: 1520, bestStars: 3 } } });
  const { ctx, page, errors } = await open('#/play/stirfry', { extra: { 'nesg.stirfry.v1': stirfryRun } });
  await q(page, 'minigame-win-dialog').waitFor({ timeout: 15000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(SHOTS, 'stirfry-1-summary.png') });
  await q(page, 'minigame-win-replay').click();
  await page.locator('[data-testid="minigame-splash"][data-step="splash"]').waitFor({ timeout: 4000 });
  assert.equal(await page.locator('.play').count(), 0, 'stir-fry not started under the splash');
  assert.equal(await q(page, 'streak-celebrate-dialog').count(), 0, 'no streak screen when the win did not count');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, 'stirfry-2-splash.png') });
  await q(page, 'minigame-splash').waitFor({ state: 'detached', timeout: 8000 });
  await page.locator('.play').waitFor({ timeout: 8000 });
  assert.equal(await session(page), '2');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('nesg.stirfry.v1') ?? '{}'));
  assert.equal(saved.phase, 'play', 'the old result is gone; a fresh run is playing');
  assert.equal(saved.difficulty, 'easy', 'difficulty (a preference) kept');
  assert.equal(saved.bests?.easy?.bestScore, 1520, 'bests kept');
  assert.ok((saved.score ?? 0) < 1520, 'score starts over');
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SHOTS, 'stirfry-3-new-game.png') });
  const flow = await page.evaluate(() => window.__flow);
  assert.deepEqual(errors, []);
  console.log(`ok stirfry: ${flow.join(' → ')}`);
  await ctx.close();
}

await browser.close();
console.log(`winFlow e2e: passed (shots in ${SHOTS})`);
