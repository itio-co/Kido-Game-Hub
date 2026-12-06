// feature:settings-menu (ui-controls 0.1.0): the player Settings as a master-detail menu.
// Local preview only: /api/ is aborted. A God device is faked with the cached access (role + actions, no tokens).
//   BASE=http://127.0.0.1:4394/ CHROME=/usr/bin/google-chrome-stable SHOTS=/tmp/settings-menu node tests/settingsMenu.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4394/';
const SHOTS = process.env.SHOTS ?? '/tmp/settings-menu-e2e';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
mkdirSync(SHOTS, { recursive: true });

const save = JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original' }, locale: 'th', localeSource: 'user' },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: { evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false, difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], nav: { screen: 'player-room', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'hub', schema: 2, practice: false } },
});
const FLAG = 'feature:settings-menu';
const GOD = ['god_pet:use', 'admin:access', 'lab:view'];

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function start(viewport, access, extra = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 600, ...extra });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/api/**', (r) => r.abort());
  await page.addInitScript(([s, acc]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId: 'e2e-settings-menu', nickname: 'นักสืบ100' }));
    localStorage.setItem('nesg.playerToken.v1', 'e2e-local-token');
    if (acc) localStorage.setItem('nesg.godAccess.v1', JSON.stringify({ role: 'god', actions: acc }));
    sessionStorage.setItem('seeded', '1');
  }, [save, access]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="hud-settings"]', { timeout: 30000 });
  return { ctx, page, errors };
}
const settle = (page) => page.locator('.scrim').evaluate((el) => el.getAnimations().forEach((a) => a.finish())).catch(() => {});
async function openSettings(page, ready = '[data-testid="settings-menu"]') {
  await page.locator('[data-testid="hud-settings"]').click();
  await page.waitForSelector(ready);
  await settle(page);
}
const box = async (loc) => { const b = await loc.boundingBox(); assert.ok(b, 'no box'); return b; };
const inViewport = (b, vp, what) => assert.ok(b.x >= -1 && b.y >= -1 && b.x + b.width <= vp.width + 1 && b.y + b.height <= vp.height + 1, `${what} inside the viewport: ${JSON.stringify(b)}`);

// ---- flag off: the old long sheet, for a God without the flag and for a plain player
for (const [label, access] of [['god without flag', GOD], ['player', null]]) {
  const { ctx, page, errors } = await start({ width: 412, height: 915 }, access);
  await openSettings(page, '[data-testid="settings-name"]');
  assert.equal(await page.locator('[data-testid="settings-menu"]').count(), 0, `${label}: no menu`);
  assert.equal(await page.locator('.settings-sheet > .sheet-foot .close').count(), 1, `${label}: old footer close`);
  assert.equal(await page.locator('[data-testid="theme-picker"]').count(), 1, `${label}: all controls on one sheet`);
  assert.deepEqual(errors, [], `${label}: page errors`);
  await ctx.close();
}

// ---- flag on, phone
{
  const vp = { width: 412, height: 915 };
  const { ctx, page, errors } = await start(vp, [...GOD, FLAG]);
  await openSettings(page);
  const root = page.locator('[data-testid="settings-menu"]');
  assert.equal(await root.getAttribute('data-mode'), 'narrow');
  assert.equal(await root.getAttribute('data-view'), 'list');
  const ids = await page.locator('[data-snav-item]').evaluateAll((els) => els.map((e) => e.dataset.snavItem));
  assert.deepEqual(ids, ['look', 'sound', 'language', 'account', 'about']);
  const summary = (id) => page.locator(`[data-testid="settings-menu-item-${id}"] .snav-sum`).innerText();
  assert.equal(await summary('look'), 'จอคู่ในบ้าน · มาตรฐาน · กลาง');
  assert.equal(await summary('sound'), 'ปิดอยู่');
  assert.equal(await summary('language'), 'ไทย');
  assert.match(await summary('account'), /^นักสืบ100( · .+)?$/);
  assert.match(await summary('about'), /^v\d+\.\d+\.\d+$/);
  inViewport(await box(page.locator('.snm-sheet')), vp, 'sheet');
  // the old long sheet is gone; only one dialog; close is the rightmost control of the header
  assert.equal(await page.locator('.settings-sheet > .sheet-foot').count(), 0);
  const close = await box(page.locator('[data-testid="settings-menu-close"]'));
  for (const sel of ['[data-testid="god-mode-toggle"]', '.snav-title']) {
    const b = await box(page.locator(sel));
    assert.ok(b.x + b.width <= close.x + 1, `${sel} is left of close`);
  }
  assert.equal(await page.locator('[data-testid="settings-menu-back"]').count(), 0, 'no back arrow on the list');
  await page.screenshot({ path: join(SHOTS, 'phone-list.png') });

  // keyboard: arrows move, Enter opens
  await page.locator('[data-testid="settings-menu-item-look"]').focus();
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.snavItem), 'sound');
  await page.keyboard.press('End');
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.snavItem), 'about');
  await page.keyboard.press('Home');
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.snavItem), 'look');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-testid="settings-menu"]')?.dataset.view === 'detail');
  assert.equal(await page.locator('.snav-title').innerText(), 'หน้าตา');
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('snav-title')), true, 'focus moves to the page heading');
  assert.equal(await page.locator('[data-testid="theme-picker"]').isVisible(), true);
  assert.equal(await page.locator('[data-testid="dock-settings"]').isVisible(), true);
  // the hidden list is not reachable while the detail is open
  assert.equal(await page.locator('[data-testid="settings-menu-menu"]').evaluate((el) => el.inert), true);
  // Escape = back to the list, focus returns to the item we came from
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('[data-testid="settings-menu"]')?.dataset.view === 'list');
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.snavItem), 'look');
  assert.equal(await page.locator('[data-testid="minigame-settings"]').count(), 1, 'Escape on a detail does not close');

  // behaviour is unchanged: theme, size, sound, language, name
  await page.locator('[data-testid="settings-menu-item-look"]').click();
  await page.locator('[data-testid="theme-option-case"]').click();
  assert.equal(await page.locator('.phone.settings-host').getAttribute('data-theme'), 'case');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('nesg.player.v1')).player.uiTheme), 'case');
  await page.locator('[data-testid="dock-preset-kids"]').click();
  await page.getByRole('button', { name: 'ใหญ่', exact: true }).click();
  await page.locator('[data-testid="settings-menu-back"]').click();
  assert.equal(await summary('look'), 'สมุดคดี · เด็ก · ใหญ่');
  await page.locator('[data-testid="settings-menu-item-sound"]').click();
  await page.locator('[data-testid="minigame-sound"]').click();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('nesg.player.v1')).player.soundEnabled), true);
  await page.locator('[data-testid="settings-menu-back"]').click();
  assert.equal(await summary('sound'), 'เปิดอยู่');

  await page.locator('[data-testid="settings-menu-item-account"]').click();
  await page.waitForSelector('[data-testid="settings-name"]');
  const idRow = page.locator('[data-testid="settings-player-id"]');
  assert.equal(await idRow.count(), 1, 'player id in Account');
  const shown = (await page.locator('[data-testid="settings-player-id-value"]').innerText()).trim();
  assert.ok(shown.length > 0, 'id visible');
  assert.equal(await page.locator('[data-testid="settings-player-id-copy"]').count(), 1, 'copy button');
  await page.locator('[data-testid="settings-name-edit"]').click();
  await page.locator('[data-testid="settings-name-input"]').fill('นักสืบเมนู');
  await page.locator('[data-testid="settings-name-save"]').click();
  assert.equal(await page.locator('[data-testid="settings-name-value"]').innerText(), 'นักสืบเมนู');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('nesg.playerId.v1')).nickname), 'นักสืบเมนู');
  assert.equal(await page.locator('[data-testid="settings-line"]').count(), 1, 'LINE connect lives under Account');
  assert.equal(await page.locator('[data-testid="settings-share-name-toggle"]').count(), 1, 'share-name toggle under Account');
  assert.equal(await page.locator('[data-testid="settings-join-room"]').count(), 1);
  await page.screenshot({ path: join(SHOTS, 'phone-account.png') });
  // typing in the name field does not trigger Escape/arrow handlers of the menu
  await page.locator('[data-testid="settings-name-edit"]').click();
  await page.locator('[data-testid="settings-name-input"]').press('Escape');
  assert.equal(await page.locator('[data-testid="settings-name-input"]').count(), 1, 'Escape in a text field is the field own');
  await page.locator('[data-testid="settings-name-cancel"]').click();
  await page.locator('[data-testid="settings-menu-back"]').click();
  assert.match(await summary('account'), /^นักสืบเมนู( · .+)?$/);

  await page.locator('[data-testid="settings-menu-item-language"]').click();
  await page.locator('[data-testid="settings-lang-en"]').click();
  assert.equal(await page.locator('.snav-title').innerText(), 'Language');
  await page.locator('[data-testid="settings-menu-back"]').click();
  assert.equal(await page.locator('.snav-title').innerText(), 'Settings');
  assert.equal(await page.locator('[data-testid="settings-menu-item-look"] .snav-name').innerText(), 'Appearance');
  assert.equal(await summary('language'), 'English');
  await page.locator('[data-testid="settings-menu-item-language"]').click();
  await page.locator('[data-testid="settings-lang-th"]').click();
  await page.locator('[data-testid="settings-menu-back"]').click();

  // About: version button opens the release notes (a panel on top), Escape does not close the dialog behind it
  await page.locator('[data-testid="settings-menu-item-about"]').click();
  assert.match((await page.locator('[data-testid="settings-version"]').innerText()).trim(), /^v\d+\.\d+\.\d+ · ดูบันทึกการปล่อย$/);
  await page.locator('[data-testid="settings-version"]').click();
  await page.locator('[data-testid="release-notes-panel"]').waitFor({ state: 'visible' });
  await page.locator('[data-testid="release-notes-close"]').click();
  await page.locator('[data-testid="release-notes-panel"]').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('[data-testid="replay-prologue"]').count(), 1, 'replay prologue under About');

  // God pill stays in the header and still toggles
  const godPressed = () => page.locator('[data-testid="god-mode-toggle"]').getAttribute('aria-pressed');
  const godBefore = await godPressed();
  await page.locator('[data-testid="god-mode-toggle"]').click();
  assert.notEqual(await godPressed(), godBefore, 'the GOD pill toggles');
  await page.locator('[data-testid="god-mode-toggle"]').click();
  assert.equal(await godPressed(), godBefore);

  // back arrow to the list, then close ends the dialog
  await page.locator('[data-testid="settings-menu-back"]').click();
  await page.locator('[data-testid="settings-menu-close"]').click();
  assert.equal(await page.locator('[data-testid="minigame-settings"]').count(), 0, 'closed');
  // Escape on the list closes
  await openSettings(page);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('[data-testid="minigame-settings"]').count(), 0, 'Escape on the list closes');
  // scrim tap closes too
  await openSettings(page);
  await page.locator('.settings-scrim').click({ position: { x: 4, y: 4 } });
  assert.equal(await page.locator('[data-testid="minigame-settings"]').count(), 0, 'scrim tap closes');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 0, `no horizontal overflow (${overflow})`);
  assert.deepEqual(errors, [], 'page errors');
  await ctx.close();
}

// ---- flag on, wide: rail + detail side by side, no back arrow
{
  const vp = { width: 1280, height: 800 };
  const { ctx, page, errors } = await start(vp, [...GOD, FLAG]);
  await openSettings(page);
  const root = page.locator('[data-testid="settings-menu"]');
  assert.equal(await root.getAttribute('data-mode'), 'wide');
  inViewport(await box(page.locator('.snm-sheet')), vp, 'sheet');
  const rail = await box(page.locator('[data-testid="settings-menu-menu"]'));
  const detail = await box(page.locator('[data-testid="settings-menu-detail"]'));
  assert.ok(rail.x + rail.width <= detail.x + 1, 'rail is left of the detail');
  assert.ok(Math.abs(rail.y - detail.y) < 4, 'side by side');
  assert.equal(await page.locator('[data-testid="settings-menu-detail"]').getAttribute('data-cat'), 'look', 'first category shown');
  assert.equal(await page.locator('[data-testid="settings-menu-item-look"]').getAttribute('aria-current'), 'page');
  assert.equal(await page.locator('[data-testid="settings-menu-back"]').count(), 0);
  const close = await box(page.locator('[data-testid="settings-menu-close"]'));
  const sheet = await box(page.locator('.snm-sheet'));
  assert.ok(close.x + close.width > sheet.x + sheet.width - 30, 'close at the right edge of the header');
  await page.screenshot({ path: join(SHOTS, 'wide-rail.png') });
  await page.locator('[data-testid="settings-menu-item-account"]').click();
  assert.equal(await page.locator('[data-testid="settings-menu-detail"]').getAttribute('data-cat'), 'account');
  assert.equal(await page.locator('[data-testid="settings-name"]').isVisible(), true);
  assert.equal(await page.locator('[data-testid="settings-menu-item-account"]').getAttribute('aria-current'), 'page');
  assert.equal(await page.locator('[data-testid="settings-menu-item-look"]').isVisible(), true, 'rail stays');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('[data-testid="minigame-settings"]').count(), 0, 'Escape closes on wide');
  assert.deepEqual(errors, [], 'page errors');
  await ctx.close();
}

// ---- reduced motion: the slide is off
{
  const { ctx, page } = await start({ width: 412, height: 915 }, [...GOD, FLAG], { reducedMotion: 'reduce' });
  await openSettings(page);
  const dur = await page.locator('[data-testid="settings-menu-detail"]').evaluate((el) => getComputedStyle(el).transitionDuration);
  assert.equal(dur, '0s', `reduced motion: no transition (${dur})`);
  await ctx.close();
}
{
  const { ctx, page } = await start({ width: 412, height: 915 }, [...GOD, FLAG], { reducedMotion: 'no-preference' });
  await openSettings(page);
  const dur = await page.locator('[data-testid="settings-menu-detail"]').evaluate((el) => getComputedStyle(el).transitionDuration);
  assert.notEqual(dur, '0s', 'normal motion keeps the slide');
  await ctx.close();
}

await browser.close();
console.log('settingsMenu e2e passed (flag off x2, phone, wide, reduced motion)');
console.log(`shots: ${SHOTS}`);
