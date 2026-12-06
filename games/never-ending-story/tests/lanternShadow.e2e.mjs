// Lantern Shadow lab (GDP-0005): GOD opens it from the GOD float Lab menu, lights the lantern and clears a shadow;
// the first clear grants first-clear:lantern-shadow and shows the shared achievement page. /api is mocked.
// 412x915 (touch) and 1280x800. Not in `npm test` (needs a browser and a static or Vite server):
//   BASE=http://127.0.0.1:4392/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-lantern-shadow node tests/lanternShadow.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const seed = JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' } },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
  caseState: { facts: {} },
  flow: {
    evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false,
    difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
    nav: { slot: 'now', page: 0, talkSlug: null, schema: 2, practice: false, screen: 'player-room', history: [], context: 'hub' },
  },
});

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });


async function run(name, width, height, mobile) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block', locale: 'th-TH' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api/god/me')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'inspect:use'] }) });
    return route.abort();
  });
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    // park the GOD bubble bottom-left, clear of the title, the wall, the lantern and the turn buttons
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.04, y: 0.9 }));
    sessionStorage.setItem('seeded', '1');
  }, seed);
  let n = 0;
  const shot = async (label) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(SHOTS, `${name}-${String(++n).padStart(2, '0')}-${label}.png`) });
  };
  const noOverflow = async (label) => {
    const o = await page.evaluate(() => { const s = document.querySelector('[data-testid="ls-stage"]'); return s ? { sw: s.scrollWidth, w: s.clientWidth, sh: s.scrollHeight, h: s.clientHeight } : null; });
    assert.ok(o && o.sw <= o.w + 1 && o.sh <= o.h + 1, `${name} ${label}: stage overflows ${JSON.stringify(o)}`);
  };
  const titleClear = async () => {
    const r = await page.evaluate(() => {
      const box = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
      const h2 = document.querySelector('[data-overlay-host] header h2');
      const f = document.querySelector('[data-testid="god-float"]');
      return { a: box(h2), b: box(f) };
    });
    const { a, b } = r;
    assert.ok(!(a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t), `${name}: GOD bubble covers the lab title ${JSON.stringify(r)}`);
  };
  const plates = page.locator('[data-testid="ls-plate"]');
  const angle = async (k) => Number(await plates.nth(k).getAttribute('data-angle'));
  /** Turn every plate home with the turn buttons; returns presses used. */
  const solveByButtons = async () => {
    const count = await plates.count();
    for (let k = 0; k < count; k++) {
      if ((await page.locator('[data-testid="ls-stage"]').getAttribute('data-phase')) !== 'play') break;
      if ((await plates.nth(k).getAttribute('data-locked')) === 'true') continue;
      await plates.nth(k).click();
      for (let i = 0; i < 26; i++) {
        if ((await page.locator('[data-testid="ls-stage"]').getAttribute('data-phase')) !== 'play') break;
        const a = await angle(k);
        if (a === 0) break;
        await page.locator(`[data-testid="${a > 0 ? 'ls-left' : 'ls-right'}"]`).click();
      }
    }
  };

  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  const float = page.locator('[data-testid="god-float"]');
  await float.waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  await float.click();
  await page.locator('[data-testid="god-float-lab"]').click({ timeout: 5000 });
  const entry = page.locator('[data-testid="god-lab-lantern-shadow"]');
  await entry.waitFor({ timeout: 5000 });
  assert.match(await entry.innerText(), /เงาโคม/);
  await shot('lab-list');
  await entry.click();

  // Intro: how-to (no story), difficulty (plate count), figure picker
  await page.locator('[data-testid="ls-intro"]').waitFor({ timeout: 20000 });
  assert.equal(await page.locator('[data-testid="lab-badge"]').textContent(), 'LAB');
  assert.equal(await page.locator('[data-testid="ls-puzzle"]').inputValue(), 'heart', 'lab opens on the heart');
  const howto = await page.locator('[data-testid="ls-howto"]').innerText();
  assert.match(howto, /แตะเลือกแผ่น แล้วลากเพื่อหมุน/);
  assert.match(howto, /หมุนจนเงาบนผนังเป็นรูป/);
  assert.ok(!/[123] ดาว|คำใบ้|ไม่มีแพ้/.test(howto), 'intro how-to has no star, hint or no-lose line');
  assert.equal(await page.locator('.ls-note').count(), 0, 'no extra plates-note under the picker');
  assert.equal(await page.locator('[data-testid="ls-accept"]').innerText(), 'เริ่มเล่น');
  await titleClear();
  await shot('intro');
  await page.locator('[data-testid="ls-accept"]').click();

  // Light: tap the wick
  await page.locator('[data-testid="ls-wick"]').waitFor();
  await shot('light');
  await page.locator('[data-testid="ls-wick"]').click();
  await page.locator('[data-testid="ls-stage"][data-phase="play"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="ls-name"]').textContent(), 'เงาปริศนา');
  assert.equal(await plates.count(), 2, 'easy: 2 plates');
  assert.equal(await page.locator('[data-testid="ls-spot"]').count(), 14, 'heart has 14 spots');
  assert.ok((await angle(0)) !== 0 && (await angle(1)) !== 0, 'starts scrambled');
  await noOverflow('play');
  await shot('play-start');

  // Hint 1 on easy: the faint target shadow
  await page.locator('[data-testid="ls-hint"]').click();
  await page.locator('[data-testid="ls-ghost"]').waitFor();
  assert.match(await page.locator('[data-testid="ls-hint"]').textContent(), /\(2\)/);
  await shot('hint-ghost');

  // Drag round the lantern: picks the outer ring and turns it
  const dial = await page.locator('[data-testid="ls-dial"]').boundingBox();
  const cx = dial.x + dial.width / 2;
  const cy = dial.y + dial.height / 2;
  const r = (184 / 400) * dial.width; // outer ring of 2 plates
  const before = await angle(1);
  await page.mouse.move(cx + r, cy);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) { const a = (i * 7 * Math.PI) / 180; await page.mouse.move(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
  await page.mouse.up();
  assert.equal(await plates.nth(1).getAttribute('aria-checked'), 'true', 'drag on the outer ring picks plate 2');
  const after = await angle(1);
  assert.ok(after !== before, `drag turned plate 2 (${before} -> ${after})`);
  await shot('dragged');

  await solveByButtons();
  await page.locator('[data-testid="ls-stage"][data-phase="reveal"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="ls-name"]').textContent(), 'หัวใจ');
  assert.equal(await page.locator('[data-testid="ls-stars"] .on').count(), 2, '1 hint -> 2 stars');
  assert.match(await page.locator('[data-testid="ls-sticker"]').innerText(), /สติกเกอร์เงาหัวใจ/);
  assert.match(await page.locator('[data-testid="lab-meta"]').innerText(), /heart · won · easy · 2/);
  await noOverflow('reveal');
  await shot('win');

  // First clear: shared page once, then the next shadow (7)
  await page.locator('[data-testid="ls-again"]').click();
  await page.locator('[data-testid="first-clear-page"]').waitFor({ timeout: 5000 });
  const saved = await page.evaluate(() => localStorage.getItem('nesg.player.v1'));
  assert.ok(saved.includes('first-clear:lantern-shadow'), 'first clear saved');
  await shot('first-clear');
  await page.locator('[data-testid="first-clear-continue"]').click();
  await page.locator('[data-testid="ls-wick"]').click();
  await page.locator('[data-testid="ls-stage"][data-phase="play"][data-puzzle="d7"]').waitFor({ timeout: 5000 });
  await solveByButtons();
  await page.locator('[data-testid="ls-stage"][data-phase="reveal"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="ls-stars"] .on').count(), 3, 'no hints -> 3 stars');
  assert.equal(await page.locator('[data-testid="ls-name"]').textContent(), 'เลข 7');
  await shot('next-seven');
  await page.locator('[data-testid="ls-close"]').click();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('[data-testid="first-clear-page"]').count(), 0, 'page only once');
  await page.locator('[data-testid="god-lab"]').waitFor({ timeout: 3000 });
  assert.deepEqual(errors, [], 'no page errors');
  console.log(`ok ${name}: lab entry, light, hint, drag, turn buttons, win, first clear once`);
  await ctx.close();
}

await run('412x915', 412, 915, true);
await run('1280x800', 1280, 800, false);
await browser.close();
console.log('ok lanternShadow e2e');
