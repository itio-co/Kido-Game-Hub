// First-run "log in with LINE?" step after the opening scenes (t896u). No live LINE redirect: the API is aborted.
//   BASE=http://127.0.0.1:4192/ CHROME=/usr/bin/google-chrome-stable SHOTS=/tmp/shots node tests/firstRunLine.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4192/';
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : Promise.resolve());

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function fresh(init, arg) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true, locale: 'th-TH' });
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

// 1. First run: scenes -> LINE step (not the name form) -> not now -> name form -> game; choice stored.
{
  const { ctx, page } = await fresh();
  await throughScenes(page);
  await page.getByTestId('prologue-line').waitFor({ timeout: 5000 });
  assert.equal(await page.getByTestId('prologue-name').count(), 0, 'name form comes after the LINE step');
  await page.getByTestId('prologue-line-login').waitFor();
  await page.waitForTimeout(800);
  await shot(page, '1-line-prompt');
  // Tapping LINE with no LINE config must not leave the page or lose the answer: it reports the problem and keeps both buttons.
  await page.getByTestId('prologue-line-login').click();
  await page.waitForTimeout(500);
  assert.equal(await page.getByTestId('prologue-line').count(), 1);
  await page.getByTestId('prologue-line-later').click();
  await page.getByTestId('prologue-name').waitFor({ timeout: 5000 });
  await shot(page, '2-after-not-now-name');
  assert.equal(await page.evaluate(() => localStorage.getItem('nesg.lineAsk.v1')), 'later');
  await page.locator('form.name button.go').click();
  await page.getByTestId('prologue').waitFor({ state: 'detached', timeout: 5000 });
  // Reload: seen + answered, so no prologue and no LINE step.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  assert.equal(await page.getByTestId('prologue-line').count(), 0);
  assert.equal(await page.getByTestId('prologue').count(), 0);
  await ctx.close();
}

// 2. Skip button also lands on the LINE step.
{
  const { ctx, page } = await fresh();
  await page.getByTestId('prologue-skip').dispatchEvent('click'); // the status-bar version chip sits over the Skip corner
  await page.getByTestId('prologue-line').waitFor({ timeout: 5000 });
  await ctx.close();
}

// 3. Already answered (device-local) or already linked: prologue still plays, no LINE step.
for (const [label, key, value] of [['answered later', 'nesg.lineAsk.v1', 'later'], ['linked', 'nesg.settings.lineLinked', '1']]) {
  const { ctx, page } = await fresh(([k, v]) => localStorage.setItem(k, v), [key, value]);
  await throughScenes(page);
  await page.getByTestId('prologue-name').waitFor({ timeout: 5000 });
  assert.equal(await page.getByTestId('prologue-line').count(), 0, `no LINE step: ${label}`);
  await ctx.close();
}

// 4. Returning player (prologue seen): nothing at all.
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
