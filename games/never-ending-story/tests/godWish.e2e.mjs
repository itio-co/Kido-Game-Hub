// God Mode Wish: FAB menu item, screenshot + state capture, the sheet, send, and the failure paths.
// The API is mocked; nothing reaches a server. Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4173/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-wish-shots node tests/godWish.e2e.mjs
// Optional VIEW_W / VIEW_H / DSF set the phone size (default 390x844 at 2x).
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const FAKE_BEARER = 'e2e-fake-bearer-not-real';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const LIST = [
  {
    id: 'WishNew000000000001', createdAt: '2026-11-28T01:23:00.000Z', createdMs: Date.parse('2026-11-28T01:23:00.000Z'),
    dayBangkok: '2026-11-28', text: 'อยากได้ปุ่มกลับบ้านที่ใหญ่ขึ้นตรงนี้', title: 'ห้องของฉัน', screen: 'player-room', appVersion: '0.6.39',
    playerId: 'e2e-wish-god-0001', role: 'god', status: 'new', inspectUrl: 'https://games.itio.space/never/god/snapshot/' + 'b'.repeat(43) + '?t=1.sig',
    screenshotUrl: 'http://127.0.0.1/api/god/wishes/WishNew000000000001/screenshot', readAt: null,
  },
  {
    id: 'WishOld000000000002', createdAt: '2026-11-27T08:00:00.000Z', createdMs: Date.parse('2026-11-27T08:00:00.000Z'),
    dayBangkok: '2026-11-27', text: 'คำขอที่อ่านแล้ว', title: 'ห้องของฉัน', screen: 'player-room', appVersion: '0.6.39',
    playerId: 'e2e-wish-god-0001', role: 'god', status: 'released', inspectUrl: null, screenshotUrl: null, readAt: '2026-11-27T09:00:00.000Z',
  },
];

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

async function shot(page, name) {
  if (!SHOTS) return;
  await page.waitForTimeout(450); // let the slide-in settle
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, name), type: 'png', fullPage: false });
}

async function open({ reply, changeReply = null, breakCapture = false, mine = null, session = true, multi = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: Number(process.env.VIEW_W) || 390, height: Number(process.env.VIEW_H) || 844 }, deviceScaleFactor: Number(process.env.DSF) || 2, hasTouch: true });
  const page = await ctx.newPage();
  const seen = { wishes: [], wishAuth: [], listPages: [], imageFetches: [], changes: [] };
  if (process.env.DEBUG_CONSOLE) page.on('console', (m) => console.log('console', m.type(), m.text().slice(0, 400)));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/api/health')) return json(200, { ok: true }); // the offline breaker (0.8.5) needs a healthy server
    if (url.pathname.endsWith('/api/god/me')) {
      const actions = ['god_pet:use', 'admin:access', 'inspect:use', 'wishes:read', 'wishes:create'];
      if (session) return json(200, { ok: true, role: 'super_god', via: 'password', actions });
      if (mine === 'god' || mine === 'super_god') {
        return json(200, { ok: true, role: mine, via: 'player', playerId: 'e2e-wish-god-0001', actions });
      }
      return json(401, { ok: false, error: 'unauthorized' });
    }
    if (url.pathname.endsWith('/api/players/me')) return json(200, { ok: true, playerId: 'e2e-wish-god-0001', role: mine ?? 'player' });
    if (/\/api\/god\/wishes\/[^/]+\/images\/\d+$/.test(url.pathname) && route.request().method() === 'GET') {
      seen.imageFetches.push(url.pathname);
      seen.wishAuth.push(route.request().headers().authorization ?? null);
      return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    }
    if (url.pathname.endsWith('/screenshot') && url.pathname.includes('/api/god/wishes/') && route.request().method() === 'GET') {
      seen.wishAuth.push(route.request().headers().authorization ?? null);
      return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    }
    if (url.pathname.endsWith('/api/god/wishes') && route.request().method() === 'GET') {
      seen.listPages.push(url.searchParams.get('page') ?? '1');
      seen.wishAuth.push(route.request().headers().authorization ?? null);
      const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
      const total = 21;
      const withImages = (w) => (multi && w.screenshotUrl
        ? { ...w, imageCount: 3, images: [0, 1, 2].map((index) => ({ index, url: index === 0 ? w.screenshotUrl : `http://127.0.0.1/api/god/wishes/${w.id}/images/${index}` })) }
        : w);
      const rows = page === 1 ? LIST.map(withImages) : [{ ...LIST[1], id: 'WishPage2-000000003', text: 'หน้าถัดไป', readAt: null, playerId: 'e2e-wish-god-0001', role: 'god' }];
      return json(200, { ok: true, wishes: rows, total, page, pageSize: 20, count: rows.length, unread: false, since: null });
    }
    const own = /\/api\/god\/wishes\/([A-Za-z0-9_-]+)$/.exec(url.pathname);
    if (own && (route.request().method() === 'PUT' || route.request().method() === 'DELETE')) {
      seen.changes.push({ method: route.request().method(), id: own[1], body: route.request().postDataJSON() });
      return changeReply ? json(changeReply.status, changeReply.body) : json(200, route.request().method() === 'DELETE' ? { ok: true, id: own[1] } : { ok: true, wish: { ...LIST[0], text: 'edited' } });
    }
    if (url.pathname.endsWith('/api/wishes') && route.request().method() === 'POST') {
      seen.wishAuth.push(route.request().headers().authorization ?? null);
      seen.wishes.push(route.request().postDataJSON());
      return reply ? reply(json) : json(200, {
        ok: true,
        wish: {
          id: 'AbCdEfGhIjKlMnOpQr', createdAt: '2026-11-28T01:23:00.000Z', dayBangkok: '2026-11-28', text: 'x',
          inspectUrl: 'https://games.itio.space/never/god/snapshot/' + 'a'.repeat(43) + '?t=1.sig', screenshotUrl: 'https://games.itio.space/never/api/god/wishes/AbCdEfGhIjKlMnOpQr/screenshot',
        },
      });
    }
    return route.abort();
  });
  await page.addInitScript(([s, token, broken]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerToken.v1', token);
    localStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId: 'e2e-wish-god-0001', nickname: null }));
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.78, y: 0.62 }));
    sessionStorage.setItem('seeded', '1');
    if (broken) HTMLCanvasElement.prototype.toDataURL = () => { throw new Error('tainted'); };
  }, [seed, FAKE_BEARER, breakCapture]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(600);
  return { ctx, page, seen };
}

/** Make a wish captures the screen and opens the request; the list is behind its close button. */
async function openList(page) {
  await page.locator('[data-testid="god-float"]').click();
  await page.locator('[data-testid="god-float-menu"]').waitFor();
  await page.locator('[data-testid="god-float-wish"]').click();
  await page.locator('[data-testid="wish-sheet"]').waitFor({ timeout: 20000 });
  await page.locator('[data-testid="wish-cancel"]').click();
  await page.locator('[data-testid="wish-list"]').waitFor({ timeout: 20000 });
}

/** The request from the menu, with the photo it captured and any saved draft dropped, so each test starts blank. */
async function openSheet(page) {
  await page.locator('[data-testid="god-float"]').click();
  await page.locator('[data-testid="god-float-menu"]').waitFor();
  await page.locator('[data-testid="god-float-wish"]').click();
  await page.locator('[data-testid="wish-sheet"]').waitFor({ timeout: 20000 });
  const discard = page.locator('[data-testid="wish-draft-discard"]');
  if ((await discard.count()) > 0) await discard.click();
}

/** Wizard: Next until the Send button of the review step shows. */
async function toReview(page) {
  for (let i = 0; i < 3 && (await page.locator('[data-testid="wish-send"]').count()) === 0; i++) await page.locator('[data-testid="wish-next"]').click();
}
/** Wizard step 1: attach a capture of the game screen. */
async function attachCapture(page) {
  await page.locator('[data-testid="wish-add-image"]').click();
  await page.locator('[data-testid="wish-attach-capture"]').click();
  await page.locator('[data-testid="god-float-capture"]').waitFor({ timeout: 10000 });
  await page.locator('[data-testid="god-float-capture"]').click();
  await page.locator('[data-testid="wish-photo"]').last().waitFor({ timeout: 10000 });
}

// 1. Menu item, blank Post-It first, then + capture, send, confirmation.
{
  const { ctx, page, seen } = await open();
  await page.locator('[data-testid="god-float"]').click();
  const menu = page.locator('[data-testid="god-float-menu"]');
  await menu.waitFor();
  assert.equal(await menu.locator('[data-testid="god-float-admin"], [data-testid="god-float-inspect"], [data-testid="god-float-wish"]').count(), 3, 'Admin, Inspect, Make a wish');
  assert.ok((await page.locator('[data-testid="god-float-wish"]').innerText()).trim().length > 0);
  await shot(page, 'wish-1-menu.png');
  await page.locator('[data-testid="god-float-wish"]').click();
  await page.locator('[data-testid="wish-sheet"]').waitFor({ timeout: 20000 });
  assert.equal(await page.locator('[data-testid="wish-list"]').count(), 0, 'Make a wish goes straight to the request, not the list');
  assert.equal(await page.locator('[data-testid="god-float"]').count(), 1);
  assert.equal((await page.locator('[data-testid="wish-title"]').innerText()).trim(), 'Make a wish');
  assert.equal(await page.locator('[data-testid="wish-photo"]').count(), 1, 'the screen was captured on the way in');
  assert.equal(await page.locator('[data-testid="wish-sheet"]').getAttribute('data-step'), 'write', 'and the request opens on the write step');
  assert.equal(await page.locator('[data-testid="wish-note"]').count(), 1);
  assert.equal(await page.locator('[data-testid="wish-next"]').isDisabled(), true, 'empty text cannot move on');
  await page.locator('[data-testid="wish-text"]').fill('อยากได้ปุ่มกลับบ้านที่ใหญ่ขึ้นตรงนี้');
  assert.equal(await page.locator('[data-testid="wish-next"]').isDisabled(), false);
  const thumb = page.locator('[data-testid="wish-photo"]');
  const src = await thumb.getAttribute('src');
  assert.match(src, /^data:image\/jpeg;base64,/);
  const bytes = Math.floor((src.length * 3) / 4);
  assert.ok(bytes > 3000 && bytes <= 150_000, `screenshot size ${bytes}`);
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(join(SHOTS, 'wish-captured.jpg'), Buffer.from(src.split(',')[1], 'base64'));
  }
  await shot(page, 'wish-2-sheet.png');
  await toReview(page);
  await page.locator('[data-testid="wish-send"]').click();
  await page.locator('[data-testid="wish-sent"]').waitFor({ timeout: 5000 });
  assert.equal(seen.wishes.length, 1);
  const body = seen.wishes[0];
  assert.equal(body.text, 'อยากได้ปุ่มกลับบ้านที่ใหญ่ขึ้นตรงนี้');
  assert.equal(body.screenshots.length, 1);
  assert.match(body.screenshots[0], /^data:image\/jpeg;base64,/);
  assert.equal(body.screenshots[0], src, 'the previewed image is the one sent');
  assert.equal(body.state.page.screen, 'player-room');
  assert.ok(body.state.versions?.app, 'state carries the app version');
  assert.equal(body.appVersion, body.state.versions.app);
  assert.ok(!JSON.stringify(body).includes(FAKE_BEARER), 'player token never leaves the device in a wish');
  assert.equal(await page.locator('[data-testid="wish-sent-id"]').innerText(), 'AbCdEfGh');
  assert.equal(await page.locator('[data-testid="wish-sent-link"]').count(), 0, 'the sent page has no inspect link');
  assert.ok((await page.locator('[data-testid="wish-sent"]').innerText()).includes('28'), 'Bangkok date stamp shown');
  await shot(page, 'wish-3-sent.png');
  await page.locator('[data-testid="wish-done"]').click();
  assert.equal(await page.locator('[data-testid="wish-sheet"]').count(), 0);
  await page.locator('[data-testid="wish-list"]').waitFor();
  assert.ok(seen.wishAuth.length >= 1, 'wish list, screenshots and the post all send an Authorization header');
  assert.ok(seen.wishAuth.every((h) => h === `Bearer ${FAKE_BEARER}`), 'the wish is posted with this device token as well as the session cookie');
  await ctx.close();
}

// 1b. A god player (no admin session) sees Inspect + Wish, not Admin.
{
  const { ctx, page } = await open({ session: false, mine: 'god' });
  await page.locator('[data-testid="god-float"]').click();
  await page.locator('[data-testid="god-float-menu"]').waitFor();
  assert.equal(await page.locator('[data-testid="god-float-wish"]').count(), 1, 'Make a wish is offered to a god player');
  assert.equal(await page.locator('[data-testid="god-float-wishes"]').count(), 0, 'the wish list is not a separate menu item');
  assert.equal(await page.locator('[data-testid="god-float-inspect"]').count(), 1);
  assert.equal(await page.locator('[data-testid="god-float-admin"]').count(), 1, 'a god player is offered the Admin page');
  await shot(page, 'wish-1b-god-player-menu.png');
  await ctx.close();
}

// 2. Cancel closes without sending.
{
  const { ctx, page, seen } = await open();
  await openSheet(page);
  await page.locator('[data-testid="wish-text"]').fill('draft');
  await page.locator('[data-testid="wish-cancel"]').click();
  assert.equal(await page.locator('[data-testid="wish-sheet"]').count(), 0);
  await page.locator('[data-testid="wish-list"]').waitFor();
  assert.equal(seen.wishes.length, 0);
  await ctx.close();
}

// 3. Server refusal keeps the text so the user can retry.
{
  const { ctx, page, seen } = await open({ reply: (json) => json(429, { ok: false, error: 'rate-limited' }) });
  await openSheet(page);
  await page.locator('[data-testid="wish-text"]').fill('คำขอที่ต้องไม่หาย');
  await toReview(page);
  await page.locator('[data-testid="wish-send"]').click();
  await page.locator('[data-testid="wish-error"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-testid="wish-review-text"]').innerText(), 'คำขอที่ต้องไม่หาย');
  assert.equal(await page.locator('[data-testid="wish-send"]').isDisabled(), false, 'can retry');
  assert.equal(seen.wishes.length, 1);
  await shot(page, 'wish-4-error.png');
  await ctx.close();
}

// 4. The first page has no capture; a wish can be sent with only the Post-It text.
{
  const { ctx, page, seen } = await open({ breakCapture: true });
  await openSheet(page);
  assert.equal(await page.locator('[data-testid="wish-photo"]').count(), 0);
  assert.equal(await page.locator('[data-testid="wish-noshot"]').count(), 0);
  await page.locator('[data-testid="wish-text"]').fill('no image');
  await toReview(page);
  await page.locator('[data-testid="wish-send"]').click();
  await page.locator('[data-testid="wish-sent"]').waitFor({ timeout: 5000 });
  assert.deepEqual(seen.wishes[0].screenshots, []);
  assert.ok(seen.wishes[0].state?.page, 'state still sent');
  await ctx.close();
}


// 5. Wish list is its own page, grouped as Your Whish / The wish come true!!, first row Make a Wish.
{
  const { ctx, page, seen } = await open({ session: false, mine: 'god' });
  await openList(page);
  assert.equal(await page.locator('[data-testid="wish-group-yours-title"]').innerText(), 'Your Whish');
  assert.equal(await page.locator('[data-testid="wish-group-come-true-title"]').innerText(), 'The wish come true!!');
  const yours = page.locator('[data-testid="wish-group-yours"] [data-testid="wish-card"]');
  const done = page.locator('[data-testid="wish-group-come-true"] [data-testid="wish-card"]');
  await yours.first().waitFor();
  assert.equal(await yours.count(), 1);
  assert.equal(await done.count(), 1);
  assert.ok((await yours.first().innerText()).includes('อยากได้ปุ่มกลับบ้านที่ใหญ่ขึ้นตรงนี้'));
  assert.ok((await yours.first().innerText()).includes('e2e-wish'));
  assert.ok((await done.first().innerText()).includes('คำขอที่อ่านแล้ว'));
  assert.equal(await page.locator('[data-testid="wish-card-thumb"]').count(), 1, 'only the open wish has a screenshot');
  assert.match(await page.locator('[data-testid="wish-card-link"]').getAttribute('href'), /\/god\/snapshot\//);
  assert.ok(seen.listPages.includes('1'));
  assert.ok(seen.wishAuth.includes(`Bearer ${FAKE_BEARER}`), 'the list is fetched with this device token');
  await shot(page, 'wish-6-list.png');
  await page.locator('[data-testid="wish-card-open"]').first().click();
  await page.locator('[data-testid="wish-detail"]').waitFor();
  assert.ok((await page.locator('[data-testid="wish-detail-text"]').innerText()).includes('อยากได้ปุ่มกลับบ้าน'));
  assert.match(await page.locator('[data-testid="wish-detail-link"]').getAttribute('href'), /\/god\/snapshot\//);
  assert.equal(await page.locator('[data-testid="wish-detail-thumb"]').count(), 1);
  await shot(page, 'wish-7-detail.png');
  await page.locator('[data-testid="wish-detail-thumb"]').click();
  await page.locator('[data-testid="wish-zoom"]').waitFor();
  await page.locator('[data-testid="wish-zoom"]').click();
  assert.equal(await page.locator('[data-testid="wish-zoom"]').count(), 0);
  await page.locator('[data-testid="wish-list-back"]').click();
  await page.locator('[data-testid="wish-list"]').waitFor();
  assert.equal(await page.locator('[data-testid="wish-detail"]').count(), 0);
  assert.equal((await page.locator('[data-testid="wish-list-make"]').innerText()).trim(), 'Make a Wish');
  await page.locator('[data-testid="wish-list-close"]').click();
  assert.equal(await page.locator('[data-testid="wish-list"]').count(), 0);
  await ctx.close();
}

// 5b. Wish list: each group folds away, no read/unread badge, own undecided wishes can be pulled back (edit + resend) or deleted.
{
  const { ctx, page, seen } = await open({ session: false, mine: 'god' });
  await openList(page);
  const yours = page.locator('[data-testid="wish-group-yours"] [data-testid="wish-card"]');
  await yours.first().waitFor();
  assert.equal(await page.locator('[data-testid="wish-group-yours-count"]').innerText(), '(1)');
  assert.equal(await page.locator('[data-testid="wish-card"] .badge.fresh').count(), 0, 'no unread badge on the cards');
  assert.equal(await page.getByText('ยังไม่อ่าน', { exact: true }).count(), 0, 'no unread label');
  // fold / unfold both groups
  const toggle = page.locator('[data-testid="wish-group-yours-toggle"]');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await yours.count(), 0, 'folded group hides its cards');
  assert.equal(await page.locator('[data-testid="wish-group-come-true"] [data-testid="wish-card"]').count(), 1, 'the other group is untouched');
  await shot(page, 'wish-list-yours-folded.png');
  await page.locator('[data-testid="wish-group-come-true-toggle"]').click();
  assert.equal(await page.locator('[data-testid="wish-group-come-true"] [data-testid="wish-card"]').count(), 0);
  await shot(page, 'wish-list-both-folded.png');
  await page.locator('[data-testid="wish-group-come-true-toggle"]').click();
  await toggle.click();
  assert.equal(await yours.count(), 1, 'unfolded again');
  await shot(page, 'wish-list-two-groups.png');
  // detail of the own, undecided wish: pull back, edit, send again
  await yours.first().locator('[data-testid="wish-card-open"]').click();
  await page.locator('[data-testid="wish-detail"]').waitFor();
  assert.equal(await page.locator('[data-testid="wish-detail-badge"]').count(), 0, 'no read badge in the detail');
  await shot(page, 'wish-list-detail-actions.png');
  await page.locator('[data-testid="wish-pull-back"]').click();
  const box = page.locator('[data-testid="wish-edit-text"]');
  assert.equal(await box.inputValue(), LIST[0].text);
  await box.fill('ข้อความที่แก้แล้ว');
  await shot(page, 'wish-list-edit.png');
  await page.locator('[data-testid="wish-edit-send"]').click();
  await page.locator('[data-testid="wish-list"]').waitFor();
  await page.waitForFunction(() => !document.querySelector('[data-testid="wish-detail"]'));
  assert.deepEqual(seen.changes, [{ method: 'PUT', id: LIST[0].id, body: { text: 'ข้อความที่แก้แล้ว' } }]);
  assert.ok(seen.listPages.length >= 2, 'the list is reloaded after sending again');
  // delete with a confirm step
  await page.locator('[data-testid="wish-group-yours"] [data-testid="wish-card-open"]').first().click();
  await page.locator('[data-testid="wish-delete"]').click();
  await page.locator('[data-testid="wish-delete-confirm"]').waitFor();
  await shot(page, 'wish-list-delete-confirm.png');
  await page.locator('[data-testid="wish-delete-no"]').click();
  assert.equal(await page.locator('[data-testid="wish-delete-confirm"]').count(), 0);
  assert.equal(seen.changes.length, 1, 'cancel sends nothing');
  await page.locator('[data-testid="wish-delete"]').click();
  await page.locator('[data-testid="wish-delete-yes"]').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="wish-detail"]'));
  assert.deepEqual(seen.changes[1], { method: 'DELETE', id: LIST[0].id, body: null });
  // a decided wish (released) has no pull-back controls
  await page.locator('[data-testid="wish-group-come-true"] [data-testid="wish-card-open"]').first().click();
  await page.locator('[data-testid="wish-detail"]').waitFor();
  assert.equal(await page.locator('[data-testid="wish-pull-back"]').count(), 0);
  assert.equal(await page.locator('[data-testid="wish-delete"]').count(), 0);
  await ctx.close();
}

// 5c. The server says God already decided: the author sees why and nothing changes.
{
  const { ctx, page } = await open({ session: false, mine: 'god', changeReply: { status: 409, body: { ok: false, error: 'not-pending' } } });
  await openList(page);
  await page.locator('[data-testid="wish-group-yours"] [data-testid="wish-card-open"]').first().click();
  await page.locator('[data-testid="wish-delete"]').click();
  await page.locator('[data-testid="wish-delete-yes"]').click();
  await page.locator('[data-testid="wish-change-error"]').waitFor();
  assert.ok((await page.locator('[data-testid="wish-change-error"]').innerText()).includes('God'));
  assert.equal(await page.locator('[data-testid="wish-detail"]').count(), 1, 'still on the wish');
  await ctx.close();
}

// 6. Several images: every capture is sent in one request, + stops at six, the list shows +N and the detail a gallery.
{
  const { ctx, page, seen } = await open();
  await openSheet(page);
  await page.locator('[data-testid="wish-text"]').fill('สิ่งที่อยากได้');
  const capture = () => attachCapture(page);
  for (let i = 1; i <= 3; i++) await capture();
  assert.equal(await page.locator('[data-testid="wish-photo"]').count(), 3, 'three photos attached');
  await shot(page, 'wish-8-three-images.png');
  for (let i = 4; i <= 6; i++) await capture();
  assert.equal(await page.locator('[data-testid="wish-photo"]').count(), 6);
  assert.equal(await page.locator('[data-testid="wish-add-image"]').isDisabled(), true, 'the attach button is off at six images');
  await shot(page, 'wish-9-six-images-full.png');
  await toReview(page);
  await page.locator('[data-testid="wish-send"]').click();
  await page.locator('[data-testid="wish-sent"]').waitFor({ timeout: 5000 });
  assert.equal(seen.wishes.length, 1);
  assert.equal(seen.wishes[0].screenshots.length, 6, 'all six images are sent in one request');
  assert.ok(seen.wishes[0].screenshots.every((x) => /^data:image\/jpeg;base64,/.test(x)));
  const total = seen.wishes[0].screenshots.reduce((n, x) => n + Math.floor((x.length * 3) / 4), 0);
  assert.ok(total <= 1_200_000, `six images total ${total} bytes, under the server cap`);
  await ctx.close();
}
{
  const { ctx, page, seen } = await open({ session: false, mine: 'god', multi: true });
  await openList(page);
  await page.locator('[data-testid="wish-card-more"]').waitFor();
  assert.equal((await page.locator('[data-testid="wish-card-more"]').innerText()).trim(), '+2', 'the card shows how many more images');
  await shot(page, 'wish-10-list-more.png');
  await page.locator('[data-testid="wish-card-open"]').first().click();
  await page.locator('[data-testid="wish-detail-gallery"]').waitFor();
  assert.equal(await page.locator('[data-testid="wish-detail-extra"]').count(), 2, 'images 2 and 3 are in the gallery');
  assert.equal(seen.imageFetches.length, 2);
  assert.ok(seen.wishAuth.every((h) => h === `Bearer ${FAKE_BEARER}`));
  await shot(page, 'wish-11-detail-gallery.png');
  await page.locator('[data-testid="wish-detail-extra"]').first().click();
  await page.locator('[data-testid="wish-zoom"]').waitFor();
  await page.locator('[data-testid="wish-zoom"]').click();
  await page.locator('[data-testid="wish-list-back"]').click();
  await page.locator('[data-testid="wish-list"]').waitFor();
  await ctx.close();
}

await browser.close();
console.log('god wish e2e passed');
