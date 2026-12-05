// First-clear rule in a real browser at 412 wide:
//  1. typing (standalone, shared submitFinishedRun path): a 0-star run grants nothing, the first clear grants once + toast, a repeat does not.
//  2. story jigsaw (shared reportWin path): the first win grants the achievement, the toast shows, the minigame menu opens the card
//     (🏅), while the never-cleared crossword card stays locked.
//  3. Lab gate: a card for a Lab game never shows in a player's menu, even with its achievement in the save.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4391/ CHROME=/usr/bin/google-chrome SHOTS=/workspace/nes-first-clear-unlock node tests/firstClear.e2e.mjs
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

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });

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
const toastText = (page) => page.locator('.toast').first().innerText().catch(() => '');

/** After "play again" the host boots a fresh session (splash, then the menu or the run): get to a focused, running typing input. */
async function startTyping(page) {
  await page.locator('[data-testid="typing-start"], [data-testid="typing-input"]').first().waitFor({ timeout: 20000 });
  if (await page.locator('[data-testid="typing-start"]').count()) await page.locator('[data-testid="typing-start"]').click();
  await page.locator('[data-testid="typing-input"]').waitFor({ timeout: 10000 });
  await page.locator('[data-testid="typing-input"]').focus();
}

/** The prompt of the current run (the sentence changes with every play), typed correctly. */
async function typeCorrectly(page) {
  const prompt = await page.locator('[data-testid="typing-text"] .ch').evaluateAll((els) => els.map((e) => e.textContent).join(''));
  await page.keyboard.type(prompt, { delay: 25 });
}

// ---- 1. typing: shared submitFinishedRun path --------------------------------------------------
{
  const { ctx, page, errors } = await open({ hash: '#/play/typing', seed: save() });
  await page.waitForSelector('[data-testid="typing"]', { timeout: 15000 });
  await page.locator('[data-testid="typing-set-sentences"]').click();
  await page.locator('[data-testid="typing-start"]').click();
  await page.locator('[data-testid="typing-input"]').waitFor();
  const len = Number(await page.locator('[data-testid="typing-text"]').getAttribute('data-len'));
  // a run with no star is not a clear
  await page.keyboard.type('~'.repeat(len));
  await page.waitForSelector('[data-testid="minigame-win-dialog"]');
  assert.equal(await page.locator('[data-testid="minigame-win-stars"]').getAttribute('data-stars'), '0', 'bad run: no star');
  await page.waitForTimeout(600);
  assert.deepEqual((await readSave(page)).flow.achievements, [], '0 stars grants nothing');
  await page.locator('[data-testid="minigame-win-replay"]').click();
  await page.locator('[data-testid="minigame-win-dialog"]').waitFor({ state: 'detached', timeout: 8000 });
  await startTyping(page);
  // first real clear
  await typeCorrectly(page);
  await page.waitForSelector('[data-testid="minigame-win-dialog"]');
  assert.ok(Number(await page.locator('[data-testid="minigame-win-stars"]').getAttribute('data-stars')) >= 1, 'good run has stars');
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('nesg.player.v1') || '{}').flow?.achievements || []).includes('first-clear:typing'), null, { timeout: 8000 });
  const toast = await toastText(page);
  assert.match(toast, /ความสำเร็จใหม่: ผ่าน .* ครั้งแรก/, `toast: ${toast}`);
  await page.waitForTimeout(450);
  await shot(page, '01-typing-first-clear-toast-412.png');
  // repeat clear: idempotent
  await page.locator('[data-testid="minigame-win-replay"]').click();
  await page.locator('[data-testid="minigame-win-dialog"]').waitFor({ state: 'detached', timeout: 8000 });
  await startTyping(page);
  await typeCorrectly(page);
  await page.waitForSelector('[data-testid="minigame-win-dialog"]');
  await page.waitForTimeout(800);
  assert.deepEqual((await readSave(page)).flow.achievements, ['first-clear:typing'], 'second clear adds nothing');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
  console.log('ok typing: 0 stars grants nothing, first clear grants once with a toast, repeat is idempotent');
}

// ---- 2. story jigsaw: shared reportWin path + the minigame menu ----------------------------------
const jigSeed = save({ difficulty: 'ง่าย' }, { screen: 'jigsaw', history: ['player-room', 'event-select', 'living-room', 'tray'], context: 'event' });
let afterWin;
{
  const { ctx, page, errors } = await open({ seed: jigSeed });
  await page.waitForSelector('[data-testid="jigsaw-board"]', { timeout: 20000 });
  await page.waitForTimeout(400);
  assert.deepEqual((await readSave(page)).flow.achievements ?? [], [], 'nothing before the clear');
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
  const toast = await toastText(page);
  assert.match(toast, /ความสำเร็จใหม่: ผ่าน จิ๊กซอว์แผนผัง ครั้งแรก/, `toast: ${toast}`);
  await page.waitForTimeout(500);
  await shot(page, '02-jigsaw-first-clear-toast-412.png');
  afterWin = await readSave(page);
  assert.deepEqual(afterWin.flow.achievements, ['first-clear:jig'], 'one achievement, for the cleared game only');
  assert.deepEqual(afterWin.flow.played, [], 'entering the puzzle no longer unlocks; only the clear does');
  assert.ok((afterWin.flow.levels.jig[0] ?? 0) >= 2, 'level 1 of the practice map opens as before');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
  console.log('ok jigsaw: story win grants first-clear:jig once, with a toast and without touching played');
}

// minigame menu from that real post-win save (a fresh page = reload from storage)
{
  const seed = structuredClone(afterWin);
  seed.flow.nav = { screen: 'practice', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'practice', schema: 2, practice: false };
  const { ctx, page, errors } = await open({ seed });
  await page.waitForSelector('.pgrid', { timeout: 20000 });
  await page.waitForTimeout(500);
  const card = (name) => page.locator('.gcard', { hasText: name });
  assert.equal(await card('จิ๊กซอว์แผนผัง').getAttribute('class').then((c) => c.includes('off')), false, 'cleared game is unlocked in the menu');
  assert.equal(await card('จิ๊กซอว์แผนผัง').locator('[data-testid="gcard-cleared"]').count(), 1, 'medal on the cleared card');
  assert.ok((await card('ครอสเวิร์ด').getAttribute('class')).includes('off'), 'a game never cleared stays locked');
  assert.ok((await card('เลื่อนบล็อก').getAttribute('class')).includes('off'), 'slide stays locked');
  assert.equal(await page.locator('[data-testid="gcard-cleared"]').count(), 1, 'only one medal');
  await card('จิ๊กซอว์แผนผัง').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  await shot(page, '03-minigame-menu-jigsaw-unlocked-412.png');
  // open it: the card leads to the level map instead of the lock toast
  await card('จิ๊กซอว์แผนผัง').click();
  await page.waitForSelector('.lvwrap', { timeout: 10000 });
  await shot(page, '04-jigsaw-replay-level-map-412.png');
  assert.deepEqual(errors, [], 'no page errors');
  await ctx.close();
  console.log('ok menu: cleared jigsaw unlocked with a medal and replayable, the others stay locked');
}

// ---- 3. Lab gate: a Lab game's card never reaches a player's menu ---------------------------------
{
  const seed = save({ achievements: ['first-clear:stirfry-grandma', 'first-clear:jig'] }, { screen: 'practice', context: 'practice' });
  const route = async (r) => {
    const res = await r.fetch();
    const json = await res.json();
    json.practice.push({ ...json.practice.find((p) => p.game === 'cross'), id: 'e2e-lab-card', slug: 'flow/practice/stirfry-grandma', game: 'stirfry-grandma', title: 'ผัดกับย่า LAB', titleEn: 'Stir-Fry LAB' });
    await r.fulfill({ response: res, json });
  };
  const { ctx, page } = await open({ seed, route });
  await page.waitForSelector('.pgrid', { timeout: 20000 });
  await page.waitForTimeout(400);
  assert.equal(await page.locator('.gcard', { hasText: 'LAB' }).count(), 0, 'Lab card is hidden from the player menu even with its achievement saved');
  assert.equal(await page.locator('.gcard').count() >= 7, true, 'the normal cards are still listed');
  assert.deepEqual((await readSave(page)).flow.achievements.includes('first-clear:stirfry-grandma'), true, 'the Lab clear stays in the save for the day it graduates');
  await ctx.close();
  console.log('ok lab gate: hidden from players while tags.isLab, achievement kept');
}

await browser.close();
console.log(`firstClear e2e: passed${SHOTS ? ` (shots in ${SHOTS})` : ''}`);
