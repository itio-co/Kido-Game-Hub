// Star Spin (GAME-0013) Playwright E2E verification (Desktop 1280x800 + Mobile 390x844).
// Verifies: intro how-to -> Prize mode wheel + % legend + server spin (+3 stars result card) ->
// Party/Custom mode (no % legend, slice editor, share QR modal) -> God Wheel Editor modal + Test Spin.
// Starts and stops its own local vite preview server cleanly.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = Number(process.env.PORT ?? 4789);
const BASE = process.env.BASE ?? `http://127.0.0.1:${PORT}/`;
const DESKTOP_SHOT = process.env.DESKTOP_SHOT ?? '/workspace/star-spin-desktop.png';
const MOBILE_SHOT = process.env.MOBILE_SHOT ?? '/workspace/star-spin-mobile.png';

const srv = process.env.BASE
  ? null
  : spawn('npx', ['vite', 'preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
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

async function runViewport(name, vp, shotPath, isMobile) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable',
    args: ['--no-sandbox', '--use-gl=swiftshader'],
  });
  const ctx = await browser.newContext({
    viewport: vp,
    deviceScaleFactor: isMobile ? 2 : 1,
    hasTouch: isMobile,
    isMobile,
    serviceWorkers: 'block',
    locale: 'th-TH',
    reducedMotion: 'reduce',
  });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  let starBal = 5;
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    const json = (b, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) });
    if (p.endsWith('/api/god/me')) return json({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use', 'admin:access'] });
    if (p.endsWith('/api/players/me/wallet')) return json({ ok: true, wallet: { balances: { star: starBal, 'streak-coin': 9 }, recent: [] } });
    if (p.endsWith('/api/wheel/spin') && route.request().method() === 'POST') {
      starBal += 3;
      return json({
        ok: true,
        idempotent: false,
        spin: {
          id: 1, presetId: 'prize-lab', sliceId: 'plab-s2', sliceOrdinal: 1, sliceLabel: '+3 ดาว',
          outcomeType: 'star', outcomeValue: '3', starsGranted: 3, starBalance: starBal,
          itemEntitlement: null, requestId: 'req-e2e', createdAt: Date.now(),
        },
        starBalance: starBal,
        quotaRemaining: null,
        nextAvailableAt: null,
      });
    }
    if (p.includes('/api/wheel/party') && p.endsWith('/share') && route.request().method() === 'POST') {
      return json({ ok: true, code: 'PARTY777' }, 201);
    }
    if (p.endsWith('/api/wheel/party') && route.request().method() === 'POST') {
      const b = JSON.parse(route.request().postData() || '{}');
      return json({ ok: true, preset: b }, 201);
    }
    if (p.endsWith('/api/god/wheels')) {
      return json({ ok: true, ready: false, presets: [], audit: [] });
    }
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

  // 1. Intro dialog -> Play
  await page.locator('[data-testid="ssp-start"]').click();
  await page.locator('[data-testid="star-spin-wheel"]').waitFor({ timeout: 10000 });
  assert.equal(await page.locator('[data-testid="ssp-prob-legend"]').count(), 1, `${name}: prize mode shows % legend`);

  // Capture Prize mode screenshot
  await page.waitForTimeout(300);
  await page.screenshot({ path: shotPath, fullPage: false });

  // 2. Spin prize wheel & verify result card (+3 stars)
  await page.locator('[data-testid="ssp-spin-btn"]').click();
  await page.locator('[data-testid="ssp-result-card"]').waitFor({ timeout: 10000 });
  const resText = await page.locator('[data-testid="ssp-result-card"]').innerText();
  assert.ok(resText.includes('+3'), `${name}: result card shows +3 stars: ${resText}`);
  await page.locator('[data-testid="ssp-result-ok"]').click();

  // 3. Party mode: no % legend, open slice editor, open share QR modal
  await page.locator('[data-testid="ssp-mode-party"]').click();
  assert.equal(await page.locator('[data-testid="ssp-prob-legend"]').count(), 0, `${name}: party mode hides % legend`);
  await page.locator('[data-testid="ssp-party-edit-btn"]').click();
  await page.locator('[data-testid="ssp-party-editor"]').waitFor({ timeout: 5000 });
  await page.locator('[data-testid="ssp-party-share"]').click();
  await page.locator('[data-testid="ssp-share-modal"] svg').waitFor({ timeout: 5000 });
  await page.locator('[data-testid="ssp-share-modal"] .ssp-btn-close').click();

  // 4. God Wheel Editor modal + Test Spin
  await page.locator('[data-testid="ssp-open-god"]').click();
  await page.locator('[data-testid="star-spin-god-admin"]').waitFor({ timeout: 5000 });
  await page.locator('[data-testid="god-test-spin"]').click();
  await page.waitForTimeout(300);

  // Check no horizontal overflow
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 2, `${name}: no horizontal overflow (got ${overflow}px)`);

  await browser.close();
  assert.deepEqual(pageErrors, [], `${name}: page errors`);
  assert.deepEqual(consoleErrors, [], `${name}: console errors`);
  console.log(`OK ${name}: 0 pageErrors, 0 consoleErrors, screenshot -> ${shotPath}`);
}

try {
  await waitForServer(BASE);
  await runViewport('desktop', { width: 1280, height: 800 }, DESKTOP_SHOT, false);
  await runViewport('mobile', { width: 390, height: 844 }, MOBILE_SHOT, true);
} finally {
  if (srv) srv.kill('SIGTERM');
}
