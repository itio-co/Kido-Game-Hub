// Shared minigame status bar: one row, no overlaps, offline + settings on the bar.
//   BASE=http://127.0.0.1:4192/ CHROME=/usr/bin/google-chrome-stable node tests/statusBar.e2e.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4192/';

const playerSave = JSON.stringify({
  version: 1,
  player: {
    onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: true,
    calendarTheme: null, decor: {}, room: { calendar: 'original' },
  },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false,
    caseDone: false, cleared: false, mapUnlocked: true, difficulty: 'ง่าย',
    played: [], seen: [], levels: { cross: [], jig: ['1'], slide: [] }, bag: [],
    nav: { screen: 'player-room', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'hub', schema: 2, practice: false },
  },
});

function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--use-gl=swiftshader'],
});

for (const viewport of [{ width: 412, height: 915 }, { width: 360, height: 740 }]) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage();
  await page.route('**/api/**', (route) => route.abort());
  await page.addInitScript((s) => { localStorage.setItem('nesg.player.v1', s); }, playerSave);
  await page.goto(BASE + '#/play/stirfry', { waitUntil: 'domcontentloaded' });
  const bar = page.getByTestId('game-status-bar');
  await bar.waitFor({ timeout: 20000 });
  const start = page.locator('button.primary');
  if (await start.count()) await start.click();
  await page.locator('.wok').waitFor({ timeout: 10000 });
  await page.getByTestId('game-status-timer').waitFor();
  const offline = page.getByTestId('offline-badge');
  await offline.waitFor({ timeout: 10000 });
  const gear = page.getByTestId('hud-settings');
  const back = page.getByTestId('game-status-back');
  const boxes = {};
  for (const [name, loc] of [['bar', bar], ['timer', page.getByTestId('game-status-timer')], ['offline', offline], ['gear', gear], ['back', back]]) {
    const box = await loc.boundingBox();
    assert.ok(box, `${name} visible at ${viewport.width}`);
    boxes[name] = box;
  }
  assert.ok(!overlaps(boxes.offline, boxes.timer), `offline overlaps timer at ${viewport.width}`);
  assert.ok(!overlaps(boxes.offline, boxes.gear), `offline overlaps gear at ${viewport.width}`);
  assert.ok(!overlaps(boxes.timer, boxes.gear), `timer overlaps gear at ${viewport.width}`);
  assert.ok(!overlaps(boxes.back, boxes.timer), `back overlaps timer at ${viewport.width}`);
  const barBox = boxes.bar;
  for (const name of ['timer', 'offline', 'gear', 'back']) {
    const b = boxes[name];
    assert.ok(b.y + 1 >= barBox.y && b.y + b.height <= barBox.y + barBox.height + 4, `${name} stays in the bar at ${viewport.width}`);
  }
  assert.equal(await page.getByTestId('rhythm-metronome').count(), 0, 'metronome is not on the header');
  await gear.click();
  await page.getByTestId('minigame-settings').waitFor();
  await page.getByTestId('rhythm-metronome').waitFor();
  await page.getByTestId('minigame-sound').waitFor();
  console.log(`statusBar e2e ok at ${viewport.width}x${viewport.height}`);
  await ctx.close();
}
await browser.close();
