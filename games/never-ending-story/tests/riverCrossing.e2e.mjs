// River Crossing lab (GDP-0003 rev 7): GOD opens it from the practice list and ferries everything across;
// the first clear grants first-clear:river-crossing and shows the shared achievement page. /api is mocked.
// 412x915 (touch) and 1280x800. Not in `npm test` (needs a browser and a static or Vite server):
//   BASE=http://127.0.0.1:4393/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-river-crossing-stars node tests/riverCrossing.e2e.mjs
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
    if (url.pathname.endsWith('/api/god/me')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use'] }) });
    return route.abort();
  });
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    // park the GOD bubble on the right edge of the river, clear of the title, banks, boat and buttons
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.92, y: 0.5 }));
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
    const o = await page.evaluate(() => { const s = document.querySelector('[data-testid="rc-stage"]'); return s ? { sw: s.scrollWidth, w: s.clientWidth, sh: s.scrollHeight, h: s.clientHeight } : null; });
    assert.ok(o && o.sw <= o.w + 1 && o.sh <= o.h + 1, `${name} ${label}: stage overflows ${JSON.stringify(o)}`);
  };
  const titleClear = async () => {
    const r = await page.evaluate(() => {
      const box = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
      return { a: box(document.querySelector('[data-testid="game-status-title"]')), b: box(document.querySelector('[data-testid="god-float"]')) };
    });
    const { a, b } = r;
    assert.ok(!(a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t), `${name}: GOD bubble covers the lab title ${JSON.stringify(r)}`);
  };
  /** The «แม่น้ำ» label sits top-left of the river band; the boat (either bank) never covers it. */
  const riverLabel = async (label) => {
    const r = await page.evaluate(() => {
      const box = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
      const lab = document.querySelector('[data-testid="rc-river-name"]');
      const band = document.querySelector('[data-testid="rc-river"]');
      return lab ? { text: lab.textContent.trim(), lab: box(lab), band: box(band), boat: box(document.querySelector('[data-testid="rc-boat"]')) } : null;
    });
    assert.ok(r && r.text === 'แม่น้ำ', `${name} ${label}: river label missing ${JSON.stringify(r)}`);
    const { lab, band, boat } = r;
    assert.ok(lab.l >= band.l && lab.t >= band.t && lab.r <= band.r && lab.b <= band.b, `${name} ${label}: label outside the river band`);
    assert.ok(!(lab.l < boat.r && lab.r > boat.l && lab.t < boat.b && lab.b > boat.t), `${name} ${label}: boat covers the river label ${JSON.stringify(r)}`);
  };
  const stage = page.locator('[data-testid="rc-stage"]');
  const trips = async () => Number(await stage.getAttribute('data-trips'));
  const item = (id) => page.locator(`[data-testid="rc-item"][data-item="${id}"]`);
  const crossBtn = page.locator('[data-testid="rc-cross"]');
  const sail = async () => { const t = await trips(); await crossBtn.click(); await page.waitForFunction((n) => Number(document.querySelector('[data-testid="rc-stage"]').dataset.trips) === n && !document.querySelector('[data-testid="rc-cross"]').disabled, t + 1); };
  /** Follow the free hint until the level is cleared. */
  const playByHints = async () => {
    for (let i = 0; i < 60; i++) {
      if ((await stage.getAttribute('data-phase')) !== 'play') return;
      await page.locator('[data-testid="rc-hint"]').click();
      const hinted = page.locator('[data-testid="rc-item"].hinted, [data-testid="rc-boat-item"].hinted');
      const n = await hinted.count();
      if (n) { for (let k = 0; k < n; k++) await hinted.first().click(); continue; }
      assert.ok(await crossBtn.evaluate((b) => b.classList.contains('hinted')), 'hint points at the cross button');
      const t = await trips();
      await crossBtn.click();
      await page.waitForFunction((n) => { const s = document.querySelector('[data-testid="rc-stage"]'); return Number(s.dataset.trips) === n && (s.dataset.phase !== 'play' || !document.querySelector('[data-testid="rc-cross"]').disabled); }, t + 1);
    }
  };

  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  const float = page.locator('[data-testid="god-float"]');
  await float.waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  // No Lab button: the game opens from the practice list for a role with lab:view (here by its #/play route).
  await page.evaluate(() => { window.location.hash = '#/play/river-crossing'; });

  // Intro: how-to (no story), level picker (level 1: 4 items, boat holds 2)
  await page.locator('[data-testid="rc-intro"]').waitFor({ timeout: 20000 });
  assert.equal(await page.locator('[data-testid="lab-badge"]').count(), 0, 'no LAB badge on the play screen');
  assert.equal(await page.locator('[data-testid="rc-level"]').inputValue(), 'l1');
  const howto = await page.locator('[data-testid="rc-howto"]').innerText();
  assert.match(howto, /พาของทั้งหมดข้ามแม่น้ำด้วยเรือ/);
  assert.match(howto, /เรือรับได้ 2 ชิ้น/);
  assert.ok(!/น้ำหนัก/.test(howto), 'level 1 how-to has no weight line');
  assert.ok(!/[123] ดาว|คำใบ้|ไม่มีแพ้/.test(howto), 'intro how-to has no star, hint or no-lose line');
  assert.equal(await page.locator('[data-testid="rc-accept"]').innerText(), 'เริ่มเล่น');
  await titleClear();
  await shot('intro');
  if (name === '412x915' && SHOTS) await page.screenshot({ path: join(SHOTS, '01-first-howto.png') });
  await page.locator('[data-testid="rc-accept"]').click();
  await page.locator('[data-testid="rc-stage"][data-phase="play"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="rc-item"][data-where="near"]').count(), 4);
  assert.match(await page.locator('[data-testid="rc-status"]').innerText(), /ขนแล้ว 0\/4[\s\S]*บนเรือ 0\/2[\s\S]*รอบ 0/);
  await noOverflow('play');
  await shot('play-start');
  await riverLabel('play-start (boat on this bank)');

  // Overload: three on a boat for two will not leave, and costs no trip
  for (const id of ['basket', 'pot', 'box']) await item(id).click();
  await crossBtn.click();
  await page.waitForTimeout(150);
  assert.equal(await trips(), 0, 'no trip on overload');
  assert.match(await page.locator('[data-testid="rc-msg"]').innerText(), /รับได้แค่ 2 ชิ้น/);
  await shot('overload');
  await page.locator('[data-testid="rc-boat-item"][data-item="box"]').click();
  // no hint on this run: a best-trip clear should be 3 stars
  await sail();
  assert.equal(await stage.getAttribute('data-side'), 'far');
  assert.equal(await page.locator('[data-testid="rc-item"][data-where="far"]').count(), 2, 'cargo landed');
  await riverLabel('boat on the far bank');
  await shot('crossed');
  await sail(); // row back empty
  await item('box').click();
  await item('umbrella').click();
  await crossBtn.click();
  await page.locator('[data-testid="rc-stage"][data-phase="reveal"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="rc-stars"] .on').count(), 3, '3 trips, no hint -> 3 stars');
  assert.match(await page.locator('[data-testid="rc-result"]').innerText(), /ใช้ 3 รอบ \(น้อยสุด 3 รอบ\)/);
  assert.equal(await page.locator('[data-testid="lab-meta"]').count(), 0);
  assert.match(await page.locator('[data-testid="rc-result"]').innerText(), /ได้ 3 ดาว · ใช้ 3 รอบ/);
  await noOverflow('reveal');
  await shot('win');
  if (name === '412x915' && SHOTS) await page.screenshot({ path: join(SHOTS, 'result-3star.png') });

  // First clear once, then retry level 1 for a no-hint 5-trip (1 star under the GDP table)
  await page.locator('[data-testid="rc-retry"]').click();
  await page.locator('[data-testid="first-clear-page"]').waitFor({ timeout: 5000 });
  const saved = await page.evaluate(() => localStorage.getItem('nesg.player.v1'));
  assert.ok(saved.includes('first-clear:river-crossing'), 'first clear saved');
  await shot('first-clear');
  await page.locator('[data-testid="first-clear-continue"]').click();
  await page.locator('[data-testid="rc-stage"][data-phase="play"][data-level="l1"]').waitFor({ timeout: 5000 });
  await item('basket').click();
  await sail();
  await sail(); // one wasted round trip, then finish in 3 more = 5
  await item('pot').click();
  await item('box').click();
  await sail();
  await sail();
  await item('umbrella').click();
  await crossBtn.click();
  await page.locator('[data-testid="rc-stage"][data-phase="reveal"]').waitFor({ timeout: 5000 });
  assert.equal(await trips(), 5, 'level 1 slower clear is 5 trips');
  assert.equal(await page.locator('[data-testid="rc-stars"] .on').count(), 1, '5 trips, no hint -> 1 star');
  await noOverflow('l1-1star');
  await shot('l1-1star');
  if (name === '412x915' && SHOTS) await page.screenshot({ path: join(SHOTS, 'result-1star.png') });

  // 4 rounds is 2 stars; a real clear always ends on an odd trip, so preview the result UI
  await page.evaluate(() => window.__rcPreviewResult(4));
  await page.locator('[data-testid="rc-stage"][data-phase="reveal"]').waitFor({ timeout: 3000 });
  assert.equal(await page.locator('[data-testid="rc-stars"] .on').count(), 2, '4 trips -> 2 stars');
  assert.match(await page.locator('[data-testid="rc-result"]').innerText(), /ได้ 2 ดาว · ใช้ 4 รอบ/);
  await noOverflow('l1-2star');
  await shot('l1-2star');
  if (name === '412x915' && SHOTS) await page.screenshot({ path: join(SHOTS, 'result-2star.png') });

  // hinted best-trip clear on L1 is still 3 stars
  await page.locator('[data-testid="rc-retry"]').click();
  await page.locator('[data-testid="rc-stage"][data-phase="play"][data-level="l1"]').waitFor({ timeout: 5000 });
  await playByHints();
  await page.locator('[data-testid="rc-stage"][data-phase="reveal"]').waitFor({ timeout: 5000 });
  assert.equal(await trips(), 3, 'hinted L1 still 3 trips');
  assert.equal(await page.locator('[data-testid="rc-stars"] .on').count(), 3, 'hinted 3-trip clear stays 3 stars');
  await shot('l1-hint-3star');

  // Next: level 2 has the same rules, so the how-to is skipped and play starts immediately
  await page.locator('[data-testid="rc-again"]').click();
  await page.locator('[data-testid="rc-stage"][data-phase="play"][data-level="l2"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="rc-intro"]').count(), 0, 'l2 skips the how-to card');
  await shot('l2-skip-play');
  if (name === '412x915' && SHOTS) await page.screenshot({ path: join(SHOTS, '02-skipped-level.png') });
  await item('basket').click();
  await sail();
  await sail();
  assert.equal(await trips(), 2);
  await page.locator('[data-testid="rc-restart"]').click();
  assert.equal(await trips(), 0, 'restart resets trips');
  assert.equal(await page.locator('[data-testid="rc-item"][data-where="near"]').count(), 5);
  await playByHints();
  await page.locator('[data-testid="rc-stage"][data-phase="reveal"]').waitFor({ timeout: 5000 });
  assert.equal(await trips(), 5, 'level 2 best is 5 trips');
  assert.equal(await page.locator('[data-testid="rc-stars"] .on').count(), 1, 'L2 par is 5 trips -> 1 star (hints do not change that)');
  assert.match(await page.locator('[data-testid="rc-result"]').innerText(), /ได้ 1 ดาว/);
  await noOverflow('level2-hint-win');
  await shot('level2-hint-win');
  if (name === '412x915') {
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'result-l2-1star.png') });
  }

  // Level 3 adds new rules (capacity 3 + weight cap): show only those, then play
  await page.locator('[data-testid="rc-again"]').click();
  const newCard = page.locator('[data-testid="mg-howto"][data-kind="new"]');
  await newCard.waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="rc-stage"]').getAttribute('data-phase'), 'intro');
  assert.equal(await page.locator('[data-testid="rc-stage"]').getAttribute('data-level'), 'l3');
  const newText = await page.locator('[data-testid="rc-howto"]').innerText();
  assert.match(newText, /กติกาใหม่|เรือรับได้ 3 ชิ้น/);
  assert.match(newText, /น้ำหนักรวมบนเรือไม่เกิน 4/);
  assert.match(newText, /ตัวเลขบนของคือน้ำหนัก/);
  assert.ok(!/พาของทั้งหมดข้ามแม่น้ำ/.test(newText), 'new-rule card omits already-seen rules');
  await shot('l3-new-rules');
  if (name === '412x915' && SHOTS) await page.screenshot({ path: join(SHOTS, '03-new-rules.png') });
  await page.locator('[data-testid="rc-accept"]').click();
  await page.locator('[data-testid="rc-stage"][data-phase="play"][data-level="l3"]').waitFor({ timeout: 5000 });
  await page.waitForTimeout(200);
  // Reopen the full how-to from the header
  await page.locator('[data-testid="rc-howto-btn"]').click();
  await page.locator('[data-testid="mg-howto-overlay"]').waitFor({ timeout: 3000 });
  const full = await page.locator('[data-testid="mg-howto-overlay"] [data-testid="mg-howto-list"]').innerText();
  assert.match(full, /พาของทั้งหมดข้ามแม่น้ำด้วยเรือ/);
  assert.match(full, /น้ำหนักรวมบนเรือไม่เกิน 4/);
  await shot('l3-reopen-full');
  if (name === '412x915' && SHOTS) await page.screenshot({ path: join(SHOTS, '04-reopened-full.png') });
  await page.locator('[data-testid="mg-howto-close"]').click();
  await page.locator('[data-testid="mg-howto-overlay"]').waitFor({ state: 'detached', timeout: 3000 });
  assert.equal(await stage.getAttribute('data-weight-cap'), '4');
  assert.equal(await page.locator('[data-testid="rc-weight"]').count(), 6, 'every item shows its weight');
  assert.match(await page.locator('[data-testid="rc-status-weight"]').innerText(), /น้ำหนัก 0\/4/);
  await item('pot').click();
  await item('basket').click();
  assert.match(await page.locator('[data-testid="rc-status-weight"]').innerText(), /น้ำหนัก 5\/4/);
  await crossBtn.click();
  await page.waitForTimeout(150);
  assert.equal(await trips(), 0, 'no trip when over weight');
  assert.match(await page.locator('[data-testid="rc-msg"]').innerText(), /น้ำหนักได้แค่ 4/);
  await noOverflow('weight-overload');
  await riverLabel('level 3');
  await shot('weight-overload');
  if (name === '412x915') {
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'l3-weight-overload.png') });
  }

  // L4 has the same rules as L3 (skip). L5 changes capacity back to 2 and tightens the weight cap.
  await page.evaluate(() => window.__rcPreviewResult(5));
  await page.locator('[data-testid="rc-stage"][data-phase="reveal"]').waitFor({ timeout: 3000 });
  await page.locator('[data-testid="rc-again"]').click();
  await page.locator('[data-testid="rc-stage"][data-phase="play"][data-level="l4"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="rc-intro"]').count(), 0, 'l4 skips the how-to card');
  await page.evaluate(() => window.__rcPreviewResult(7));
  await page.locator('[data-testid="rc-stage"][data-phase="reveal"]').waitFor({ timeout: 3000 });
  await page.locator('[data-testid="rc-again"]').click();
  const l5Card = page.locator('[data-testid="mg-howto"][data-kind="new"]');
  await l5Card.waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="rc-stage"]').getAttribute('data-level'), 'l5');
  const l5Text = await page.locator('[data-testid="rc-howto"]').innerText();
  assert.match(l5Text, /น้ำหนักรวมบนเรือไม่เกิน 3/);
  assert.match(l5Text, /เรือรับได้ 2 ชิ้น/);
  assert.match(l5Text, /เปลี่ยนจากด่านก่อน/);
  assert.equal(await page.locator('[data-testid="mg-howto-rule"][data-rule="weight-cap-3"]').getAttribute('data-tone'), 'new');
  assert.equal(await page.locator('[data-testid="mg-howto-rule"][data-rule="boat-capacity-2"]').getAttribute('data-tone'), 'changed');
  await shot('l5-changed');
  if (name === '412x915' && SHOTS) await page.screenshot({ path: join(SHOTS, '05-l5-changed.png') });

  // L5 how-to dialog covers the status-bar back control.
  await page.locator('[data-testid="mg-howto-later"]').click();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('[data-testid="first-clear-page"]').count(), 0, 'page only once');
  await page.locator('[data-testid="room-theme-btn"]').waitFor({ timeout: 8000 });
  assert.equal(await page.locator('.pgrid').count(), 0, 'back from a room entry returns to the room, not the practice list');
  assert.deepEqual(errors, [], 'no page errors');
  console.log(`ok ${name}: lab entry, overload, no-hint 3-star, 5-trip 1-star, 4-trip 2-star preview, hinted 3-star, first clear once, restart, L2 par 1-star, L3 weight overload`);
  await ctx.close();
}

await run('412x915', 412, 915, true);
await run('1280x800', 1280, 800, false);
await browser.close();
console.log('ok riverCrossing e2e');
