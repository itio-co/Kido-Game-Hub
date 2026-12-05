// First-run "log in with LINE?" step after the opening scenes (t896u).
// No live LINE redirect: auth/config reports disabled. Also checks the prologue
// status bar (no room title, back, or hint) and that Skip never overlaps the version chip.
//   BASE=http://127.0.0.1:4192/ CHROME=/usr/bin/google-chrome-stable SHOTS=/tmp/shots node tests/firstRunLine.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4192/';
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : Promise.resolve());

function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function fresh(init, arg, viewport = { width: 412, height: 915 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: true, locale: 'th-TH' });
  const page = await ctx.newPage();
  // Server "up" but LINE login not configured: the LINE button is enabled and a tap reports "needs online" instead of redirecting.
  await page.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, enabled: false }) }));
  if (init) await page.addInitScript(init, arg);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  return { ctx, page };
}

async function throughScenes(page) {
  await page.getByTestId('prologue').waitFor({ timeout: 20000 });
  for (let i = 0; i < 5; i++) {
    await page.getByTestId('prologue').click({ position: { x: 200, y: 450 } });
    await page.waitForTimeout(250);
  }
}

async function assertPrologueChrome(page, label) {
  assert.equal(await page.getByTestId('game-status-back').count(), 0, `${label}: no back`);
  assert.equal(await page.getByTestId('game-status-hint').count(), 0, `${label}: no hint`);
  assert.equal(await page.getByTestId('game-play-header').count(), 0, `${label}: no play header`);
  assert.equal(await page.getByTestId('game-status-title').count(), 0, `${label}: no room title pill`);
  assert.equal(await page.getByTestId('hud-settings').count(), 1, `${label}: settings stays`);
  assert.equal(await page.getByTestId('version-badge').count(), 1, `${label}: version stays`);
  const gear = await page.getByTestId('hud-settings').boundingBox();
  const version = await page.getByTestId('version-badge').boundingBox();
  assert.ok(gear && version, `${label}: gear and version visible`);
  assert.ok(gear.x + 1 >= version.x + version.width - 2, `${label}: gear is right of the version chip`);
}

// 1. First run: scenes -> LINE step (not the name form) -> not now -> name form -> game; choice stored.
{
  const { ctx, page } = await fresh();
  await page.getByTestId('prologue').waitFor({ timeout: 20000 });
  await assertPrologueChrome(page, 'comic');
  await shot(page, '0-prologue-skip');
  await throughScenes(page);
  await page.getByTestId('prologue-line').waitFor({ timeout: 5000 });
  assert.equal(await page.getByTestId('prologue-name').count(), 0, 'name form comes after the LINE step');
  await page.getByTestId('prologue-line-login').waitFor();
  await assertPrologueChrome(page, 'LINE prompt');
  await page.waitForTimeout(400);
  await shot(page, '1-line-prompt');
  // Tapping LINE with no LINE config must not leave the page or lose the answer: it reports the problem and keeps both buttons.
  await page.getByTestId('prologue-line-login').click();
  await page.waitForTimeout(400);
  assert.equal(await page.getByTestId('prologue-line').count(), 1);
  await page.getByTestId('prologue-line-later').click();
  await page.getByTestId('prologue-name').waitFor({ timeout: 5000 });
  await assertPrologueChrome(page, 'naming');
  await shot(page, '2-after-not-now-name');
  assert.equal(await page.evaluate(() => localStorage.getItem('nesg.lineAsk.v1')), 'later');
  await page.locator('form.name button.go').click();
  await page.getByTestId('prologue').waitFor({ state: 'detached', timeout: 5000 });
  await page.waitForTimeout(800);
  await shot(page, '3-after-not-now-game');
  // After naming, the player is in the room: title and hint return, still no back at root.
  assert.ok(await page.getByTestId('game-status-title').count(), 'room title returns after prologue');
  assert.equal(await page.getByTestId('game-status-back').count(), 0, 'no back at room root');
  // Reload: seen + answered, so no prologue and no LINE step.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  assert.equal(await page.getByTestId('prologue-line').count(), 0);
  assert.equal(await page.getByTestId('prologue').count(), 0);
  await ctx.close();
}

// 2. Skip button also lands on the LINE step (a real tap, not a dispatched click).
{
  const { ctx, page } = await fresh();
  await page.getByTestId('prologue-skip').waitFor({ timeout: 20000 });
  await page.getByTestId('prologue-skip').click();
  await page.getByTestId('prologue-line').waitFor({ timeout: 5000 });
  await ctx.close();
}

// 3. Skip never overlaps the version chip at 360–430 widths.
for (const width of [360, 390, 412, 430]) {
  const { ctx, page } = await fresh(undefined, undefined, { width, height: 740 });
  const skip = page.getByTestId('prologue-skip');
  const version = page.getByTestId('version-badge');
  const bar = page.getByTestId('game-status-bar');
  await skip.waitFor({ timeout: 20000 });
  await version.waitFor();
  const boxes = {};
  for (const [name, loc] of [['skip', skip], ['version', version], ['bar', bar], ['settings', page.getByTestId('hud-settings')]]) {
    const box = await loc.boundingBox();
    assert.ok(box, `${name} visible at ${width}`);
    boxes[name] = box;
  }
  const caption = page.getByTestId('comic-caption');
  const capBox = await caption.boundingBox();
  assert.ok(capBox, `caption visible at ${width}`);
  boxes.caption = capBox;
  assert.ok(!overlaps(boxes.skip, boxes.version), `skip overlaps version at ${width}`);
  assert.ok(!overlaps(boxes.skip, boxes.bar), `skip overlaps status bar at ${width}`);
  assert.ok(!overlaps(boxes.skip, boxes.settings), `skip overlaps settings at ${width}`);
  assert.ok(!overlaps(boxes.skip, boxes.caption), `skip overlaps caption at ${width}`);
  const gap = boxes.skip.y - (boxes.bar.y + boxes.bar.height);
  assert.ok(gap >= 8, `skip needs a gap under the status bar at ${width} (gap=${gap.toFixed(1)})`);
  await ctx.close();
}

// 4. Already answered (device-local) or already linked: prologue still plays, no LINE step.
for (const [label, key, value] of [['answered later', 'nesg.lineAsk.v1', 'later'], ['linked', 'nesg.settings.lineLinked', '1']]) {
  const { ctx, page } = await fresh(([k, v]) => localStorage.setItem(k, v), [key, value]);
  await throughScenes(page);
  await page.getByTestId('prologue-name').waitFor({ timeout: 5000 });
  assert.equal(await page.getByTestId('prologue-line').count(), 0, `no LINE step: ${label}`);
  await assertPrologueChrome(page, `naming (${label})`);
  await ctx.close();
}

// 5. Returning player (prologue seen): nothing at all.
{
  const save = JSON.stringify({
    version: 1,
    player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: true, calendarTheme: null, decor: {}, room: { calendar: 'original' } },
    knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
    caseState: { facts: {} },
  });
  const { ctx, page } = await fresh((s) => localStorage.setItem('nesg.player.v1', s), save);
  await page.waitForTimeout(2000);
  assert.equal(await page.getByTestId('prologue').count(), 0);
  assert.equal(await page.getByTestId('prologue-line').count(), 0);
  await ctx.close();
}
await browser.close();
console.log('firstRunLine e2e: ok');
