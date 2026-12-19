// Shared status bar: back, hint (left cluster), centered title, wifi, version, settings (gear rightmost).
// Timer/trophy live in the play header below, with a gap. The hint must not cover another button.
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
  const play = page.getByTestId('game-play-header');
  await play.waitFor({ timeout: 10000 });
  await page.getByTestId('game-status-timer').waitFor();
  const offline = page.getByTestId('offline-badge');
  await offline.waitFor({ timeout: 10000 });
  const gear = page.getByTestId('hud-settings');
  const back = page.getByTestId('game-status-back');
  const version = page.getByTestId('version-badge');
  const title = page.getByTestId('game-status-title');
  const timer = page.getByTestId('game-status-timer');
  const boxes = {};
  for (const [name, loc] of [['bar', bar], ['play', play], ['title', title], ['timer', timer], ['offline', offline], ['gear', gear], ['back', back], ['version', version]]) {
    const box = await loc.boundingBox();
    assert.ok(box, `${name} visible at ${viewport.width}`);
    boxes[name] = box;
  }
  const barNames = ['title', 'offline', 'gear', 'back', 'version'];
  for (let i = 0; i < barNames.length; i++) {
    for (let j = i + 1; j < barNames.length; j++) {
      assert.ok(!overlaps(boxes[barNames[i]], boxes[barNames[j]]), `${barNames[i]} overlaps ${barNames[j]} at ${viewport.width}`);
    }
  }
  const barBox = boxes.bar;
  const playBox = boxes.play;
  for (const name of barNames) {
    const b = boxes[name];
    assert.ok(b.y + 1 >= barBox.y && b.y + b.height <= barBox.y + barBox.height + 4, `${name} stays in the bar at ${viewport.width}`);
  }
  const titleStyle = await title.evaluate((el) => {
    const s = getComputedStyle(el);
    return { overflow: s.overflow, textOverflow: s.textOverflow, whiteSpace: s.whiteSpace };
  });
  assert.equal(titleStyle.textOverflow, 'ellipsis', `title ellipsizes at ${viewport.width}`);
  assert.ok(titleStyle.overflow === 'hidden' || titleStyle.overflowX === 'hidden', `title overflow is hidden at ${viewport.width}`);
  assert.ok(boxes.timer.y + 1 >= playBox.y && boxes.timer.y + boxes.timer.height <= playBox.y + playBox.height + 4, `timer stays in the play header at ${viewport.width}`);
  assert.ok(!overlaps(barBox, playBox), `play header overlaps the status bar at ${viewport.width}`);
  assert.ok(playBox.y >= barBox.y + barBox.height + 8, `play header needs a gap under the status bar at ${viewport.width} (gap=${(playBox.y - barBox.y - barBox.height).toFixed(1)})`);
  assert.ok(boxes.gear.x + 1 >= boxes.version.x + boxes.version.width - 2, `gear is rightmost (right of the version chip) at ${viewport.width}`);
  const bg = await bar.evaluate((el) => getComputedStyle(el).backgroundColor);
  assert.ok(bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)', `bar background is transparent (got ${bg}) at ${viewport.width}`);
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
  { id: 'home', wait: '.stage', save: flowSave('player-room', { context: 'hub', history: ['player-room'] }), expectBack: false, expectHint: true, expectPlay: false },
  { id: 'room', wait: '.stage', save: flowSave('living-room', { history: ['player-room', 'event-select', 'living-room'], context: 'event' }), expectBack: false, expectEventBack: true, expectHint: true, expectPlay: false },
  { id: 'case', wait: '[data-testid="case-board"]', save: flowSave('case-board', { history: ['player-room', 'event-select', 'living-room', 'notebook'], context: 'event' }), expectBack: false, expectEventBack: true, expectHint: false, expectPlay: false },
  { id: 'menu', wait: '.pgrid, .boardbtn', save: flowSave('practice', { history: ['player-room'], context: 'practice', evidence: [] }), expectBack: true, expectHint: false, expectPlay: false },
  { id: 'puzzle', wait: '[data-testid="crossword-submit"]', save: flowSave('crossword', { history: ['player-room', 'crossword'], context: 'event' }), expectBack: true, expectHint: true, expectPlay: true },
];

for (const viewport of [{ width: 390, height: 844 }, { width: 412, height: 915 }, { width: 360, height: 740 }]) {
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
    const title = page.getByTestId('game-status-title');
    await title.waitFor({ timeout: 10000 });
    const play = page.getByTestId('game-play-header');
    const expectPlay = screen.expectPlay;
    if (expectPlay) await play.waitFor({ timeout: 10000 });
    else assert.equal(await play.count(), 0, `${screen.id}: no empty play header at ${viewport.width}`);
    const gear = page.getByTestId('hud-settings');
    const version = page.getByTestId('version-badge');
    const items = [['bar', bar], ['title', title], ['gear', gear], ['version', version]];
    if (expectPlay) items.push(['play', play]);
    if (screen.expectBack) items.push(['back', page.getByTestId('game-status-back')]);
    else assert.equal(await page.getByTestId('game-status-back').count(), 0, `${screen.id}: no back on root at ${viewport.width}`);
    if (screen.expectEventBack) {
      const ev = page.getByTestId('event-back');
      assert.equal(await ev.count(), 1, `${screen.id}: event back at ${viewport.width}`);
      const evBox = await ev.boundingBox();
      assert.ok(evBox, `${screen.id}: event back visible at ${viewport.width}`);
      assert.ok(evBox.x + evBox.width > viewport.width * 0.6, `${screen.id}: event back is on the right at ${viewport.width}`);
      assert.ok(evBox.y > viewport.height * 0.6, `${screen.id}: event back is at the bottom at ${viewport.width}`);
    } else {
      assert.equal(await page.getByTestId('event-back').count(), 0, `${screen.id}: no event back at ${viewport.width}`);
    }
    if (screen.expectHint) items.push(['hint', page.getByTestId('game-status-hint')]);
    else assert.equal(await page.getByTestId('game-status-hint').count(), 0, `${screen.id}: no hint on this screen at ${viewport.width}`);
    const boxes = {};
    for (const [name, loc] of items) {
      const box = await loc.boundingBox();
      assert.ok(box, `${screen.id}: ${name} visible at ${viewport.width}`);
      boxes[name] = box;
    }
    const barNames = Object.keys(boxes).filter((n) => n !== 'bar' && n !== 'play');
    for (let i = 0; i < barNames.length; i++) {
      for (let j = i + 1; j < barNames.length; j++) {
        assert.ok(!overlaps(boxes[barNames[i]], boxes[barNames[j]]), `${screen.id}: ${barNames[i]} overlaps ${barNames[j]} at ${viewport.width}`);
      }
    }
    const barBox = boxes.bar;
    for (const name of barNames) {
      const b = boxes[name];
      assert.ok(b.y + 1 >= barBox.y && b.y + b.height <= barBox.y + barBox.height + 4, `${screen.id}: ${name} stays in the bar at ${viewport.width}`);
    }
    const titleStyle = await title.evaluate((el) => {
      const s = getComputedStyle(el);
      return { overflow: s.overflow, overflowX: s.overflowX, textOverflow: s.textOverflow };
    });
    assert.equal(titleStyle.textOverflow, 'ellipsis', `${screen.id}: title ellipsizes at ${viewport.width}`);
    assert.ok(titleStyle.overflow === 'hidden' || titleStyle.overflowX === 'hidden', `${screen.id}: title overflow is hidden at ${viewport.width}`);
    if (boxes.play) {
      const playBox = boxes.play;
      assert.ok(!overlaps(barBox, playBox), `${screen.id}: play header overlaps the status bar at ${viewport.width}`);
      assert.ok(playBox.y >= barBox.y + barBox.height + 8, `${screen.id}: play header needs a gap under the status bar at ${viewport.width} (gap=${(playBox.y - barBox.y - barBox.height).toFixed(1)})`);
      if (boxes.hint) assert.ok(!overlaps(boxes.hint, playBox), `${screen.id}: hint overlaps the play header at ${viewport.width}`);
    }
    if (boxes.hint && screen.id === 'room' && viewport.width === 390) {
      assert.ok(boxes.hint.x < 24, `${screen.id}: hint stays in the top-left slot (x=${boxes.hint.x.toFixed(1)}) at 390`);
      assert.ok(boxes.hint.y < 20, `${screen.id}: hint stays on the status-bar row (y=${boxes.hint.y.toFixed(1)}) at 390`);
    }
    if (boxes.hint) {
      const clashes = await page.evaluate(() => {
        const hint = document.querySelector('[data-testid="game-status-hint"]');
        const phone = document.querySelector('.phone');
        if (!(hint instanceof HTMLElement) || !(phone instanceof HTMLElement)) return ['missing hint'];
        const hb = hint.getBoundingClientRect();
        const view = phone.getBoundingClientRect();
        const hit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        const out = [];
        for (const node of phone.querySelectorAll('button, [role="button"]')) {
          if (node === hint) continue;
          const style = getComputedStyle(node);
          if (style.pointerEvents === 'none' || style.visibility === 'hidden') continue;
          const r = node.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) continue;
          if (r.width * r.height > view.width * view.height * 0.25) continue;
          if (hit(hb, r)) {
            const name = node.getAttribute('data-testid') || node.getAttribute('aria-label') || node.getAttribute('class') || node.tagName;
            out.push(`${name} @${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`);
          }
        }
        return out;
      });
      assert.deepEqual(clashes, [], `${screen.id}: hint overlaps another button at ${viewport.width}: ${clashes.join('; ')}`);
    }
    assert.ok(boxes.gear.x + 1 >= boxes.version.x + boxes.version.width - 2, `${screen.id}: gear is rightmost (right of the version chip) at ${viewport.width}`);
    const bg = await bar.evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.ok(bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)', `${screen.id}: bar background is transparent (got ${bg}) at ${viewport.width}`);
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
