// GOD float menu must stay fully inside the viewport and clear of the top HUD.
// Not in `npm test` (needs a browser and a static or Vite server):
//   BASE=http://127.0.0.1:4173/ CHROME=/usr/bin/google-chrome-stable SHOTS=/tmp/god-menu \
//     node tests/godMenuViewport.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const PREFIX = process.env.SHOT_PREFIX ?? 'after';
const ASSERT = process.env.ASSERT !== '0';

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

const VIEWPORTS = [
  { name: '360x640', width: 360, height: 640, mobile: true },
  { name: '390x844', width: 390, height: 844, mobile: true },
  { name: '473x1024', width: 473, height: 1024, mobile: true },
  { name: '844x390', width: 844, height: 390, mobile: true },
  { name: '1440x900', width: 1440, height: 900, mobile: false },
];

const POSITIONS = [
  { name: 'top-right', x: 0.92, y: 0.04 },
  { name: 'default', x: 0.78, y: 0.62 },
  { name: 'top-left', x: 0.08, y: 0.04 },
  { name: 'bottom-right', x: 0.92, y: 0.88 },
];

const ROLES = ['god', 'super_god'];

const BUTTONS = {
  god: ['god-float-inspect', 'god-float-wishes', 'god-float-wish'],
  super_god: ['god-float-admin', 'god-float-inspect', 'god-float-wishes', 'god-float-wish'],
};

function almostInside(box, vw, vh, label) {
  assert.ok(box, `${label}: missing box`);
  assert.ok(box.x >= -0.5, `${label}: left ${box.x}`);
  assert.ok(box.y >= -0.5, `${label}: top ${box.y}`);
  assert.ok(box.x + box.width <= vw + 0.5, `${label}: right ${box.x + box.width} > ${vw}`);
  assert.ok(box.y + box.height <= vh + 0.5, `${label}: bottom ${box.y + box.height} > ${vh}`);
}

function clearOf(a, b, label) {
  const apart =
    a.x + a.width <= b.x + 0.5 ||
    b.x + b.width <= a.x + 0.5 ||
    a.y + a.height <= b.y + 0.5 ||
    b.y + b.height <= a.y + 0.5;
  assert.ok(apart, `${label}: overlaps HUD ${JSON.stringify({ button: a, hud: b })}`);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--no-sandbox', '--use-gl=swiftshader'],
});

let failed = 0;

for (const vp of VIEWPORTS) {
  for (const role of ROLES) {
    for (const pos of POSITIONS) {
      const label = `${vp.name} ${role} ${pos.name}`;
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: vp.mobile ? 2 : 1,
        hasTouch: true,
        isMobile: vp.mobile,
      });
      const page = await ctx.newPage();
      try {
        await page.route('**/api/**', async (route) => {
          const url = new URL(route.request().url());
          if (url.pathname.endsWith('/api/god/me')) {
            const actions = role === 'super_god'
              ? ['god_pet:use', 'admin:access', 'inspect:use', 'wishes:read', 'wishes:create']
              : ['god_pet:use', 'admin:access', 'inspect:use', 'wishes:read', 'wishes:create'];
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role, via: 'token', actions }) });
          }
          if (url.pathname.endsWith('/api/players/me')) {
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role }) });
          }
          return route.abort();
        });

        await page.addInitScript(([s, float, asGod]) => {
          if (sessionStorage.getItem('seeded')) return;
          localStorage.setItem('nesg.player.v1', s);
          localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: float.x, y: float.y }));
          if (asGod) localStorage.setItem('nesg.playerToken.v1', 'e2e-god-fixture');
          sessionStorage.setItem('seeded', '1');
        }, [seed, pos, role === 'god']);

        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        const float = page.locator('[data-testid="god-float"]');
        const menu = page.locator('[data-testid="god-float-menu"]');
        await float.waitFor({ timeout: 20000 });
        await page.waitForTimeout(200);
        await float.tap();
        await menu.waitFor({ state: 'visible', timeout: 3000 });
        // Placement is applied after tick + rAF.
        await page.waitForTimeout(50);

        if (SHOTS) {
          mkdirSync(SHOTS, { recursive: true });
          const path = join(SHOTS, `${PREFIX}-${vp.name}-${role}-${pos.name}.png`);
          await page.screenshot({ path, type: 'png', fullPage: false });
        }

        if (ASSERT) {
          const hud = await page.locator('header.hud').boundingBox();
          assert.ok(hud, `${label}: missing HUD`);
          almostInside(await menu.boundingBox(), vp.width, vp.height, `${label} menu`);
          for (const id of BUTTONS[role]) {
            const box = await page.locator(`[data-testid="${id}"]`).boundingBox();
            almostInside(box, vp.width, vp.height, `${label} ${id}`);
            clearOf(box, hud, `${label} ${id}`);
          }
        }
        console.log(`ok ${label}`);
      } catch (error) {
        failed++;
        console.error(`FAIL ${label}: ${error instanceof Error ? error.message : error}`);
        if (SHOTS) {
          mkdirSync(SHOTS, { recursive: true });
          const path = join(SHOTS, `${PREFIX}-FAIL-${vp.name}-${role}-${pos.name}.png`);
          try { await page.screenshot({ path, type: 'png', fullPage: false }); } catch { /* ignore */ }
        }
      } finally {
        await ctx.close();
      }
    }
  }
}

await browser.close();
if (failed) {
  console.error(`godMenuViewport e2e: ${failed} failed`);
  process.exit(1);
}
console.log('godMenuViewport e2e: passed');
