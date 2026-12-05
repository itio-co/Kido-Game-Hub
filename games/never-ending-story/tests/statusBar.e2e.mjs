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

function flowSave(screen, extra = {}) {
  const history = extra.history ?? (screen === 'player-room' ? ['player-room'] : ['player-room']);
  const context = extra.context ?? (screen === 'player-room' ? 'hub' : screen === 'practice' ? 'practice' : 'event');
  const evidence = extra.evidence ?? (screen === 'player-room' || screen === 'practice' ? [] : ['E01', 'E02', 'E03', 'E04', 'E06']);
  return JSON.stringify({
    version: 1,
    player: {
      onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false,
      calendarTheme: null, decor: {}, room: { calendar: 'original' },
    },
    knowledge: { evidence, solvedCaseIds: [], exploreHints: 0 },
    caseState: { facts: {} },
    flow: {
      evidence, solved: false, deduced: false, reward: false, poster: false,
      caseDone: false, cleared: false, mapUnlocked: true, difficulty: 'ปานกลาง',
      played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
      nav: { screen, history, slot: 'now', page: 0, talkSlug: null, context, schema: 2, practice: context === 'practice' },
    },
  });
}

const appScreens = [
  { id: 'home', wait: '.stage', save: flowSave('player-room', { context: 'hub', history: ['player-room'] }), expectBack: false, expectHint: true },
  { id: 'room', wait: '.stage', save: flowSave('living-room', { history: ['player-room', 'event-select', 'living-room'], context: 'event' }), expectBack: true, expectHint: true },
  { id: 'case', wait: '[data-testid="case-board"]', save: flowSave('case-board', { history: ['player-room', 'event-select', 'living-room', 'notebook'], context: 'event' }), expectBack: true, expectHint: true },
  { id: 'menu', wait: '.pgrid, .boardbtn', save: flowSave('practice', { history: ['player-room'], context: 'practice', evidence: [] }), expectBack: true, expectHint: false },
];

for (const viewport of [{ width: 412, height: 915 }, { width: 360, height: 740 }]) {
  for (const screen of appScreens) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: true });
    const page = await ctx.newPage();
    await page.route('**/api/**', (route) => route.abort());
    await page.addInitScript((s) => {
      localStorage.setItem('nesg.player.v1', s);
      sessionStorage.setItem('seeded', '1');
    }, screen.save);
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    const bar = page.getByTestId('game-status-bar');
    await bar.waitFor({ timeout: 20000 });
    await page.waitForSelector(screen.wait, { timeout: 20000 });
    await page.waitForTimeout(300);
    assert.equal(await page.getByTestId('game-status-bar').count(), 1, `${screen.id}: one status bar at ${viewport.width}`);
    assert.equal(await page.getByTestId('hud-settings').count(), 1, `${screen.id}: one settings gear at ${viewport.width}`);
    assert.equal(await page.locator('button.back').count(), 0, `${screen.id}: old bottom back is gone at ${viewport.width}`);
    const gear = page.getByTestId('hud-settings');
    const version = page.getByTestId('version-badge');
    const items = [['bar', bar], ['gear', gear], ['version', version]];
    if (screen.expectBack) items.push(['back', page.getByTestId('game-status-back')]);
    else assert.equal(await page.getByTestId('game-status-back').count(), 0, `${screen.id}: no back on root at ${viewport.width}`);
    if (screen.expectHint) items.push(['hint', page.getByTestId('game-status-hint')]);
    else assert.equal(await page.getByTestId('game-status-hint').count(), 0, `${screen.id}: no hint on this screen at ${viewport.width}`);
    const boxes = {};
    for (const [name, loc] of items) {
      const box = await loc.boundingBox();
      assert.ok(box, `${screen.id}: ${name} visible at ${viewport.width}`);
      boxes[name] = box;
    }
    const names = Object.keys(boxes).filter((n) => n !== 'bar');
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        assert.ok(!overlaps(boxes[names[i]], boxes[names[j]]), `${screen.id}: ${names[i]} overlaps ${names[j]} at ${viewport.width}`);
      }
    }
    const barBox = boxes.bar;
    for (const name of names) {
      const b = boxes[name];
      assert.ok(b.y + 1 >= barBox.y && b.y + b.height <= barBox.y + barBox.height + 4, `${screen.id}: ${name} stays in the bar at ${viewport.width}`);
    }
    await gear.click();
    await page.getByTestId('minigame-settings').waitFor();
    await page.getByTestId('minigame-sound').waitFor();
    await page.locator('.settings-sheet .close').click();
    await page.getByTestId('minigame-settings').waitFor({ state: 'hidden', timeout: 5000 });
    console.log(`statusBar ${screen.id} e2e ok at ${viewport.width}x${viewport.height}`);
    await ctx.close();
  }
}
await browser.close();
