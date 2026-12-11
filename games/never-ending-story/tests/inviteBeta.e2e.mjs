// Invite waiting-list gate (module `invite`), /api mocked. Not in `npm test` (needs a browser).
// Covers 412x915 and 1280x800: login-required (bad code, good invite registers), waiting list for a logged-in
// player without beta_player, rejected, the personal invite card in Settings, and the God waiting-list page.
//   BASE=http://127.0.0.1:4311/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-waitlist-invite-only node tests/inviteBeta.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4311/';
const SHOTS = process.env.SHOTS ?? '';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const VIEWPORTS = [{ name: '412x915', width: 412, height: 915 }, { name: '1280x800', width: 1280, height: 800 }];
const GOOD = 'ABCD2345';

const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });

const save = JSON.stringify({
  version: 1,
  player: { onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false, calendarTheme: null, decor: {}, room: { calendar: 'original' }, locale: 'th', localeSource: 'user' },
  knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 }, caseState: { facts: {} },
  flow: { evidence: [], solved: false, deduced: false, reward: false, poster: false, caseDone: false, cleared: false, mapUnlocked: false, difficulty: 'ง่าย', played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [], nav: { screen: 'player-room', history: ['player-room'], slot: 'now', page: 0, talkSlug: null, context: 'hub', schema: 2, practice: false } },
});

const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : Promise.resolve());
const noOverflow = (page, label) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1).then((ok) => assert.ok(ok, `${label}: no horizontal overflow`));

// ---- player side -----------------------------------------------------------------------------------------------
async function playerPage(vp, { token, waitingList = true, state }) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, hasTouch: vp.width < 600, locale: 'th-TH' });
  const page = await ctx.newPage();
  const calls = [];
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^.*\/api\//, '');
    calls.push(`${req.method()} ${path}`);
    if (path === 'health') return json(route, { ok: true });
    if (path === 'invite/gate') {
      if (!waitingList) return json(route, { ok: true, waitingList: false, mode: 'public', canPlay: true });
      if (token || state.tokenIssued) {
        const canPlay = state.canPlay !== false && state.status !== 'waiting' && state.status !== 'rejected';
        return json(route, { ok: true, waitingList: true, mode: 'beta', canPlay, role: canPlay ? 'beta_player' : 'player' });
      }
      return json(route, { ok: true, waitingList: true, mode: 'beta', canPlay: false, status: 'login-required' });
    }
    if (path === 'invite/join') {
      const b = JSON.parse(req.postData() || '{}');
      if (b.code !== GOOD) return json(route, { ok: false, error: 'invalid-code' }, 400);
      state.status = 'open';
      return json(route, { ok: true, status: 'open' });
    }
    if (path === 'invite/status') return json(route, { ok: true, status: state.status, requestedAt: state.at ?? Date.now() - 3_600_000 });
    if (path === 'players/register') {
      const b = JSON.parse(req.postData() || '{}');
      const nick = String(b.nickname ?? '').trim();
      if (nick.length < 2) return json(route, { ok: false, error: 'bad nickname' }, 400);
      if (!waitingList || b.invite === GOOD || state.status === 'open' || state.status === 'approved') { state.tokenIssued = true; return json(route, { ok: true, token: 'e2e-new-token' }); }
      return json(route, { ok: false, error: 'login-required' }, 403);
    }
    if (path === 'auth/line/session') {
      const b = JSON.parse(req.postData() || '{}');
      if (b.ticket) {
        const nick = String(b.nickname ?? '').trim();
        if (nick.length < 2) return json(route, { ok: false, error: 'bad nickname' }, 400);
        state.status = 'waiting';
        state.tokenIssued = true;
        return json(route, { ok: true, status: 'adopted', playerId: 'e2e-line-0001', token: 'e2e-line-token', nickname: nick, waiting: true });
      }
      return json(route, { ok: true, status: 'need-name', ticket: 'e2e-line-ticket', suggestedName: 'มะลิไลน์' });
    }
    if (path === 'invite/me') return json(route, { ok: true, waitingList, code: GOOD, display: 'ABCD-2345', stats: { used: 5, pending: 2, approved: 2, rejected: 1, joined: 2 } });
    return json(route, { ok: false }, 404);
  });
  await page.addInitScript(([s, id, tok]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (tok) {
      localStorage.setItem('nesg.player.v1', s);
      localStorage.setItem('nesg.playerId.v1', id);
      localStorage.setItem('nesg.playerToken.v1', tok);
    }
  }, [save, JSON.stringify({ playerId: 'e2e-invitee-0001', nickname: 'นักสืบ' }), token ?? '']);
  return { ctx, page, calls };
}

for (const vp of VIEWPORTS) {
  const tag = vp.name;
  // 1. A new device without a code sees the login-required screen; a wrong code is refused; a right code registers and plays.
  {
    const state = { status: 'none' };
    const { ctx, page, calls } = await playerPage(vp, { state });
    await page.goto(BASE + '?invite=', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('invite-gate').waitFor({ timeout: 20000 });
    assert.equal(await page.getByTestId('invite-gate').getAttribute('data-state'), 'login');
    await page.getByTestId('invite-login-line').waitFor();
    await noOverflow(page, `${tag} login`);
    await page.waitForTimeout(300);
    await shot(page, `${tag}-1-login-required`);
    await page.getByTestId('invite-code-input').fill('zzzz 9999');
    await page.getByTestId('invite-submit').click();
    await page.getByTestId('invite-error').waitFor();
    await shot(page, `${tag}-2-invite-bad-code`);
    await page.getByTestId('invite-code-input').fill('abcd-2345');
    await page.getByTestId('invite-submit').click();
    await page.getByTestId('invite-nick-input').waitFor({ timeout: 10000 });
    assert.equal(await page.getByTestId('invite-gate').getAttribute('data-state'), 'name');
    await noOverflow(page, `${tag} name`);
    await page.waitForTimeout(300);
    await shot(page, `${tag}-10-name-step`);
    await page.getByTestId('invite-name-submit').click();
    await page.getByTestId('invite-name-error').waitFor();
    await page.getByTestId('invite-nick-input').fill('นักสืบ');
    await page.getByTestId('invite-name-submit').click();
    await page.getByTestId('invite-gate').waitFor({ state: 'detached', timeout: 10000 });
    assert.ok(calls.includes('POST players/register'), 'registered with the invite');
    assert.equal(await page.evaluate(() => localStorage.getItem('nesg.playerToken.v1')), 'e2e-new-token');
    await ctx.close();
  }
  // 1c. A pending LINE signup prefills the name and requires it; an existing player is never asked.
  {
    const state = { status: 'none' };
    const { ctx, page } = await playerPage(vp, { state });
    await page.addInitScript(() => localStorage.setItem('nesg.auth.lineSignup', JSON.stringify({ ticket: 'e2e-line-ticket', suggestedName: 'มะลิไลน์', at: Date.now() })));
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('invite-nick-input').waitFor({ timeout: 20000 });
    assert.equal(await page.getByTestId('invite-gate').getAttribute('data-state'), 'name');
    assert.equal(await page.getByTestId('invite-nick-input').inputValue(), 'มะลิไลน์');
    await noOverflow(page, `${tag} name-line`);
    await page.waitForTimeout(300);
    await shot(page, `${tag}-11-name-step-line`);
    await page.getByTestId('invite-name-submit').click();
    await page.waitForFunction(() => document.querySelector('[data-testid="invite-gate"]')?.getAttribute('data-state') === 'waiting', null, { timeout: 10000 });
    assert.equal(await page.getByTestId('invite-gate').getAttribute('data-state'), 'waiting');
    await ctx.close();
  }
  // 1b. A logged-in player without beta_player lands on the waiting list until a God grants the role.
  {
    const state = { status: 'waiting', canPlay: false };
    const { ctx, page } = await playerPage(vp, { token: 'e2e-wait-token', state });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('invite-gate').waitFor({ timeout: 20000 });
    assert.equal(await page.getByTestId('invite-gate').getAttribute('data-state'), 'waiting');
    await noOverflow(page, `${tag} waiting`);
    await page.waitForTimeout(300);
    await shot(page, `${tag}-3-waiting-list`);
    await page.getByTestId('invite-check').click();
    await page.getByTestId('invite-checked').waitFor();
    assert.equal(await page.getByTestId('invite-gate').getAttribute('data-state'), 'waiting');
    state.canPlay = true;
    state.status = 'approved';
    await page.getByTestId('invite-check').click();
    await page.getByTestId('invite-gate').waitFor({ state: 'detached', timeout: 10000 });
    await ctx.close();
  }
  // 2. Rejected request shows the friendly rejected screen.
  {
    const state = { status: 'rejected' };
    const { ctx, page } = await playerPage(vp, { state });
    await page.addInitScript(() => localStorage.setItem('nesg.invite.ticket', 'e2e-ticket'));
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('invite-gate').waitFor({ timeout: 20000 });
    assert.equal(await page.getByTestId('invite-gate').getAttribute('data-state'), 'rejected');
    await page.waitForTimeout(300);
    await shot(page, `${tag}-4-rejected`);
    await ctx.close();
  }
  // 3. Flag off: a new device still enters a name, then the gate closes. An existing token is not asked.
  {
    const { ctx, page } = await playerPage(vp, { state: { status: 'pending' }, waitingList: false });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('invite-gate').waitFor({ timeout: 20000 });
    assert.equal(await page.getByTestId('invite-gate').getAttribute('data-state'), 'name', `${tag}: flag off still asks a new player for a name`);
    await page.getByTestId('invite-nick-input').fill('ฟ้าใส');
    await page.getByTestId('invite-name-submit').click();
    await page.getByTestId('invite-gate').waitFor({ state: 'detached', timeout: 10000 });
    await ctx.close();
  }
  // 4. An existing player (has a token) never sees the gate and has a personal invite card in Settings.
  {
    const { ctx, page } = await playerPage(vp, { token: 'e2e-old-token', state: { status: 'approved' } });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('hud-settings').waitFor({ timeout: 20000 });
    assert.equal(await page.getByTestId('invite-gate').count(), 0, `${tag}: existing player is not gated`);
    await page.getByTestId('hud-settings').click();
    await page.getByTestId('settings-invite').waitFor();
    await page.getByTestId('invite-my-code').waitFor();
    assert.match(await page.getByTestId('invite-my-code').innerText(), /ABCD-2345/);
    assert.match(await page.getByTestId('invite-my-link').inputValue(), /invite=ABCD2345/);
    assert.match(await page.getByTestId('invite-stats').innerText(), /รออนุมัติ/);
    await page.getByTestId('settings-invite').scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await shot(page, `${tag}-5-invite-card-on`);
    // "before" for the side-by-side: the same Settings screen without the invite card
    await page.addStyleTag({ content: '[data-testid="settings-invite"]{display:none!important}' });
    await page.waitForTimeout(200);
    await shot(page, `${tag}-5a-settings-before`);
    await page.evaluate(() => document.querySelectorAll('style').forEach((st) => { if (st.textContent.includes('settings-invite"]{display:none')) st.remove(); }));
    await page.getByTestId('settings-invite').scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await shot(page, `${tag}-5-invite-link-card`);
    await ctx.close();
  }
  // 4b. Flag off: card copy is the permanent share line; stats show only who joined.
  {
    const { ctx, page } = await playerPage(vp, { token: 'e2e-old-token', waitingList: false, state: { status: 'approved' } });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('hud-settings').waitFor({ timeout: 20000 });
    await page.getByTestId('hud-settings').click();
    await page.getByTestId('settings-invite').waitFor();
    assert.match(await page.getByTestId('invite-stats').innerText(), /เข้าร่วมแล้ว 2 คน/);
    assert.doesNotMatch(await page.getByTestId('invite-stats').innerText(), /รออนุมัติ/);
    await page.getByTestId('settings-invite').scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await shot(page, `${tag}-5b-invite-card-off`);
    await ctx.close();
  }
}

// ---- God admin -------------------------------------------------------------------------------------------------
const ACTIONS = ['admin:access', 'dashboard:read', 'users:read', 'invites:read', 'invites:moderate', 'invites:manage', 'modules:read', 'games:read', 'events:read'];
const REQS = [
  { id: 'r0', playerId: 'line0000aaaa', nickname: 'นภา', code: 'LINE', source: 'line', status: 'pending', createdAt: Date.now() - 900_000, decidedAt: null, registered: false, referrer: null },
  { id: 'r1', playerId: 'aaaa1111bbbb', nickname: 'มะลิ', code: 'ABCD2345', source: 'invite', status: 'pending', createdAt: Date.now() - 7_200_000, decidedAt: null, registered: false, referrer: { playerId: 'cccc3333dddd', nickname: 'พี่ต้น' } },
  { id: 'r2', playerId: 'eeee5555ffff', nickname: 'ข้าวหอม', code: 'ABCD2345', source: 'invite', status: 'pending', createdAt: Date.now() - 3_600_000, decidedAt: null, registered: false, referrer: { playerId: 'cccc3333dddd', nickname: 'พี่ต้น' } },
  { id: 'r3', playerId: '12341234abcd', nickname: 'ฟ้าใส', code: 'KM7Q2XWP', source: 'invite', status: 'pending', createdAt: Date.now() - 1_800_000, decidedAt: null, registered: false, referrer: { playerId: 'ffff6666aaaa', nickname: 'ครูพลอย' } },
  { id: 'r4', playerId: '99998888cccc', nickname: 'บัว', code: 'ABCD2345', source: 'invite', status: 'approved', createdAt: Date.now() - 86_400_000, decidedAt: Date.now() - 80_000_000, registered: true, referrer: { playerId: 'cccc3333dddd', nickname: 'พี่ต้น' } },
];
for (const vp of VIEWPORTS) {
  const reqs = REQS.map((r) => ({ ...r }));
  let waitingList = true;
  const codes = [{ code: 'KM7Q2XWP', display: 'KM7Q-2XWP', kind: 'special', ownerPlayerId: null, ownerNickname: '', maxUses: 20, uses: 3, expiresAt: Date.now() + 7 * 86_400_000, revokedAt: null, autoApprove: true, note: 'เพื่อนร่วมงาน', createdAt: Date.now() - 5000 }];
  const seen = [];
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, hasTouch: vp.width < 600, locale: 'th-TH' });
  const page = await ctx.newPage();
  await page.route('**/api/god/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^.*\/api\/god\//, '');
    seen.push(`${req.method()} ${path}${url.search}`);
    if (path === 'me') return json(route, { ok: true, role: 'super_god', via: 'password', actions: ACTIONS });
    if (path === 'invites/requests') {
      const st = url.searchParams.get('status'); const ref = url.searchParams.get('referrer');
      const rows = reqs.filter((r) => (!st || r.status === st) && (!ref || r.referrer?.playerId === ref));
      const c = (s) => reqs.filter((r) => r.status === s).length;
      return json(route, { ok: true, total: rows.length, counts: { pending: c('pending'), approved: c('approved'), rejected: c('rejected') }, requests: rows });
    }
    if (path === 'invites/referrers') return json(route, { ok: true, referrers: [{ playerId: 'cccc3333dddd', nickname: 'พี่ต้น', total: 3, pending: 2 }, { playerId: 'ffff6666aaaa', nickname: 'ครูพลอย', total: 1, pending: 1 }] });
    if (path === 'invites/settings' && req.method() === 'GET') return json(route, { ok: true, waitingList, mode: waitingList ? 'beta' : 'public' });
    if (path === 'invites/settings') { const b = JSON.parse(req.postData()); waitingList = b.waitingList ?? b.mode === 'beta'; return json(route, { ok: true, waitingList, mode: waitingList ? 'beta' : 'public' }); }
    if (path === 'invites/codes' && req.method() === 'GET') return json(route, { ok: true, codes });
    if (path === 'invites/codes') {
      const b = JSON.parse(req.postData());
      codes.unshift({ code: 'NEW2CODE', display: 'NEW2-CODE', kind: 'special', ownerPlayerId: null, ownerNickname: '', maxUses: b.maxUses, uses: 0, expiresAt: b.expiresAt, revokedAt: null, autoApprove: b.autoApprove, note: b.note, createdAt: Date.now() });
      return json(route, { ok: true, code: 'NEW2CODE' });
    }
    const m = path.match(/^invites\/requests\/(\w+)\/(approve|reject)$/);
    if (m) { const r = reqs.find((x) => x.id === m[1]); r.status = m[2] === 'approve' ? 'approved' : 'rejected'; return json(route, { ok: true }); }
    if (path === 'dashboard') return json(route, { ok: true, counts: { players: 1, runs: 1, active24: 1, active7: 1, new7: 0 }, recentRuns: [], recentWins: [], recentPlayers: [], unreadWishes: 0, byGame: [] });
    if (path.startsWith('wishes')) return json(route, { ok: true, wishes: [], unread: 0, total: 0 });
    return json(route, { ok: true });
  });
  await page.route('**/api/**', (route) => (route.request().url().includes('/api/god/') ? route.fallback() : route.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' })));
  await page.goto(new URL('god.html#/invites', BASE).href, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('invite-admin').waitFor({ timeout: 20000 });
  await page.getByTestId('invite-request').first().waitFor();
  assert.equal(await page.getByTestId('invite-request').count(), 4, 'pending filter lists 4');
  const nicks = await page.getByTestId('invite-request-nick').allInnerTexts();
  assert.ok(nicks.includes('นภา') && nicks.includes('มะลิ') && nicks.includes('ข้าวหอม') && nicks.includes('ฟ้าใส'));
  const sources = await page.getByTestId('invite-request-source').allInnerTexts();
  assert.ok(sources.some((s) => s.includes('LINE')), 'LINE source is labelled');
  assert.ok(sources.some((s) => s.includes('พี่ต้น')), 'invite owner is shown');
  assert.equal(await page.getByTestId('invite-flag').getAttribute('data-on'), 'true');
  await noOverflow(page, `${vp.name} god`);
  await page.waitForTimeout(300);
  await shot(page, `${vp.name}-6-god-waiting-list`);
  await shot(page, `${vp.name}-8-god-flag-on`);
  await page.getByTestId('invite-flag-toggle').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="invite-flag"]')?.getAttribute('data-on') === 'false');
  assert.equal(waitingList, false);
  await page.waitForTimeout(300);
  await shot(page, `${vp.name}-9-god-flag-off`);
  // turn it back on so the rest of the admin flow is unchanged
  await page.getByTestId('invite-flag-toggle').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="invite-flag"]')?.getAttribute('data-on') === 'true');
  // filter by referrer
  await page.getByTestId('invite-referrer').selectOption('ffff6666aaaa');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="invite-request"]').length === 1);
  assert.ok(seen.some((s) => s.includes('referrer=ffff6666aaaa')));
  await page.getByTestId('invite-referrer').selectOption('');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="invite-request"]').length === 4);
  // approve one, reject one
  await page.getByTestId('invite-approve').first().click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="invite-request"]').length === 3);
  await page.getByTestId('invite-reject').first().click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="invite-request"]').length === 2);
  assert.deepEqual(reqs.map((r) => r.status), ['approved', 'rejected', 'pending', 'pending', 'approved']);
  await page.getByTestId('invite-filter-all').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="invite-request"]').length === 5);
  // special codes
  await page.getByTestId('invite-code-note').fill('งานเปิดตัว');
  await page.getByTestId('invite-code-max').fill('50');
  await page.getByTestId('invite-code-days').fill('14');
  await page.getByTestId('invite-code-auto').check();
  await page.getByTestId('invite-code-create').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="invite-code-row"]').length === 2);
  await page.getByTestId('invite-codes').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shot(page, `${vp.name}-7-god-codes`);
  await ctx.close();
}

await browser.close();
console.log('inviteBeta e2e ok');
