// Meawdoku share -> Challenge link (nes-meawdoku-share-challenge-link).
// GOD wins Easy board 21 and taps Share: the sheet link must be a Challenge link to meawdoku / easy / 21, not a bare ?invite=.
// A player (no lab:view), onboarded or first-time, opening that link lands on Meawdoku Easy board 21.
//   BASE=http://127.0.0.1:4198/ CHROME=/usr/bin/google-chrome-stable node tests/meawdokuShareChallenge.e2e.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { labPuzzle } from '../src/modules/meawdoku/boards.ts';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const save = (onboarded) => JSON.stringify({
  version: 1,
  player: { onboardingComplete: onboarded, prologueSeen: onboarded, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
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
const errors = [];

async function open(role, onboarded = true) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', locale: 'th-TH' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(role + ': ' + String(e)));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/god/me')) {
      return role === 'god'
        ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use', 'feature:share-every-game'] }) })
        : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'player', via: 'none', actions: [] }) });
    }
    if (url.pathname.endsWith('/api/invite/me')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, waitingList: false, code: 'U382V5C9', display: 'U382-V5C9', stats: { used: 0, pending: 0, approved: 0, rejected: 0, joined: 0 } }) });
    return route.abort();
  });
  await page.addInitScript((s) => {
    localStorage.setItem('nesg.player.v1', s.save);
    if (s.god) localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.97, y: 0.06 }));
    if (s.god && !localStorage.getItem('nes.meawdoku.lab.v1')) localStorage.setItem('nes.meawdoku.lab.v1', JSON.stringify({ difficulty: 'easy', profile: '', boards: { easy: 21, normal: 1, hard: 1 } }));
  }, { save: save(onboarded), god: role === 'god' });
  return { ctx, page };
}

// 1. GOD shares Easy board 21.
const god = await open('god');
await god.page.goto(BASE, { waitUntil: 'domcontentloaded' });
await god.page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
await god.page.evaluate(() => { window.location.hash = '#/play/meawdoku'; });
await god.page.locator('[data-testid="mwd-intro"]').waitFor({ timeout: 20000 });
await god.page.locator('[data-testid="mwd-start"]').click();
const stage = god.page.locator('[data-testid="mwd-stage"]');
await god.page.locator('[data-testid="mwd-board"]').waitFor();
assert.equal(await stage.getAttribute('data-board'), '21', 'GOD plays easy board 21');
const easy = labPuzzle('easy', 21);
const cell = (c) => god.page.locator('[data-testid="mwd-cell"][data-cell="' + c + '"]');
for (let row = 0; row < easy.size; row++) await cell(row * easy.size + easy.solution[row]).click({ clickCount: 2, delay: 30 });
await reachWinSummary(god.page, 8000);
await god.page.locator('[data-testid="win-share"]').click();
const urlInput = god.page.locator('[data-testid="share-url"]');
await urlInput.waitFor({ timeout: 8000 });
const shared = await urlInput.inputValue();
console.log('shared url:', shared);
const u = new URL(shared);
assert.match(u.hash, /^#\/challenge\/meawdoku\/easy\/21(\?|$)/, 'share link is a Meawdoku Challenge link for easy board 21');
assert.ok(!(u.searchParams.has('invite') && (u.hash === '' || u.hash === '#/')), 'share link is not a bare invite link');
console.log('invite param:', u.searchParams.get('invite'));
await god.ctx.close();

// 2. Recipients open the shared link.
for (const [who, onboarded] of [['onboarded player', true], ['first-time player', false]]) {
  const r = await open('player', onboarded);
  // The preview server serves the app at /, production serves it under /never/: keep the query + challenge hash.
  const su = new URL(shared);
  await r.page.goto(BASE + su.search + su.hash, { waitUntil: 'domcontentloaded' });
  const st = r.page.locator('[data-testid="mwd-stage"]');
  await st.waitFor({ timeout: 20000 });
  // Challenge Intro first; Start opens the linked board.
  await r.page.locator('[data-testid="mwd-challenge-intro"]').waitFor({ timeout: 20000 });
  assert.equal(await st.getAttribute('data-phase'), 'challenge', who + ': Challenge Intro first');
  await r.page.locator('[data-testid="mwd-challenge-start"]').click();
  await r.page.locator('[data-testid="mwd-board"]').waitFor({ timeout: 20000 });
  assert.equal(await st.getAttribute('data-phase'), 'play', who + ': board is started');
  assert.equal(await st.getAttribute('data-difficulty'), 'easy', who + ': easy');
  assert.equal(await st.getAttribute('data-board'), '21', who + ': board 21');
  assert.equal(await r.page.locator('[data-testid="mwd-cell"]').count(), 36, who + ': 6x6 board');
  assert.equal(await r.page.locator('[data-testid="invite-gate"]').count(), 0, who + ': no invite gate on a static host');
  const tutor = await r.page.locator('[data-testid="onboarding"]').count();
  console.log(who, 'landed on', await st.getAttribute('data-difficulty'), await st.getAttribute('data-board'), 'onboarding overlays:', tutor, 'hash:', await r.page.evaluate(() => location.hash + location.search));
  await r.page.screenshot({ path: '/workspace/neg238/recipient-' + (onboarded ? 'onboarded' : 'first-time') + '.png' });
  // Plain lab route stays GOD only.
  await r.page.evaluate(() => { window.location.hash = '#/play/meawdoku'; });
  await r.page.waitForTimeout(800);
  assert.equal(await r.page.locator('[data-testid="mwd-stage"]').count(), 0, who + ': #/play/meawdoku stays GOD only');
  await r.ctx.close();
}

// 3. Hard board link for a normal board number, and saved lab run untouched.
{
  const r = await open('player', true);
  await r.page.goto(BASE + '#/challenge/meawdoku/hard/5?score=2000&time=300&stars=2', { waitUntil: 'domcontentloaded' });
  const st = r.page.locator('[data-testid="mwd-stage"]');
  await r.page.locator('[data-testid="mwd-challenge-intro"]').waitFor({ timeout: 20000 });
  await r.page.locator('[data-testid="mwd-challenge-start"]').click();
  await r.page.locator('[data-testid="mwd-board"]').waitFor({ timeout: 20000 });
  assert.equal(await st.getAttribute('data-difficulty'), 'hard');
  assert.equal(await st.getAttribute('data-board'), '5');
  assert.equal(await r.page.evaluate(() => localStorage.getItem('nes.meawdoku.lab.v1')), null, 'challenge does not write lab prefs');
  await r.ctx.close();
}

assert.deepEqual(errors, [], 'no page errors');
await browser.close();
console.log('meawdokuShareChallenge.e2e.mjs ok');
