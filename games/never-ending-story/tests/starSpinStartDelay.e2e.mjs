// Star Spin start delay (nes-star-spin-start-delay), mobile 390x844, normal motion.
// Prize mode: the wheel turns right after the tap while POST /api/wheel/spin is delayed; a second tap sends no
// second request; the wheel does not stop before the minimum spin duration (profile spinDurationSec, default 5 s);
// time already spent turning counts toward the minimum, so a slow reply then uses a short deceleration of about 2 s; a server refusal stops the wheel and shows the existing toast;
// party mode still spins locally without calling the server.
// Starts its own vite preview unless BASE is set. SHOT=<path> saves a screenshot while waiting for the server.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = Number(process.env.PORT ?? 4793);
const BASE = process.env.BASE ?? `http://127.0.0.1:${PORT}/`;
const SHOT = process.env.SHOT ?? '';
const MIN_MS = 5000; // prize profiles: spinDurationSec 5

const srv = process.env.BASE
  ? null
  : spawn('npx', ['vite', 'preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'] });

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { const r = await fetch(url); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('preview server did not start');
}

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

const rotation = (page) => page.evaluate(() => {
  const g = document.querySelector('[data-testid="star-spin-wheel"] svg g[transform^="rotate("]');
  const m = /rotate\(([-\d.]+)/.exec(g?.getAttribute('transform') ?? '');
  return m ? Number(m[1]) : NaN;
});

async function openWheel(browser, spin) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', locale: 'th-TH', reducedMotion: 'no-preference' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const state = { spinCalls: 0 };
  await page.route('**/api/**', async (route) => {
    const p = new URL(route.request().url()).pathname;
    const json = (b, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) });
    if (p.endsWith('/api/god/me')) return json({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use', 'admin:access'] });
    if (p.endsWith('/api/players/me/wallet')) return json({ ok: true, wallet: { balances: { star: 5, 'streak-coin': 9 }, recent: [] } });
    if (p.endsWith('/api/wheel/spin') && route.request().method() === 'POST') {
      state.spinCalls++;
      return spin(route, json, state);
    }
    if (p.includes('/shown')) return json({ ok: true });
    if (p.endsWith('/api/wheel/presets')) return json({ ok: true, ready: false, presets: [], myPartyWheels: [], quotas: {}, unshownSpin: null });
    if (p.includes('/api/invite/')) return json({ ok: true, allowed: true, beta: true, status: 'approved', active: false });
    if (p.endsWith('/api/players/me')) return json({ ok: true, playerId: '11111111-1111-4111-8111-111111111111', role: 'god' });
    if (p.endsWith('/api/rules')) return json({ ok: true, rules: {} });
    if (p.endsWith('/api/settings')) return json({ ok: true, settings: {} });
    if (p.endsWith('/api/profiles')) return json({ ok: true, profiles: {} });
    return json({ ok: true });
  });
  await page.addInitScript(([s]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('nesg.player.v1', s);
    localStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId: '11111111-1111-4111-8111-111111111111', token: 'e2e-token', nickname: 'God' }));
    localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.97, y: 0.06 }));
    sessionStorage.setItem('seeded', '1');
  }, [seed]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="god-float"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => { window.location.hash = '#/play/star-spin'; });
  await page.locator('[data-testid="ssp-start"]').waitFor({ timeout: 20000 });
  await page.locator('[data-testid="ssp-start"]').click();
  await page.locator('[data-testid="star-spin-wheel"]').waitFor({ timeout: 10000 });
  await page.waitForTimeout(300);
  return { ctx, page, state, errors };
}

const okSpin = (delayMs) => async (_route, json) => {
  await new Promise((r) => setTimeout(r, delayMs));
  return json({
    ok: true, idempotent: false,
    spin: { id: 1, presetId: 'prize-lab', sliceId: 'plab-s2', sliceOrdinal: 1, sliceLabel: '+3 ดาว', outcomeType: 'star', outcomeValue: '3', starsGranted: 3, starBalance: 8, itemEntitlement: null, requestId: 'req-e2e', createdAt: Date.now() },
    starBalance: 8, quotaRemaining: null, nextAvailableAt: null,
  });
};

const results = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', args: ['--no-sandbox', '--use-gl=swiftshader'] });
try {
  await waitForServer(BASE);

  // 1. Slow server (3 s): wheel turns while waiting; double tap sends one request; lands on server result.
  {
    const { ctx, page, state, errors } = await openWheel(browser, okSpin(3000));
    const btn = page.locator('[data-testid="ssp-spin-btn"]');
    const r0 = await rotation(page);
    const t0 = Date.now();
    await btn.click();
    await page.waitForTimeout(350);
    const r1 = await rotation(page);
    assert.ok(Math.abs(r1 - r0) > 20, `wheel turns within 350 ms of the tap while the server is pending (moved ${(r1 - r0).toFixed(1)} deg)`);
    assert.equal((await btn.innerText()).trim(), 'กำลังหมุน...', 'button shows spinning label');
    assert.ok(await btn.isDisabled(), 'spin button disabled while pending');
    await btn.click({ force: true }).catch(() => {});
    await page.waitForTimeout(1200);
    const r2 = await rotation(page);
    assert.ok(Math.abs(r2 - r1) > 20, 'wheel keeps turning while waiting');
    if (SHOT) await page.screenshot({ path: SHOT });
    assert.equal(state.spinCalls, 1, 'second tap while pending sends no second spin request');
    await page.locator('[data-testid="ssp-result-card"]').waitFor({ timeout: 20000 });
    const stopMs = Date.now() - t0;
    const text = await page.locator('[data-testid="ssp-result-card"]').innerText();
    assert.ok(text.includes('+3'), `result card shows the server result: ${text}`);
    assert.ok(stopMs >= MIN_MS - 150, `slow reply: never stops before the minimum (${stopMs} ms)`);
    assert.ok(stopMs <= 3000 + 2000 + 1500, `slow reply: short deceleration after the reply, not another full spin (${stopMs} ms)`);
    results.push(`slow server (3 s): moving at 350 ms (${(r1 - r0).toFixed(0)} deg), 1 request after double tap, stopped at ${stopMs} ms`);
    assert.deepEqual(errors, []);
    await ctx.close();
  }

  // 2. Fast server (300 ms): result arrives early, wheel keeps turning until the minimum duration.
  {
    const { ctx, page, state, errors } = await openWheel(browser, okSpin(300));
    const r0 = await rotation(page);
    const t0 = Date.now();
    await page.locator('[data-testid="ssp-spin-btn"]').click();
    await page.waitForTimeout(300);
    const r1 = await rotation(page);
    assert.ok(Math.abs(r1 - r0) > 20, 'fast server: wheel turns right after the tap');
    await page.waitForTimeout(3700); // ~4.0 s after tap, after the reply
    assert.equal(await page.locator('[data-testid="ssp-result-card"]').count(), 0, 'fast server: not stopped before the minimum duration');
    const r2 = await rotation(page);
    await page.waitForTimeout(300);
    const r3 = await rotation(page);
    assert.ok(Math.abs(r3 - r2) > 1, 'fast server: still turning before the minimum duration');
    await page.locator('[data-testid="ssp-result-card"]').waitFor({ timeout: 20000 });
    const stopMs = Date.now() - t0;
    assert.ok(stopMs >= MIN_MS - 150, `fast server: stopped only after the minimum ${MIN_MS} ms (stopped at ${stopMs} ms)`);
    assert.ok(stopMs <= MIN_MS + 1500, `fast server: stopped at about the minimum ${MIN_MS} ms (stopped at ${stopMs} ms)`);
    assert.equal(state.spinCalls, 1);
    results.push(`fast server (0.3 s): still turning at ~4 s, stopped at ${stopMs} ms (minimum ${MIN_MS} ms)`);
    assert.deepEqual(errors, []);
    await ctx.close();
  }

  // 3. Server refusal (quota exhausted): wheel stops and the existing toast shows.
  {
    const refuse = async (_route, json) => { await new Promise((r) => setTimeout(r, 1500)); return json({ ok: false, error: 'quota-exhausted' }, 429); };
    const { ctx, page, errors } = await openWheel(browser, refuse);
    const btn = page.locator('[data-testid="ssp-spin-btn"]');
    await btn.click();
    await page.waitForTimeout(500);
    await page.locator('.ssp-toast').waitFor({ timeout: 5000 });
    const toast = await page.locator('.ssp-toast').innerText();
    assert.ok(toast.includes('ใช้สิทธิ์หมุนครบแล้ว'), `existing quota toast: ${toast}`);
    await page.waitForTimeout(200);
    const a = await rotation(page);
    await page.waitForTimeout(500);
    const b = await rotation(page);
    assert.ok(Math.abs(b - a) < 0.5, `wheel stopped after refusal (moved ${(b - a).toFixed(2)} deg)`);
    assert.ok(!(await btn.isDisabled()), 'spin button enabled again after refusal');
    assert.equal(await page.locator('[data-testid="ssp-result-card"]').count(), 0, 'no result card after refusal');
    results.push('server refusal: wheel stopped and existing toast shown');
    assert.deepEqual(errors, []);
    await ctx.close();
  }

  // 4. Party mode unchanged: spins locally, no server spin request.
  {
    const { ctx, page, state, errors } = await openWheel(browser, okSpin(0));
    await page.locator('[data-testid="ssp-mode-party"]').click();
    await page.waitForTimeout(300);
    const r0 = await rotation(page);
    await page.locator('[data-testid="ssp-spin-btn"]').click();
    await page.waitForTimeout(400);
    const r1 = await rotation(page);
    assert.ok(Math.abs(r1 - r0) > 20, 'party: wheel turns');
    await page.locator('[data-testid="ssp-result-card"]').waitFor({ timeout: 15000 });
    assert.equal(state.spinCalls, 0, 'party: no POST /api/wheel/spin');
    results.push('party mode: local spin, no server request');
    assert.deepEqual(errors, []);
    await ctx.close();
  }

  for (const r of results) console.log('OK', r);
} finally {
  await browser.close();
  if (srv) srv.kill('SIGTERM');
}
