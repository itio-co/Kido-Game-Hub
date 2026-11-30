// Settings footer shows the app version at the bottom; tapping it opens and closes
// the in-game release notes panel. Local preview only — /api/ is aborted.
//   BASE=http://127.0.0.1:4256/never/ CHROME=/usr/bin/google-chrome-stable \
//     SHOTS=/workspace/nes-tools/work/neg-58-settings-version/qa \
//     node tests/settingsReleaseNotes.e2e.mjs
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4256/never/';
const SHOTS = process.env.SHOTS ?? '/workspace/nes-tools/work/neg-58-settings-version/qa';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
mkdirSync(SHOTS, { recursive: true });

const version = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../package.json'), 'utf8'),
).version;
// Newest catalog entry (the ship step upserts the new version via nes-release-notes.py --update-releases).
const cmp = (a, b) => b.split('.').map(Number).reduce((d, n, i) => d || n - Number(a.split('.')[i]), 0);
const newestEntry = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/data/releases.json'), 'utf8'),
).releases.sort((a, b) => cmp(a.version, b.version))[0];
const newest = newestEntry.version;
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const playerSave = JSON.stringify({
  version: 1,
  player: {
    onboardingComplete: true,
    prologueSeen: true,
    textSize: 'md',
    soundEnabled: false,
    calendarTheme: null,
    decor: {},
    room: { calendar: 'original' },
    locale: 'th',
    localeSource: 'user',
  },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
    difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
    nav: { screen: 'player-room', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'hub', schema: 2, practice: false },
  },
});
const playerId = JSON.stringify({ playerId: 'e2e-settings-notes', nickname: 'นักสืบ100' });

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });

function abortApi(page) {
  return page.route('**/api/**', (route) => route.abort());
}

async function openSettings(page) {
  await page.locator('[data-testid="hud-settings"]').click();
  await page.waitForSelector('[data-testid="settings-name"]');
  await page.locator('.scrim').evaluate((el) => el.getAnimations().forEach((a) => a.finish()));
}

async function seedPage(page) {
  await abortApi(page);
  await page.addInitScript(([save, id]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', save);
    localStorage.setItem('nesg.playerId.v1', id);
    localStorage.setItem('nesg.playerToken.v1', 'e2e-local-token');
    sessionStorage.setItem('seeded', '1');
  }, [playerSave, playerId]);
  await page.goto(new URL(BASE).toString(), { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="hud-settings"]', { timeout: 20000 });
}

async function assertFooterAtBottom(page, viewport) {
  const footer = page.locator('[data-testid="settings-version"]');
  await footer.waitFor({ state: 'visible' });
  const text = (await footer.innerText()).replace(/\s+/g, ' ').trim();
  assert.ok(text.startsWith(`v${version}`), `footer text was ${text}`);
  const sheetBox = await page.locator('.settings-sheet').boundingBox();
  const footBox = await footer.boundingBox();
  assert.ok(sheetBox && footBox, 'missing bounding boxes');
  const gap = sheetBox.y + sheetBox.height - (footBox.y + footBox.height);
  assert.ok(gap >= -1 && gap <= 24, `footer should sit at the bottom of the sheet, gap=${gap}`);
  assert.ok(footBox.y + footBox.height <= viewport.height + 1, 'footer should be on screen');
  const closeBox = await page.locator('.settings-sheet > .sheet-foot .close').boundingBox();
  assert.ok(closeBox, 'close button missing');
  assert.ok(closeBox.y + closeBox.height <= footBox.y + 1, 'version row should sit under the close button');
}

const viewport = { width: 390, height: 844 };
const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true });
const page = await ctx.newPage();
page.on('pageerror', (e) => { throw e; });
await seedPage(page);
await openSettings(page);

assert.equal(await page.locator('[data-testid="settings-title"], .settings-sheet h2').first().innerText(), 'ตั้งค่า');
await assertFooterAtBottom(page, viewport);
assert.equal((await page.locator('[data-testid="settings-version"]').innerText()).trim(), `v${version} · ดูบันทึกการปล่อย`);
await page.screenshot({ path: join(SHOTS, 'settings-after-th.png'), type: 'png' });

await page.locator('[data-testid="settings-version"]').click();
const panel = page.locator('[data-testid="release-notes-panel"]');
await panel.waitFor({ state: 'visible' });
assert.equal(await panel.locator('h2').innerText(), 'บันทึกการปล่อย');
const first = page.locator('[data-testid="release-notes-item"]').first();
assert.equal(await first.getAttribute('data-version'), newest);
assert.match(await first.innerText(), new RegExp(esc(newestEntry.title.th)));
const hrefs = await page.locator('[data-testid="release-notes-github"]').evaluateAll((els) => els.map((el) => el.getAttribute('href')));
assert.ok(hrefs.length > 0 && hrefs.every((h) => h && h.startsWith('https://github.com/itio-co/Kido-Game-Hub/releases/tag/nes-v')));
assert.equal(hrefs[0], `https://github.com/itio-co/Kido-Game-Hub/releases/tag/nes-v${newest}`);
await page.screenshot({ path: join(SHOTS, 'panel-th.png'), type: 'png' });

await page.locator('[data-testid="release-notes-close"]').click();
await panel.waitFor({ state: 'hidden' });
assert.equal(await page.locator('[data-testid="release-notes-panel"]').count(), 0);
await page.waitForSelector('[data-testid="settings-name"]');
await assertFooterAtBottom(page, viewport);

await page.locator('[data-testid="settings-lang-en"]').click();
assert.equal((await page.locator('[data-testid="settings-version"]').innerText()).trim(), `v${version} · View release notes`);
await page.locator('[data-testid="settings-version"]').click();
await page.waitForSelector('[data-testid="release-notes-panel"]');
assert.equal(await page.locator('[data-testid="release-notes-panel"] h2').innerText(), 'Release notes');
assert.match(await first.innerText(), new RegExp(esc(newestEntry.title.en)));
await page.screenshot({ path: join(SHOTS, 'panel-en.png'), type: 'png' });
await page.locator('[data-testid="release-notes-close"]').click();
await page.waitForSelector('[data-testid="settings-version"]');
await page.screenshot({ path: join(SHOTS, 'settings-after-en.png'), type: 'png' });

await ctx.close();
await browser.close();
console.log(`settingsReleaseNotes e2e passed at 390x844 (v${version})`);
console.log(`shots: ${SHOTS}`);
