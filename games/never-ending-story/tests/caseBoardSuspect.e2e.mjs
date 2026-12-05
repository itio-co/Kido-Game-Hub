// Case board: names sit below avatars; selected suspect and reason are clearly highlighted.
//   BASE=http://127.0.0.1:5181/ CHROME=/usr/bin/google-chrome-stable node tests/caseBoardSuspect.e2e.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';

const save = JSON.stringify({
  version: 1,
  player: {
    onboardingComplete: true,
    prologueSeen: true,
    textSize: 'md',
    soundEnabled: false,
    calendarTheme: null,
    decor: {},
    room: { calendar: 'original' },
  },
  knowledge: { evidence: ['E01', 'E02', 'E03', 'E04', 'E06'], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: ['E01', 'E02', 'E03', 'E04', 'E06'],
    solved: false,
    deduced: false,
    reward: false,
    poster: false,
    caseDone: false,
    cleared: false,
    difficulty: 'ปานกลาง',
    played: [],
    seen: [],
    levels: { cross: [], jig: [], slide: [] },
    bag: [],
    nav: {
      screen: 'case-board',
      history: ['player-room', 'event-select', 'living-room', 'notebook'],
      slot: 'now',
      page: 0,
      talkSlug: null,
      context: 'event',
      schema: 2,
      practice: false,
    },
  },
});

const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--no-sandbox', '--use-gl=swiftshader'],
});

const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.route('**/api/**', (route) => route.abort());
await page.addInitScript(([s]) => {
  localStorage.setItem('nesg.player.v1', s);
  sessionStorage.setItem('seeded', '1');
}, [save]);
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid="case-board"]', { timeout: 20000 });

const suspects = page.locator('[data-testid="case-suspect"]');
assert.equal(await suspects.count(), 3, 'three suspect portraits');

for (let i = 0; i < 3; i++) {
  const por = suspects.nth(i);
  const face = await por.locator('.por-face').boundingBox();
  const name = await por.locator('.por-name').boundingBox();
  const text = (await por.locator('.por-name').innerText()).trim();
  assert.ok(face && name, `portrait ${i} has a face and a name`);
  assert.ok(text.length > 0, `portrait ${i} name is not empty`);
  assert.ok(name.y >= face.y + face.height - 1, `name ${i} sits below the avatar`);
  const overflow = await por.locator('.por-name').evaluate((el) => el.scrollWidth - el.clientWidth);
  assert.ok(overflow <= 1, `name ${i} ("${text}") must not clip horizontally`);
  assert.equal(await por.getAttribute('role'), 'radio');
  assert.equal(await por.getAttribute('aria-checked'), 'false');
}

await suspects.nth(0).click();
assert.equal(await suspects.nth(0).getAttribute('aria-checked'), 'true');
assert.equal(await suspects.nth(1).getAttribute('aria-checked'), 'false');
assert.ok(await suspects.nth(0).locator('.por-check').isVisible(), 'selected suspect shows a check badge');
assert.equal(await suspects.nth(1).locator('.por-check').count(), 0, 'unselected suspects have no check');

const colors = await suspects.nth(0).evaluate((el) => {
  const theme = getComputedStyle(el);
  const face = el.querySelector('.por-face');
  const name = el.querySelector('.por-name');
  return {
    accent: theme.getPropertyValue('--accent').trim(),
    faceBorder: face ? getComputedStyle(face).borderTopColor : '',
    nameColor: name ? getComputedStyle(name).color : '',
    nameWeight: name ? getComputedStyle(name).fontWeight : '',
  };
});

function parseColor(raw) {
  const m = String(raw).trim().match(/^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  const h = String(raw).trim().match(/^#([0-9a-f]{6})$/i);
  if (h) return [parseInt(h[1].slice(0, 2), 16), parseInt(h[1].slice(2, 4), 16), parseInt(h[1].slice(4, 6), 16)];
  return null;
}
const accentRgb = parseColor(colors.accent) ?? parseColor(await page.evaluate((c) => {
  const el = document.createElement('span');
  el.style.color = c;
  document.body.append(el);
  const out = getComputedStyle(el).color;
  el.remove();
  return out;
}, colors.accent));
const borderRgb = parseColor(colors.faceBorder);
const nameRgb = parseColor(colors.nameColor);
assert.ok(accentRgb && borderRgb, 'can parse accent and face border colors');
assert.deepEqual(borderRgb, accentRgb, 'selected face ring uses --accent');
assert.ok(Number(colors.nameWeight) >= 700, 'selected name is bold');
assert.ok(nameRgb && accentRgb, 'can parse selected name color');
assert.deepEqual(nameRgb, accentRgb, 'selected name uses --accent');

const reasons = page.locator('[data-testid="case-reason"]');
assert.ok(await reasons.count() >= 3, 'reason chips are present');
assert.equal(await reasons.nth(0).getAttribute('aria-checked'), 'false');
await reasons.nth(0).click();
assert.equal(await reasons.nth(0).getAttribute('aria-checked'), 'true');
assert.equal(await reasons.nth(1).getAttribute('aria-checked'), 'false');
const chip = await reasons.nth(0).evaluate((el) => {
  const style = getComputedStyle(el);
  return { accent: style.getPropertyValue('--accent').trim(), border: style.borderTopColor, weight: style.fontWeight };
});
const chipAccent = parseColor(chip.accent) ?? accentRgb;
const chipBorder = parseColor(chip.border);
assert.ok(chipAccent && chipBorder);
assert.deepEqual(chipBorder, chipAccent, 'selected reason chip ring uses --accent');
assert.ok(Number(chip.weight) >= 700, 'selected reason chip is bold');

const evidence = page.locator('[data-testid="case-evidence"]').first();
assert.equal(await evidence.getAttribute('role'), 'radio');

await ctx.close();
await browser.close();
console.log('caseBoardSuspect: layout and highlight checks passed');
