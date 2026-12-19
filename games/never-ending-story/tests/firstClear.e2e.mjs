// First-clear rule in a real browser at 412 wide:
//  1. The practice menu lists hub lab games (stirfry, piano, typing, typist) locked until a first clear;
//     stirfry-grandma stays hidden from players (GOD only since event-core 1.7.0). Challenge/play routes still open without a first clear.
//  2. typing (submitFinishedRun): a 0-star run grants nothing; the first clear shows the win dialog, then
//     the full-screen achievement page after the player taps a win-dialog button; a repeat does not.
//  3. story jigsaw (reportWin): same page after «ต่อไป»; the menu then shows the unlocked card with a 🏅.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4391/ CHROME=/usr/bin/google-chrome SHOTS=/workspace/nes-first-clear-unlock/v2 node tests/firstClear.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const VIEW = { width: 412, height: 868 };

function save(flow = {}, nav = {}) {
  return {
    version: 1,
    player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original' } },
    knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
    caseState: { facts: {} },
    flow: {
      evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
      difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], achievements: [],
      nav: { screen: 'player-room', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'hub', schema: 2, practice: false, ...nav },
      ...flow,
    },
  };
}

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function open({ hash = '', seed, route }) {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', (r) => r.abort());
  if (route) await page.route('**/data/case-flow.json', route);
  await page.addInitScript(([s]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId: 'e2e-first-clear', nickname: 'Tester' }));
    sessionStorage.setItem('seeded', '1');
  }, [JSON.stringify(seed)]);
  const url = new URL(BASE);
  url.hash = hash;
  await page.goto(url.toString(), { waitUntil: 'domcontentloaded' });
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, name), type: 'png' }); };
const readSave = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('nesg.player.v1') || '{}'));
const card = (page, name) => page.locator('.gcard', { hasText: name });

async function startTyping(page) {
  await page.locator('[data-testid="typing-start"], [data-testid="typing-input"]').first().waitFor({ timeout: 20000 });
  if (await page.locator('[data-testid="typing-start"]').count()) await page.locator('[data-testid="typing-start"]').click();
  await page.locator('[data-testid="typing-input"]').waitFor({ timeout: 10000 });
  await page.locator('[data-testid="typing-input"]').focus();
}
async function typeCorrectly(page) {
  const prompt = await page.locator('[data-testid="typing-text"] .ch').evaluateAll((els) => els.map((e) => e.textContent).join(''));
  await page.keyboard.type(prompt, { delay: 25 });
}
async function expectAchievementPage(page, gameName) {
  const pane = page.locator('[data-testid="first-clear-page"]');
  await pane.waitFor({ state: 'visible', timeout: 8000 });
  const winVisible = await page.locator('[data-testid="minigame-win-dialog"]:not(.hidden)').count();
  assert.equal(winVisible, 0, 'win dialog hides behind the achievement page');
  assert.match(await page.locator('[data-testid="first-clear-title"]').innerText(), /ความสำเร็จใหม่/);
  assert.match(await page.locator('[data-testid="first-clear-game"]').innerText(), gameName);
  assert.match(await page.locator('[data-testid="first-clear-body"]').innerText(), /ปลดล็อกแล้ว เล่นซ้ำได้ในเมนูมินิเกม/);
  assert.equal(await page.locator('.toast').count(), 0, 'no achievement toast');
}

// ---- 0. locked menu + challenge/play route still works ------------------------------------------
{
  const seed = save({}, { screen: 'practice', context: 'practice' });
  const { ctx, page, errors } = await open({ seed });
  await page.waitForSelector('.pgrid', { timeout: 20000 });
  await page.waitForTimeout(400);
  for (const name of ['ผัดกับย่า', 'เปียโน', 'พิมพ์ดีด', 'คำคมโปรแกรมมิ่ง', 'ครอสเวิร์ด', 'จิ๊กซอว์แผนผัง']) {
    assert.ok((await card(page, name).getAttribute('class')).includes('off'), `${name} starts locked`);
  }
  assert.equal(await card(page, 'แล็บ').count(), 0, 'stirfry-grandma stays hidden from players');
  assert.ok((await card(page, 'ผัดกับย่า').innerText()).includes('ท้าดวล'), 'hub lock caption names a challenge');
  await shot(page, '00-menu-locked-412.png');
  assert.deepEqual(errors, [], 'no page errors on locked menu');
  await ctx.close();
  console.log('ok menu: hub games locked, grandma hidden, case puzzles locked');
}

{
  const { ctx, page, errors } = await open({ hash: '#/play/stirfry', seed: save() });
  await page.waitForSelector('.play, [data-testid="game-play-header"]', { timeout: 20000 });
  assert.ok((await page.content()).length > 0, 'play route opened');
  // the stir-fry game itself, not bounced to the locked menu
  assert.equal(await page.locator('.pgrid').count(), 0, 'challenge/play route is not gated by the menu lock');
  await ctx.close();
  console.log('ok challenge path: #/play/stirfry still opens without a first clear');
  void errors;
}

// ---- 1. typing: shared submitFinishedRun path --------------------------------------------------
{
  const { ctx, page, errors } = await open({ hash: '#/play/typing', seed: save() });
  await page.waitForSelector('[data-testid="typing"]', { timeout: 15000 });
  await page.locator('[data-testid="typing-set-sentences"]').click();
  await page.locator('[data-testid="typing-start"]').click();
  await page.locator('[data-testid="typing-input"]').waitFor();
  const len = Number(await page.locator('[data-testid="typing-text"]').getAttribute('data-len'));
  await page.keyboard.type('~'.repeat(len));
  await page.waitForSelector('[data-testid="minigame-win-dialog"]');
  assert.equal(await page.locator('[data-testid="minigame-win-stars"]').getAttribute('data-stars'), '0', 'bad run: no star');
  await page.waitForTimeout(400);
  assert.deepEqual((await readSave(page)).flow.achievements, [], '0 stars grants nothing');
  assert.equal(await page.locator('[data-testid="first-clear-page"]').count(), 0, 'no page on a loss');
  await page.locator('[data-testid="minigame-win-replay"]').click();
  assert.equal(await page.locator('[data-testid="first-clear-page"]').count(), 0, 'replay of a loss does not open the page');
  await page.locator('[data-testid="minigame-win-dialog"]').waitFor({ state: 'detached', timeout: 8000 });
  await startTyping(page);
  await typeCorrectly(page);
  await page.waitForSelector('[data-testid="minigame-win-dialog"]');
  assert.ok(Number(await page.locator('[data-testid="minigame-win-stars"]').getAttribute('data-stars')) >= 1, 'good run has stars');
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('nesg.player.v1') || '{}').flow?.achievements || []).includes('first-clear:typing'), null, { timeout: 8000 });
  await page.waitForTimeout(400);
  await shot(page, '01-typing-win-dialog-412.png');
  assert.equal(await page.locator('[data-testid="first-clear-page"]').count(), 0, 'page waits until the win dialog is dismissed');
  await page.locator('[data-testid="minigame-win-replay"]').click();
  await expectAchievementPage(page, /พิมพ์ดีด/);
  await page.waitForTimeout(400);
  await shot(page, '02-typing-first-clear-page-412.png');
  await page.locator('[data-testid="first-clear-continue"]').click();
  await page.locator('[data-testid="first-clear-page"]').waitFor({ state: 'detached', timeout: 8000 });
  await startTyping(page);
  await typeCorrectly(page);
  await page.waitForSelector('[data-testid="minigame-win-dialog"]');
  await page.locator('[data-testid="minigame-win-replay"]').click();
  await page.waitForTimeout(600);
  assert.equal(await page.locator('[data-testid="first-clear-page"]').count(), 0, 'repeat clear does not show the page');
  assert.deepEqual((await readSave(page)).flow.achievements, ['first-clear:typing'], 'second clear adds nothing');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
  console.log('ok typing: 0 stars grants nothing, first clear shows the page once after the win dialog, repeat is idempotent');
}

{
  const seed = save({ achievements: ['first-clear:typing'] }, { screen: 'practice', context: 'practice' });
  const { ctx, page } = await open({ seed });
  await page.waitForSelector('.pgrid', { timeout: 20000 });
  await page.waitForTimeout(400);
  assert.equal(await card(page, 'พิมพ์ดีด').getAttribute('class').then((c) => c.includes('off')), false, 'typing unlocked after first clear');
  assert.equal(await card(page, 'พิมพ์ดีด').locator('[data-testid="gcard-cleared"]').count(), 1, 'medal on typing');
  assert.ok((await card(page, 'ผัดกับย่า').getAttribute('class')).includes('off'), 'stirfry still locked');
  assert.ok((await card(page, 'เปียโน').getAttribute('class')).includes('off'), 'piano still locked');
  await card(page, 'พิมพ์ดีด').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
  await shot(page, '05-menu-typing-unlocked-412.png');
  await ctx.close();
  console.log('ok menu: typing unlocked after first clear, other hub games stay locked');
}

// ---- 2. story jigsaw: shared reportWin path + the minigame menu ----------------------------------
const jigSeed = save({ difficulty: 'ง่าย' }, { screen: 'jigsaw', history: ['player-room', 'event-select', 'living-room', 'tray'], context: 'event' });
let afterWin;
{
  const { ctx, page, errors } = await open({ seed: jigSeed });
  await page.waitForSelector('[data-testid="jigsaw-board"]', { timeout: 20000 });
  await page.waitForTimeout(400);
  const snap = async (id) => {
    const piece = page.locator(`[data-testid="jigsaw-piece-${id}"]`);
    if ((await piece.getAttribute('data-locked')) === 'true') return;
    await piece.dragTo(page.locator(`[data-testid="jigsaw-slot-${id}"]`), { force: true, targetPosition: { x: 8, y: 8 } });
    await page.waitForTimeout(120);
    if ((await piece.getAttribute('data-locked')) !== 'true') {
      const slot = await page.locator(`[data-testid="jigsaw-slot-${id}"]`).boundingBox();
      const box = await piece.boundingBox();
      if (slot && box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(slot.x + slot.width / 2, slot.y + slot.height / 2, { steps: 12 });
        await page.mouse.up();
        await page.waitForTimeout(150);
      }
    }
  };
  for (let pass = 0; pass < 4; pass += 1) for (let id = 0; id < 9; id += 1) await snap(id);
  await page.locator('[data-testid="minigame-win-dialog"]').waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('nesg.player.v1') || '{}').flow?.achievements || []).includes('first-clear:jig'), null, { timeout: 8000 });
  await page.waitForTimeout(400);
  await shot(page, '03-jigsaw-win-dialog-412.png');
  await page.locator('[data-testid="minigame-win-continue"]').click();
  await expectAchievementPage(page, /จิ๊กซอว์/);
  await page.waitForTimeout(400);
  await shot(page, '04-jigsaw-first-clear-page-412.png');
  await page.locator('[data-testid="first-clear-continue"]').click();
  await page.locator('[data-testid="first-clear-page"]').waitFor({ state: 'detached', timeout: 8000 });
  await page.locator('.photo img').waitFor({ state: 'visible', timeout: 8000 });
  const trayPhoto = await page.evaluate(() => {
    const img = document.querySelector('.photo img');
    const rect = img?.getBoundingClientRect();
    const stage = document.querySelector('.stage');
    return {
      src: img?.getAttribute('src') ?? '',
      nat: img?.naturalWidth ?? 0,
      h: Math.round(rect?.height ?? 0),
      opacity: stage ? getComputedStyle(stage).opacity : '',
    };
  });
  assert.match(trayPhoto.src, /living-shelf-tray/, 'first-clear Continue lands on the map-piece tray');
  assert.ok(trayPhoto.nat > 0 && trayPhoto.h > 200, `tray photo is visible (${trayPhoto.nat}x${trayPhoto.h})`);
  assert.equal(trayPhoto.opacity, '1', 'stage is not left transparent');
  afterWin = await readSave(page);
  assert.deepEqual(afterWin.flow.achievements, ['first-clear:jig'], 'one achievement, for the cleared game only');
  assert.deepEqual(afterWin.flow.played, [], 'entering the puzzle no longer unlocks; only the clear does');
  assert.ok((afterWin.flow.levels.jig[0] ?? 0) >= 2, 'level 1 of the practice map opens as before');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
  console.log('ok jigsaw: story win shows the achievement page after ต่อไป, then resumes');
}

{
  const seed = structuredClone(afterWin);
  seed.flow.nav = { screen: 'practice', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'practice', schema: 2, practice: false };
  const { ctx, page, errors } = await open({ seed });
  await page.waitForSelector('.pgrid', { timeout: 20000 });
  await page.waitForTimeout(500);
  assert.equal(await card(page, 'จิ๊กซอว์แผนผัง').getAttribute('class').then((c) => c.includes('off')), false, 'cleared game is unlocked in the menu');
  assert.equal(await card(page, 'จิ๊กซอว์แผนผัง').locator('[data-testid="gcard-cleared"]').count(), 1, 'medal on the cleared card');
  assert.ok((await card(page, 'ครอสเวิร์ด').getAttribute('class')).includes('off'), 'a game never cleared stays locked');
  assert.ok((await card(page, 'ผัดกับย่า').getAttribute('class')).includes('off'), 'hub lab games stay locked without their own first clear');
  assert.equal(await page.locator('[data-testid="gcard-cleared"]').count(), 1, 'only one medal');
  await card(page, 'จิ๊กซอว์แผนผัง').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  await shot(page, '06-menu-jigsaw-unlocked-412.png');
  await card(page, 'จิ๊กซอว์แผนผัง').click();
  await page.waitForSelector('.lvwrap', { timeout: 10000 });
  await shot(page, '07-jigsaw-replay-level-map-412.png');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
  console.log('ok menu: cleared jigsaw unlocked with a medal and replayable; hub games stay locked');
}

// ---- 3. Lab grandma: GOD only, so hidden from players even after a first clear ---------------------------------
{
  const hidden = save({ achievements: ['first-clear:jig'] }, { screen: 'practice', context: 'practice' });
  const { ctx, page } = await open({ seed: hidden });
  await page.waitForSelector('.pgrid', { timeout: 20000 });
  await page.waitForTimeout(300);
  assert.equal(await card(page, 'แล็บ').count(), 0, 'grandma stays hidden without its own first clear');
  await ctx.close();
}
{
  const shown = save({ achievements: ['first-clear:stirfry-grandma'] }, { screen: 'practice', context: 'practice' });
  const { ctx, page } = await open({ seed: shown });
  await page.waitForSelector('.pgrid', { timeout: 20000 });
  await page.waitForTimeout(400);
  assert.equal(await card(page, 'ผัดกับย่า').filter({ has: page.locator('[data-testid="gcard-lab"]') }).count(), 0, 'lab games are GOD only: a player stays without the card even after its first clear (event-core 1.7.0)');
  await ctx.close();
  console.log('ok lab gate: grandma stays hidden from players, first clear or not (GOD only; labPracticeList.e2e covers GOD)');
}

await browser.close();
console.log(`firstClear e2e: passed${SHOTS ? ` (shots in ${SHOTS})` : ''}`);
