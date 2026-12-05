// Visible hit-zone / approach cues and metronome toggle on stir-fry.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4190/ CHROME=/usr/bin/google-chrome-stable node tests/stirfryBeat.e2e.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4190/';

const playerSave = JSON.stringify({
  version: 1,
  player: {
    onboardingComplete: true,
    prologueSeen: true,
    textSize: 'md',
    soundEnabled: true,
    calendarTheme: null,
    decor: {},
    room: { calendar: 'original' },
  },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false,
    caseDone: false, cleared: false, mapUnlocked: false, difficulty: 'ง่าย',
    played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
    nav: { screen: 'player-room', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'hub', schema: 2, practice: false },
  },
});

const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--use-gl=swiftshader'],
});
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true });
const page = await ctx.newPage();
await page.route('**/api/**', (route) => route.abort());
await page.addInitScript((s) => {
  localStorage.setItem('nesg.player.v1', s);
}, playerSave);
await page.goto(BASE + '#/play/stirfry', { waitUntil: 'domcontentloaded' });
await page.getByTestId('game-status-bar').waitFor({ timeout: 20000 });
await page.locator('button.primary').click();
await page.waitForSelector('[data-testid="rhythm-hit-zone"]', { timeout: 10000 });
const approaches = await page.getByTestId('rhythm-approach').count();
assert.ok(approaches >= 1 && approaches <= 4, `expected 1-4 approach rings, got ${approaches}`);
assert.equal(await page.getByTestId('rhythm-hit-zone').count(), 1);
await page.getByTestId('hud-settings').click();
const metro = page.getByTestId('rhythm-metronome');
await metro.waitFor({ timeout: 5000 });
assert.equal(await metro.getAttribute('aria-checked'), 'true', 'metronome defaults on');
await metro.click();
assert.equal(await metro.getAttribute('aria-checked'), 'false', 'toggle turns metronome off');
await metro.click();
assert.equal(await metro.getAttribute('aria-checked'), 'true', 'toggle turns metronome back on');
console.log('stirfryBeat.e2e.mjs ok');
await browser.close();
