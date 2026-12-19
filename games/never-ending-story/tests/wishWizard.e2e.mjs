// Make a wish wizard: write (+ photo) -> tag pins -> review -> send, at 412x915 and 1280x800. The API is mocked.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4173/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-wish-wizard node tests/wishWizard.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const FAKE_BEARER = 'e2e-fake-bearer-not-real';
const SIZES = [
  { name: 'mobile', width: 412, height: 915, dsf: 2 },
  { name: 'desktop', width: 1280, height: 800, dsf: 1 },
].filter((s) => !process.env.ONLY || s.name === process.env.ONLY);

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

/** A real RGB PNG (gradient) so the file picker path has something to decode. */
function gradientPng(w, h) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), 8 + data.length);
    return out;
  };
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = (x * 255) / w; raw[o + 1] = (y * 255) / h; raw[o + 2] = 160; }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function open(size) {
  const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.dsf, hasTouch: size.name === 'mobile' });
  const page = await ctx.newPage();
  const seen = { wishes: [] };
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/api/health')) return json(200, { ok: true });
    if (url.pathname.endsWith('/api/god/me')) return json(200, { ok: true, role: 'super_god', via: 'password', actions: ['god_pet:use', 'admin:access', 'inspect:use', 'wishes:read', 'wishes:create'] });
    if (url.pathname.endsWith('/api/players/me')) return json(200, { ok: true, playerId: 'e2e-wish-god-0001', role: 'super_god' });
    if (url.pathname.endsWith('/api/god/wishes') && route.request().method() === 'GET') return json(200, { ok: true, wishes: [], total: 0, page: 1, pageSize: 20, count: 0, unread: false, since: null });
    if (url.pathname.endsWith('/api/wishes') && route.request().method() === 'POST') {
      seen.wishes.push(route.request().postDataJSON());
      return json(200, { ok: true, wish: { id: 'WizardE2eWish000001', createdAt: '2026-12-06T03:00:00.000Z', dayBangkok: '2026-12-06', text: 'x', inspectUrl: null, screenshotUrl: null } });
    }
    return route.abort();
  });
  await page.addInitScript(([s, token]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerToken.v1', token);
    localStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId: 'e2e-wish-god-0001', nickname: null }));
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.78, y: 0.62 }));
    sessionStorage.setItem('seeded', '1');
  }, [seed, FAKE_BEARER]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(600);
  return { ctx, page, seen };
}

/** Make a wish from the menu: the screen is captured and the request opens with that photo. */
async function openCaptured(page) {
  await page.locator('[data-testid="god-float"]').click();
  await page.locator('[data-testid="god-float-menu"]').waitFor();
  await page.locator('[data-testid="god-float-wish"]').click();
  await page.locator('[data-testid="wish-sheet"]').waitFor({ timeout: 20000 });
}

/** The same, then drop the captured photo and the saved draft so a test can start from a blank request. */
async function openSheet(page) {
  await openCaptured(page);
  await page.locator('[data-testid="wish-draft-discard"]').click();
  assert.equal(await page.locator('[data-testid="wish-photo"]').count(), 0, 'discard leaves a blank request');
  assert.equal(await page.evaluate(() => localStorage.getItem('nesg.wishDraft.v1')), null, 'and no saved draft');
}

const stepState = async (page, n) => page.locator(`[data-testid="wish-step-${n}"]`).getAttribute('data-state');
const sheetStep = (page) => page.locator('[data-testid="wish-sheet"]').getAttribute('data-step');
async function fillWish(page, title, text) {
  await page.locator('[data-testid="wish-subject-input"]').fill(title);
  if (text != null) await page.locator('[data-testid="wish-text"]').fill(text);
}

async function shot(page, size, name) {
  if (!SHOTS) return;
  await page.waitForTimeout(350);
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}-${size.name}.png`), type: 'png' });
}

async function noOverflow(page, label) {
  const m = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="wish-sheet"]');
    const r = el.getBoundingClientRect();
    const foot = document.querySelector('[data-testid="wish-nav"]')?.getBoundingClientRect();
    return { sw: el.scrollWidth, cw: el.clientWidth, footBottom: foot?.bottom ?? 0, footRight: foot?.right ?? 0, sheetBottom: r.bottom, sheetRight: r.right, vh: window.innerHeight };
  });
  assert.ok(m.sw <= m.cw + 1, `${label}: no horizontal overflow (${m.sw} > ${m.cw})`);
  assert.ok(m.footBottom <= m.vh + 1 && m.footBottom <= m.sheetBottom + 1, `${label}: footer buttons stay on screen`);
  assert.ok(m.footRight <= m.sheetRight + 1, `${label}: footer stays inside the sheet`);
}

for (const size of SIZES) {
  // A. Step 1 layout, then the no-photo path: write -> review (step 2 skipped) -> send.
  {
    const { ctx, page, seen } = await open(size);
    await openSheet(page);
    assert.equal(await sheetStep(page), 'write');
    const ta = page.locator('[data-testid="wish-text"]');
    assert.equal(await ta.getAttribute('placeholder'), 'เขียนคำขอของคุณ', 'new placeholder');
    assert.ok(!(await page.locator('[data-testid="wish-sheet"]').innerText()).includes('บันทึกสำหรับทั้งภาพ'), 'old label is gone');
    const taBox = await ta.boundingBox();
    assert.ok(taBox.height >= 70 && taBox.height <= 130, `text box is about 4 lines (${taBox.height}px)`);
    const attach = page.locator('[data-testid="wish-add-image"]');
    const atBox = await attach.boundingBox();
    assert.ok(atBox.y > taBox.y + taBox.height - 1, 'attach button sits below the text box');
    assert.ok((await attach.innerText()).trim().length > 0, 'attach button has a visible label');
    // close button is rightmost in the header
    const closeBox = await page.locator('[data-testid="wish-cancel"]').boundingBox();
    const titleBox = await page.locator('[data-testid="wish-title"]').boundingBox();
    const sheetBox = await page.locator('[data-testid="wish-sheet"]').boundingBox();
    assert.ok(closeBox.x > titleBox.x, 'close is right of the title');
    assert.ok(Math.abs(closeBox.x + closeBox.width - (sheetBox.x + sheetBox.width)) < 24, 'close hugs the right edge');
    // indicator: 1 current, 2 skipped (no photo), 3 todo
    assert.equal(await page.locator('[data-testid="wish-steps"] li').count(), 3);
    assert.deepEqual([await stepState(page, 1), await stepState(page, 2), await stepState(page, 3)], ['current', 'skipped', 'todo']);
    assert.equal(await page.locator('[data-testid="wish-back"]').count(), 0, 'no Back on step 1');
    assert.equal(await page.locator('[data-testid="wish-next"]').isDisabled(), true, 'Next needs a title');
    await shot(page, size, 'step1-blank');
    await ta.fill('อยากให้ปุ่มกลับบ้านใหญ่ขึ้น');
    assert.equal(await page.locator('[data-testid="wish-next"]').isDisabled(), true, 'a description alone does not enable Next');
    await fillWish(page, 'ปุ่มกลับบ้าน', 'อยากให้ปุ่มกลับบ้านใหญ่ขึ้น');
    assert.equal(await page.locator('[data-testid="wish-subject-input-count"]').innerText(), `${'ปุ่มกลับบ้าน'.length}/60`);
    assert.equal(await page.locator('[data-testid="wish-next"]').isDisabled(), false);
    await noOverflow(page, `${size.name} step1`);
    await page.locator('[data-testid="wish-next"]').click();
    assert.equal(await sheetStep(page), 'review', 'no photo: Next skips the tag step');
    assert.deepEqual([await stepState(page, 1), await stepState(page, 2), await stepState(page, 3)], ['done', 'skipped', 'current']);
    assert.equal(await page.locator('[data-testid="wish-review-text"]').innerText(), 'อยากให้ปุ่มกลับบ้านใหญ่ขึ้น');
    assert.equal(await page.locator('[data-testid="wish-review-edit-photos"]').count(), 0, 'no photo section');
    await page.locator('[data-testid="wish-back"]').click();
    assert.equal(await sheetStep(page), 'write', 'Back from review with no photo returns to step 1');
    assert.equal(await ta.inputValue(), 'อยากให้ปุ่มกลับบ้านใหญ่ขึ้น', 'text kept');
    await page.locator('[data-testid="wish-next"]').click();
    await page.locator('[data-testid="wish-send"]').click();
    await page.locator('[data-testid="wish-sent"]').waitFor({ timeout: 5000 });
    assert.equal(seen.wishes.length, 1);
    assert.equal(seen.wishes[0].text, 'อยากให้ปุ่มกลับบ้านใหญ่ขึ้น');
    assert.equal(seen.wishes[0].wishTitle, 'ปุ่มกลับบ้าน');
    assert.deepEqual(seen.wishes[0].screenshots, []);
    assert.deepEqual(seen.wishes[0].state.wishMedia, { shotCount: 0, pins: [], strokes: [] });
    await page.locator('[data-testid="wish-done"]').click();
    await ctx.close();
  }

  // B. Photo path: attach by capture, tag two pins (one removed, one empty dropped), review, send.
  {
    const { ctx, page, seen } = await open(size);
    await openSheet(page);
    await fillWish(page, 'ปุ่มเล็ก', 'ปุ่มนี้เล็กไป');
    await page.locator('[data-testid="wish-add-image"]').click();
    await page.locator('[data-testid="wish-attach-options"]').waitFor();
    await page.locator('[data-testid="wish-attach-capture"]').click();
    await page.locator('[data-testid="god-float-capture"]').waitFor({ timeout: 10000 });
    await page.locator('[data-testid="god-float-capture"]').click();
    await page.locator('[data-testid="wish-photos"]').waitFor({ timeout: 15000 });
    assert.equal(await sheetStep(page), 'write', 'back on step 1 after the capture');
    assert.equal(await page.locator('[data-testid="wish-text"]').inputValue(), 'ปุ่มนี้เล็กไป', 'text survives the capture');
    assert.equal(await page.locator('[data-testid="wish-photo"]').count(), 1);
    assert.deepEqual([await stepState(page, 1), await stepState(page, 2), await stepState(page, 3)], ['current', 'todo', 'todo'], 'tag step is no longer skipped');
    await shot(page, size, 'step1-write');
    await page.locator('[data-testid="wish-next"]').click();
    assert.equal(await sheetStep(page), 'tag');
    const img = page.locator('[data-testid="wish-thumb"]');
    await img.waitFor();
    const src = await img.getAttribute('src');
    assert.match(src, /^data:image\/jpeg;base64,/);
    assert.equal(await page.locator('[data-testid="wish-pin"]').count(), 0);
    await page.waitForFunction(() => { const i = document.querySelector('[data-testid="wish-thumb"]'); return i && i.complete && i.naturalWidth > 0; });
    await shot(page, size, 'step2-tag-empty');
    const ib = await img.boundingBox();
    const tap = async (fx, fy) => page.mouse.click(ib.x + ib.width * fx, ib.y + ib.height * fy);
    // pin 1 with a note
    await tap(0.3, 0.3);
    await page.locator('[data-testid="wish-pin-comment"]').waitFor();
    await page.locator('[data-testid="wish-pin-comment"]').fill('ใหญ่ขึ้น');
    await page.locator('[data-testid="wish-pin-done"]').click();
    assert.equal(await page.locator('[data-testid="wish-pin"]').count(), 1);
    // pin 2 is removed
    await tap(0.7, 0.4);
    await page.locator('[data-testid="wish-pin-comment"]').fill('ลบทิ้ง');
    assert.equal(await page.locator('[data-testid="wish-pin"]').count(), 2);
    await shot(page, size, 'step2-tag-note');
    await page.locator('[data-testid="wish-pin-remove"]').click();
    assert.equal(await page.locator('[data-testid="wish-pin"]').count(), 1, 'pin removed');
    // pin 2 again, kept
    await tap(0.6, 0.7);
    await page.locator('[data-testid="wish-pin-comment"]').fill('สีเข้มกว่านี้');
    await page.locator('[data-testid="wish-pin-done"]').click();
    assert.deepEqual(await page.locator('[data-testid="wish-pin"]').allInnerTexts(), ['1', '2']);
    await shot(page, size, 'step2-tag');
    // pin 3 stays empty and is dropped when leaving the step
    await tap(0.5, 0.15);
    await page.locator('[data-testid="wish-pin-comment"]').waitFor();
    assert.equal(await page.locator('[data-testid="wish-pin"]').count(), 3);
    await noOverflow(page, `${size.name} step2`);
    await page.locator('[data-testid="wish-back"]').click();
    assert.equal(await sheetStep(page), 'write');
    await page.locator('[data-testid="wish-next"]').click();
    assert.equal(await page.locator('[data-testid="wish-pin"]').count(), 2, 'pins with notes persist, the empty one is gone');
    await page.locator('[data-testid="wish-next"]').click();
    assert.equal(await sheetStep(page), 'review');
    assert.deepEqual([await stepState(page, 1), await stepState(page, 2), await stepState(page, 3)], ['done', 'done', 'current']);
    assert.equal(await page.locator('[data-testid="wish-review-text"]').innerText(), 'ปุ่มนี้เล็กไป');
    assert.equal(await page.locator('[data-testid="wish-review-photo"]').count(), 1);
    assert.equal(await page.locator('[data-testid="wish-review-pin"]').count(), 2);
    const notes = await page.locator('[data-testid="wish-review-pin"]').allInnerTexts();
    assert.ok(notes[0].includes('ใหญ่ขึ้น') && notes[1].includes('สีเข้มกว่านี้'));
    await noOverflow(page, `${size.name} step3`);
    await shot(page, size, 'step3-review');
    // edit shortcut goes back to the tag step
    await page.locator('[data-testid="wish-review-edit-photos"]').click();
    assert.equal(await sheetStep(page), 'tag');
    await page.locator('[data-testid="wish-next"]').click();
    await page.locator('[data-testid="wish-send"]').click();
    await page.locator('[data-testid="wish-sent"]').waitFor({ timeout: 5000 });
    assert.equal(seen.wishes.length, 1);
    const body = seen.wishes[0];
    assert.equal(body.text, 'ปุ่มนี้เล็กไป\n\n[1] ใหญ่ขึ้น\n\n[2] สีเข้มกว่านี้', 'pin notes are numbered one after another');
    assert.equal(body.wishTitle, 'ปุ่มเล็ก');
    assert.equal(body.screenshots.length, 1);
    assert.equal(body.screenshots[0], src, 'the tagged image is the one sent');
    assert.equal(body.state.wishMedia.shotCount, 1);
    assert.deepEqual(body.state.wishMedia.pins.map((p) => [p.shot, p.comment]), [[0, 'ใหญ่ขึ้น'], [0, 'สีเข้มกว่านี้']]);
    assert.ok(body.state.wishMedia.pins.every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1));
    assert.ok(!JSON.stringify(body).includes(FAKE_BEARER), 'player token never leaves the device in a wish');
    assert.equal(await sheetStep(page), 'sent');
    await shot(page, size, 'step4-sent');
    await ctx.close();
  }

  // C. Photo from the device, removing it, and the close button.
  {
    const { ctx, page } = await open(size);
    await openSheet(page);
    await page.locator('[data-testid="wish-add-image"]').click();
    await page.locator('[data-testid="wish-file"]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: gradientPng(640, 960) });
    await page.locator('[data-testid="wish-photo"]').waitFor({ timeout: 10000 });
    const jpg = await page.locator('[data-testid="wish-photo"]').getAttribute('src');
    assert.match(jpg, /^data:image\/jpeg;base64,/);
    assert.ok(Math.floor((jpg.length * 3) / 4) <= 150_000, 'picked photo is shrunk to the wish limit');
    await page.locator('[data-testid="wish-file"]').setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
    await page.locator('[data-testid="wish-photo-error"]').waitFor({ timeout: 10000 });
    assert.equal(await page.locator('[data-testid="wish-photo"]').count(), 1, 'a bad file adds nothing');
    await page.locator('[data-testid="wish-photo-remove"]').click();
    assert.equal(await page.locator('[data-testid="wish-photo"]').count(), 0);
    assert.equal(await stepState(page, 2), 'skipped', 'removing the last photo skips the tag step again');
    await page.locator('[data-testid="wish-cancel"]').click();
    assert.equal(await page.locator('[data-testid="wish-sheet"]').count(), 0, 'close leaves the wizard');
    await ctx.close();
  }
  // D. Make a wish captures the screen and lands on the request; the draft survives leaving and a reload and clears on send.
  {
    const { ctx, page, seen } = await open(size);
    await openCaptured(page);
    assert.equal(await sheetStep(page), 'write', 'the request opens on the write step');
    assert.equal(await page.locator('[data-testid="wish-photo"]').count(), 1, 'with the captured screen attached');
    assert.equal(await page.locator('[data-testid="wish-list"]').count(), 0, 'no list in between');
    const pageW = await page.evaluate(() => window.innerWidth);
    const sheetBox = await page.locator('[data-testid="wish-sheet"]').boundingBox();
    if (size.name === 'mobile') assert.ok(sheetBox.width >= pageW - 1, 'the request fills the full width');
    const paperBox = await page.locator('[data-testid="wish-note"]').boundingBox();
    assert.ok(paperBox.width >= sheetBox.width - 28, `the text card is nearly full width (${paperBox.width} of ${sheetBox.width})`);
    const fontPx = await page.locator('[data-testid="wish-text"]').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    assert.ok(fontPx >= 18, `the wish text is large (${fontPx}px)`);
    await shot(page, size, 'composer-write-captured');
    await fillWish(page, 'ร่างค้าง', 'ร่างที่ยังเขียนไม่จบ');
    await page.waitForTimeout(700);
    const saved = await page.evaluate(() => localStorage.getItem('nesg.wishDraft.v1'));
    assert.ok(saved && saved.includes('ร่างที่ยังเขียนไม่จบ'), 'the draft is saved to localStorage while writing');
    assert.ok(!saved.includes(FAKE_BEARER), 'the draft holds no token');
    // leave: × goes to the list, the list button reopens the same draft
    await page.locator('[data-testid="wish-cancel"]').click();
    await page.locator('[data-testid="wish-list"]').waitFor();
    await page.locator('[data-testid="wish-list-make"]').click();
    await page.locator('[data-testid="wish-sheet"]').waitFor();
    assert.equal(await page.locator('[data-testid="wish-subject-input"]').inputValue(), 'ร่างค้าง', 'the title is back after leaving');
    assert.equal(await page.locator('[data-testid="wish-text"]').inputValue(), 'ร่างที่ยังเขียนไม่จบ', 'the draft is back after leaving');
    assert.equal(await page.locator('[data-testid="wish-photo"]').count(), 1);
    // reload: Make a wish adds a fresh capture to the saved draft
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
    await page.waitForTimeout(600);
    await openCaptured(page);
    assert.equal(await page.locator('[data-testid="wish-subject-input"]').inputValue(), 'ร่างค้าง', 'the title survives a reload');
    assert.equal(await page.locator('[data-testid="wish-text"]').inputValue(), 'ร่างที่ยังเขียนไม่จบ', 'the draft survives a reload');
    assert.equal(await page.locator('[data-testid="wish-photo"]').count(), 2, 'the new capture joins the saved photo');
    await shot(page, size, 'composer-draft-restored');
    // send clears it
    await page.locator('[data-testid="wish-next"]').click();
    await page.locator('[data-testid="wish-next"]').click();
    await page.locator('[data-testid="wish-send"]').click();
    await page.locator('[data-testid="wish-sent"]').waitFor({ timeout: 5000 });
    assert.equal(seen.wishes.length, 1);
    assert.equal(await page.evaluate(() => localStorage.getItem('nesg.wishDraft.v1')), null, 'a sent wish clears the draft');
    assert.equal(await page.locator('[data-testid="wish-sent-link"]').count(), 0, 'no inspect link on the sent page');
    await shot(page, size, 'composer-sent');
    await page.locator('[data-testid="wish-done"]').click();
    await page.locator('[data-testid="wish-list"]').waitFor();
    await page.locator('[data-testid="wish-list-make"]').click();
    await page.locator('[data-testid="wish-sheet"]').waitFor();
    assert.equal(await page.locator('[data-testid="wish-subject-input"]').inputValue(), '', 'the next request starts blank');
    assert.equal(await page.locator('[data-testid="wish-text"]').inputValue(), '', 'the next description starts blank');
    assert.equal(await page.locator('[data-testid="wish-photo"]').count(), 0);
    // discard removes the draft
    await page.locator('[data-testid="wish-text"]').fill('ทิ้งแน่');
    await page.waitForTimeout(600);
    assert.ok(await page.evaluate(() => localStorage.getItem('nesg.wishDraft.v1')));
    await page.locator('[data-testid="wish-draft-discard"]').click();
    assert.equal(await page.locator('[data-testid="wish-text"]').inputValue(), '');
    assert.equal(await page.evaluate(() => localStorage.getItem('nesg.wishDraft.v1')), null, 'discard clears the saved draft');
    await ctx.close();
  }

  // E. Tag step: pen and Clear, pin numbers run on across photos, strokes are burned into the sent image.
  {
    const { ctx, page, seen } = await open(size);
    await openSheet(page);
    await fillWish(page, 'ปากกา', 'ปากกากับหมุด');
    await page.locator('[data-testid="wish-file"]').setInputFiles([
      { name: 'a.png', mimeType: 'image/png', buffer: gradientPng(640, 960) },
      { name: 'b.png', mimeType: 'image/png', buffer: gradientPng(640, 960) },
    ]);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="wish-photo"]').length === 2, null, { timeout: 10000 });
    await shot(page, size, 'composer-write-photos');
    await page.locator('[data-testid="wish-next"]').click();
    assert.equal(await sheetStep(page), 'tag');
    const original = await page.locator('[data-testid="wish-thumb"]').getAttribute('src');
    assert.equal(await page.locator('[data-testid="wish-tool-pin"]').getAttribute('aria-pressed'), 'true', 'pins are the default tool');
    assert.equal(await page.locator('[data-testid="wish-tool-pen"]').count(), 1, 'the pen is there');
    assert.equal(await page.locator('[data-testid="wish-clear"]').isDisabled(), true, 'Clear is off while nothing is marked');
    await shot(page, size, 'composer-tag-tools');
    const dots = page.locator('[data-testid="wish-dot"]');
    await dots.first().click();
    await page.locator('[data-testid="wish-thumb"]').waitFor();
    await page.waitForFunction(() => { const i = document.querySelector('[data-testid="wish-thumb"]'); return i && i.complete && i.naturalWidth > 0; });
    const img = page.locator('[data-testid="wish-thumb"]');
    // pen: drag a stroke across photo 1
    await page.locator('[data-testid="wish-tool-pen"]').click();
    await page.waitForTimeout(150);
    const ib = await img.boundingBox();
    assert.equal(await page.locator('[data-testid="wish-tool-pen"]').getAttribute('aria-pressed'), 'true');
    await page.mouse.move(ib.x + ib.width * 0.2, ib.y + ib.height * 0.2);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(ib.x + ib.width * (0.2 + i * 0.05), ib.y + ib.height * (0.2 + i * 0.03), { steps: 2 });
    await page.mouse.up();
    assert.equal(await page.locator('[data-testid="wish-stroke"]').count(), 1, 'a drag with the pen draws one stroke');
    assert.equal(await page.locator('[data-testid="wish-pin"]').count(), 0, 'and drops no pin');
    assert.equal(await page.locator('[data-testid="wish-dot"].wz-dot-on').count(), 1);
    assert.equal(await dots.first().getAttribute('class').then((c) => c.includes('wz-dot-on')), true, 'the drag did not swipe to another photo');
    assert.equal(await page.locator('[data-testid="wish-clear"]').isDisabled(), false, 'Clear is on once something is drawn');
    await shot(page, size, 'composer-tag-pen');
    // pin on photo 1 → number 1
    await page.locator('[data-testid="wish-tool-pin"]').click();
    await page.waitForTimeout(150);
    const ib1 = await img.boundingBox();
    await page.mouse.click(ib1.x + ib1.width * 0.7, ib1.y + ib1.height * 0.8);
    await page.locator('[data-testid="wish-pin-comment"]').fill('ตรงนี้');
    await page.locator('[data-testid="wish-pin-done"]').click();
    assert.deepEqual(await page.locator('[data-testid="wish-pin"]').allInnerTexts(), ['1']);
    // photo 2: its first pin is number 2
    await dots.nth(1).click();
    await page.waitForFunction(() => { const i = document.querySelector('[data-testid="wish-thumb"]'); return i && i.complete && i.naturalWidth > 0; });
    assert.equal(await page.locator('[data-testid="wish-stroke"]').count(), 0, 'photo 2 has no strokes');
    assert.equal(await page.locator('[data-testid="wish-clear"]').isDisabled(), true, 'Clear looks at the current photo only');
    const ib2 = await page.locator('[data-testid="wish-thumb"]').boundingBox();
    await page.mouse.click(ib2.x + ib2.width * 0.4, ib2.y + ib2.height * 0.4);
    await page.locator('[data-testid="wish-pin-comment"]').fill('อีกรูป');
    await page.locator('[data-testid="wish-pin-done"]').click();
    assert.deepEqual(await page.locator('[data-testid="wish-pin"]').allInnerTexts(), ['2'], 'pin numbers run on across photos');
    // Clear on photo 2 removes its pin and leaves photo 1 alone
    await page.locator('[data-testid="wish-clear"]').click();
    assert.equal(await page.locator('[data-testid="wish-pin"]').count(), 0, 'Clear removes the pins of this photo');
    await dots.first().click();
    assert.equal(await page.locator('[data-testid="wish-pin"]').count(), 1, 'photo 1 keeps its pin');
    assert.equal(await page.locator('[data-testid="wish-stroke"]').count(), 1, 'and its stroke');
    await dots.nth(1).click();
    await page.waitForFunction(() => { const i = document.querySelector('[data-testid="wish-thumb"]'); return i && i.complete && i.naturalWidth > 0; });
    const ib3 = await page.locator('[data-testid="wish-thumb"]').boundingBox();
    await page.mouse.click(ib3.x + ib3.width * 0.5, ib3.y + ib3.height * 0.5);
    await page.locator('[data-testid="wish-pin-comment"]').fill('อีกรูปอีกที');
    await page.locator('[data-testid="wish-pin-done"]').click();
    await noOverflow(page, `${size.name} tag with tools`);
    await page.locator('[data-testid="wish-next"]').click();
    assert.equal(await sheetStep(page), 'review');
    assert.equal(await page.locator('[data-testid="wish-review-photo"]').count(), 2);
    assert.ok((await page.locator('.wz-ink polyline').count()) >= 1, 'the review shows the drawn stroke');
    const reviewNotes = await page.locator('[data-testid="wish-review-pin"]').allInnerTexts();
    assert.equal(reviewNotes.length, 2);
    await noOverflow(page, `${size.name} review`);
    await shot(page, size, 'composer-review');
    await page.locator('[data-testid="wish-send"]').click();
    await page.locator('[data-testid="wish-sent"]').waitFor({ timeout: 5000 });
    const body = seen.wishes[0];
    assert.equal(body.text, 'ปากกากับหมุด\n\n[1] (photo 1) ตรงนี้\n\n[2] (photo 2) อีกรูปอีกที');
    assert.equal(body.wishTitle, 'ปากกา');
    assert.equal(body.screenshots.length, 2);
    assert.notEqual(body.screenshots[0], original, 'the pen stroke is burned into the sent image');
    assert.match(body.screenshots[0], /^data:image\/jpeg;base64,/);
    assert.ok(Math.floor((body.screenshots[0].length * 3) / 4) <= 200_000, 'the flattened image stays small');
    assert.equal(body.state.wishMedia.strokes.length, 1);
    assert.equal(body.state.wishMedia.strokes[0].shot, 0);
    assert.ok(body.state.wishMedia.strokes[0].points.length >= 2);
    assert.deepEqual(body.state.wishMedia.pins.map((p) => [p.shot, p.n]), [[0, 1], [1, 2]]);
    await ctx.close();
  }
  console.log(`wish wizard ok at ${size.width}x${size.height}`);
}

await browser.close();
