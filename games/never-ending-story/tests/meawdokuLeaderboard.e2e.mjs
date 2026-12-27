// Meawdoku board leaderboard (meawdoku 0.1.3): Lobby 🏆 button, win-dialog Percentile/Rank line + 4-column run stats,
// Board Leaderboard sheet, and Challenge binding (a run opened from #/challenge/meawdoku/<diff>/<board> uses
// challengeId meawdoku:challenge:<diff>-<board>). /api/leaderboard/... is mocked. 412x915 touch.
//   BASE=http://127.0.0.1:4194/ CHROME=/usr/bin/google-chrome-stable node tests/meawdokuLeaderboard.e2e.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { labPuzzle } from '../src/modules/meawdoku/boards.ts';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4194/';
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

/** mode: { total, rank, percentile, top, offline } keyed by challengeId, or a default. */
async function openPage(modes, hash = '#/play/meawdoku') {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', locale: 'th-TH' });
  const page = await ctx.newPage();
  const errors = [];
  const calls = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/api/god/me')) return json({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use'] });
    const m = /\/api\/leaderboard\/([^/]+)(\/score)?$/.exec(url.pathname);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const body = req.postData() ? JSON.parse(req.postData()) : null;
      calls.push({ id, method: req.method(), score: !!m[2], body, auth: req.headers().authorization ?? null });
      const mode = modes[id] ?? modes.default ?? { offline: true };
      if (mode.offline) return route.abort();
      const top = mode.top ?? [];
      const me = mode.me === undefined ? { score: 2550, rank: mode.rank, percentile: mode.percentile, displayName: 'ฉันเอง', inTop: mode.rank <= 100 } : mode.me;
      if (m[2]) return json({ ok: true, challengeId: id, totalPlayers: mode.total, rank: mode.rank, percentile: mode.percentile, isNewBest: true, prevBest: null, bestScore: body?.score ?? 0, top, me });
      return json({ ok: true, challengeId: id, totalPlayers: mode.total, top, me });
    }
    return route.abort();
  });
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerToken.v1', 'e2e-token');
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.97, y: 0.06 }));
    sessionStorage.setItem('seeded', '1');
  }, seed);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  await page.evaluate((h) => { window.location.hash = h; }, hash);
  return { ctx, page, errors, calls };
}

async function win(page, difficulty, board) {
  const p = labPuzzle(difficulty, board);
  for (let row = 0; row < p.size; row++) {
    await page.locator('[data-testid="mwd-cell"][data-cell="' + (row * p.size + p.solution[row]) + '"]').click({ clickCount: 2, delay: 30 });
  }
  await reachWinSummary(page, 15000);
}

const topRows = (n, meRank) => Array.from({ length: n }, (_, i) => ({
  rank: i + 1, displayName: ['มะลิ', 'ป้อง', 'ฝน', 'บีม', 'แนน'][i % 5] + (i >= 5 ? ' ' + (i + 1) : ''),
  score: 3600 - i * 37, tieBreaker: 40 + i, meta: { stars: 3 - (i % 3), bestCombo: 6 - (i % 4), timeSec: 40 + i, mistakes: i % 2, hints: 0 }, isMe: i + 1 === meRank,
}));

// 1) Lobby 🏆 + 1-player win: "first to clear"
{
  const { ctx, page, errors, calls } = await openPage({ 'meawdoku:easy:1': { total: 1, rank: 1, percentile: 100, top: topRows(1, 1) } });
  await page.locator('[data-testid="mwd-intro"]').waitFor({ timeout: 20000 });
  const trophy = page.locator('[data-testid="mwd-lb-open"]');
  assert.equal(await trophy.count(), 1, 'Lobby has the 🏆 button');
  // The Lobby leaderboard card shows a 1-2-3 podium icon (full-screen Lobby redesign) instead of the 🏆 emoji.
  assert.equal(await trophy.locator('svg.mwd-podium').count(), 1, 'Lobby leaderboard card shows the podium icon');
  assert.match(await trophy.innerText(), /อันดับคะแนน/, 'Lobby leaderboard card is labelled อันดับคะแนน');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/lobby-trophy-412x915.png' });
  await trophy.click();
  const lb = page.locator('[data-testid="mwd-lb"]');
  await lb.waitFor();
  await page.locator('[data-testid="mwd-lb"][data-state="ready"]').waitFor();
  assert.equal(await lb.getAttribute('data-challenge-id'), 'meawdoku:easy:1', 'Lobby trophy opens the built-in board challenge');
  assert.equal(await page.locator('[data-testid="mwd-lb-challenge"]').count(), 0, 'normal board header has no challenge chip');
  await page.locator('[data-testid="mwd-lb-close"]').click();
  await lb.waitFor({ state: 'detached' });

  await page.locator('[data-testid="mwd-start"]').click();
  await page.locator('[data-testid="mwd-board"]').waitFor();
  await win(page, 'easy', 1);
  const pct = page.locator('[data-testid="mwd-percentile"]');
  await page.locator('[data-testid="mwd-percentile"][data-state="ready"]').waitFor();
  assert.equal(await pct.getAttribute('data-kind'), 'first');
  assert.match(await pct.innerText(), /คุณเป็นคนแรกที่ผ่านกระดานนี้!/);
  assert.equal(await pct.getAttribute('data-challenge-id'), 'meawdoku:easy:1');
  const submit = calls.find((c) => c.score);
  assert.ok(submit, 'win submits the score');
  assert.equal(submit.auth, 'Bearer e2e-token', 'submit is authenticated');
  assert.equal(typeof submit.body.score, 'number');
  assert.equal(submit.body.meta.stars, 3);
  assert.equal(typeof submit.body.meta.bestCombo, 'number');
  assert.equal(await page.locator('[data-testid="mwd-run-stats"] > div').count(), 4, '4-column run stats');
  assert.equal(await page.locator('[data-testid="mwd-star-checks"]').count(), 1, '3-star checklist stays');
  assert.equal(await page.locator('[data-testid="mwd-breakdown"]').count(), 1, 'score breakdown stays');
  await pct.click();
  await page.locator('[data-testid="mwd-lb"][data-state="ready"]').waitFor();
  assert.equal(await page.locator('[data-testid="mwd-lb-row"]').count(), 1);
  assert.equal(errors.length, 0, errors.join('\n'));
  await ctx.close();
}

// 2) 3 players: rank copy
{
  const { ctx, page, errors } = await openPage({ 'meawdoku:easy:1': { total: 3, rank: 2, percentile: 50, top: topRows(3, 2) } });
  await page.locator('[data-testid="mwd-intro"]').waitFor({ timeout: 20000 });
  await page.locator('[data-testid="mwd-start"]').click();
  await page.locator('[data-testid="mwd-board"]').waitFor();
  await win(page, 'easy', 1);
  await page.locator('[data-testid="mwd-percentile"][data-state="ready"]').waitFor();
  const pct = page.locator('[data-testid="mwd-percentile"]');
  assert.equal(await pct.getAttribute('data-kind'), 'rank');
  assert.match(await pct.innerText(), /อันดับ 2 จาก 3 คน/);
  assert.equal(errors.length, 0, errors.join('\n'));
  await ctx.close();
}

// 3) 100 players: percentile copy, leaderboard sheet with highlighted me
{
  const { ctx, page, errors } = await openPage({ 'meawdoku:easy:1': { total: 100, rank: 4, percentile: 96.5, top: topRows(100, 4) } });
  await page.locator('[data-testid="mwd-intro"]').waitFor({ timeout: 20000 });
  await page.locator('[data-testid="mwd-start"]').click();
  await page.locator('[data-testid="mwd-board"]').waitFor();
  await win(page, 'easy', 1);
  await page.locator('[data-testid="mwd-percentile"][data-state="ready"]').waitFor();
  const pct = page.locator('[data-testid="mwd-percentile"]');
  assert.equal(await pct.getAttribute('data-kind'), 'percentile');
  assert.match(await pct.innerText(), /คะแนนสูงกว่า 96\.5% ของผู้เล่น!/);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/win-percentile-412x915.png' });
  await pct.click();
  await page.locator('[data-testid="mwd-lb"][data-state="ready"]').waitFor();
  assert.equal(await page.locator('[data-testid="mwd-lb-row"]').count(), 100, 'Top-100 list');
  assert.equal(await page.locator('[data-testid="mwd-lb-row"][data-me="yes"]').count(), 1, 'current player highlighted');
  assert.equal((await page.locator('[data-testid="mwd-lb-row"]').first().locator('.mwd-lb-rank').innerText()).trim(), '🥇');
  assert.match(await page.locator('[data-testid="mwd-lb-row"]').first().locator('.mwd-lb-score').innerText(), /3,600/);
  assert.match(await page.locator('[data-testid="mwd-lb-total"]').innerText(), /100/);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/leaderboard-modal-412x915.png' });
  assert.equal(errors.length, 0, errors.join('\n'));
  await ctx.close();
}

// 4) Outside Top-100: pinned "your rank" footer
{
  const { ctx, page } = await openPage({ 'meawdoku:easy:1': { total: 5000, rank: 812, percentile: 83.8, top: topRows(100, -1), me: { score: 1900, rank: 812, percentile: 83.8, displayName: 'ฉันเอง', inTop: false } } });
  await page.locator('[data-testid="mwd-intro"]').waitFor({ timeout: 20000 });
  await page.locator('[data-testid="mwd-lb-open"]').click();
  await page.locator('[data-testid="mwd-lb"][data-state="ready"]').waitFor();
  const mine = page.locator('[data-testid="mwd-lb-mine"]');
  assert.equal(await mine.count(), 1, 'pinned your-rank footer outside Top-100');
  assert.match(await mine.innerText(), /อันดับของคุณ/);
  assert.match(await mine.innerText(), /812/);
  await ctx.close();
}

// 5) Challenge link binds to the challenge's own leaderboard
{
  const { ctx, page, errors, calls } = await openPage({ 'meawdoku:challenge:easy-1': { total: 7, rank: 3, percentile: 66.7, top: topRows(7, 3) } }, '#/challenge/meawdoku/easy/1?score=2000');
  await page.locator('[data-testid="mwd-challenge-start"]').click();
  await page.locator('[data-testid="mwd-board"]').waitFor({ timeout: 20000 });
  await win(page, 'easy', 1);
  await page.locator('[data-testid="mwd-percentile"][data-state="ready"]').waitFor();
  const pct = page.locator('[data-testid="mwd-percentile"]');
  assert.equal(await pct.getAttribute('data-challenge-id'), 'meawdoku:challenge:easy-1', 'challenge run submits to the challenge leaderboard');
  assert.ok(calls.some((c) => c.score && c.id === 'meawdoku:challenge:easy-1'), 'POST went to meawdoku:challenge:easy-1');
  assert.ok(!calls.some((c) => c.id === 'meawdoku:easy:1'), 'normal board leaderboard untouched by a challenge run');
  assert.match(await pct.innerText(), /คะแนนสูงกว่า 66\.7% ของผู้เล่น!/);
  await pct.click();
  const lb = page.locator('[data-testid="mwd-lb"][data-state="ready"]');
  await lb.waitFor();
  assert.equal(await lb.getAttribute('data-challenge'), 'yes');
  assert.equal(await page.locator('[data-testid="mwd-lb-challenge"]').innerText(), 'แข่งขัน', 'challenge leaderboard header shows the challenge chip');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/challenge-leaderboard-412x915.png' });
  assert.equal(errors.length, 0, errors.join('\n'));
  await ctx.close();
}

// 6) Offline fallback
{
  const { ctx, page } = await openPage({ default: { offline: true } });
  await page.locator('[data-testid="mwd-intro"]').waitFor({ timeout: 20000 });
  await page.locator('[data-testid="mwd-lb-open"]').click();
  await page.locator('[data-testid="mwd-lb"][data-state="offline"]').waitFor();
  assert.match(await page.locator('[data-testid="mwd-lb-offline"]').innerText(), /เชื่อมต่ออันดับไม่ได้/);
  await page.locator('[data-testid="mwd-lb-close"]').click();
  await page.locator('[data-testid="mwd-start"]').click();
  await page.locator('[data-testid="mwd-board"]').waitFor();
  await win(page, 'easy', 1);
  await page.locator('[data-testid="mwd-percentile"][data-state="offline"]').waitFor();
  assert.match(await page.locator('[data-testid="mwd-percentile"]').innerText(), /อันดับออฟไลน์/);
  await ctx.close();
}

await browser.close();
console.log('meawdoku leaderboard e2e ok');
