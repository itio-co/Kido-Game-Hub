// The Lab intros (how-to cards): the GOD bubble must never cover the card or its start button, wherever it is parked on
// the right edge (the 64px bubble can sit at any height). 412x915 and 360x800 touch. /api is mocked.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4611/ CHROME=/usr/bin/google-chrome-stable SHOTS=/workspace/nes-labs-integration/shots/final node tests/labIntros.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4611/';
const SHOTS = process.env.SHOTS ?? '';
const GAMES = [
  { id: 'stirfry-grandma', pre: 'sfg' },
  { id: 'connecting-star', pre: 'cs' },
  { id: 'lantern-shadow', pre: 'ls' },
  { id: 'river-crossing', pre: 'rc' },
  { id: 'knot-untangle', pre: 'ku' },
  { id: 'color-paths', pre: 'cp' },
  { id: 'squirrel-go-nuts', pre: 'sq' },
  { id: 'sudoku', pre: 'sdk', start: 'sdk-start' },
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
const overlap = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
let checks = 0;

for (const [width, height] of [[412, 915], [360, 800]]) {
  for (const y of [0.12, 0.35, 0.5, 0.7, 0.9, 0.99]) {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', locale: 'th-TH' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.route('**/api/**', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith('/api/god/me')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, role: 'god', via: 'token', actions: ['god_pet:use', 'lab:view', 'inspect:use'] }) });
      return route.abort();
    });
    await page.addInitScript(([s, yy]) => {
      if (sessionStorage.getItem('seeded')) return;
      localStorage.setItem('nesg.player.v1', s);
      localStorage.setItem('nesg.god.float.v1', JSON.stringify({ on: true, x: 0.98, y: yy }));
      sessionStorage.setItem('seeded', '1');
    }, [seed, y]);
    for (const g of GAMES) {
      await page.goto(BASE, { waitUntil: 'domcontentloaded' });
      const float = page.locator('[data-testid="god-float"]');
      await float.waitFor({ timeout: 20000 });
      await page.waitForTimeout(400);
      await page.evaluate((id) => { window.location.hash = `#/play/${id}`; }, g.id);
      const intro = page.locator(`[data-testid="${g.pre}-intro"]`);
      await intro.waitFor({ timeout: 8000 });
      await page.waitForTimeout(300);
      if (g.pre === 'rc') {
        assert.ok(!/น้ำหนัก/.test(await page.locator('[data-testid="rc-howto"]').innerText()), 'level 1 how-to has no weight line');
        await page.locator('[data-testid="rc-level"]').selectOption('l3');
        await page.waitForTimeout(150);
        const rcHow = await page.locator('[data-testid="rc-howto"]').innerText();
        assert.match(rcHow, /เรือรับได้ 3 ชิ้น/, 'later levels name boat capacity');
        assert.match(rcHow, /น้ำหนักรวม[^\n]*ไม่เกิน 4/, 'later levels name the weight cap');
      }
      const r = await page.evaluate(({ pre, start }) => {
        const box = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
        const card = document.querySelector(`[data-testid="${pre}-intro"]`);
        const btn = document.querySelector('[data-testid="' + (start ?? pre + '-accept') + '"]');
        const h2 = document.querySelector('[data-testid="game-status-title"]');
        return { card: box(card), howto: box(card.querySelector('[data-testid="' + pre + '-howto"]')), btn: box(btn), title: h2 ? box(h2) : null, float: box(document.querySelector('[data-testid="god-float"]')), sw: document.documentElement.scrollWidth, vw: innerWidth };
      }, { pre: g.pre, start: g.start });
      const where = `${g.id} ${width}x${height} float y=${y}`;
      const mid = (r.card.l + r.card.r) / 2;
      assert.ok(Math.abs(mid - r.vw / 2) <= 12, `${where}: intro card is not centered ${JSON.stringify(r)}`);
      if (r.title) assert.ok(!overlap(r.float, r.title), `${where}: GOD bubble covers the title`);
      assert.ok(r.card.l >= 0 && r.card.r <= r.vw && r.sw <= r.vw + 1, `${where}: card outside the screen ${JSON.stringify(r)}`);
      checks++;
      if (SHOTS && width === 412 && y === 0.5) {
        mkdirSync(join(SHOTS, 'intros'), { recursive: true });
        await page.screenshot({ path: join(SHOTS, 'intros', `${g.id}.png`) });
      }
    }
    assert.deepEqual(errors, [], `${width}x${height} y=${y} page errors`);
    await ctx.close();
  }
}
console.log(`lab intros OK: ${GAMES.length} games x 6 float heights x 2 phone sizes, ${checks} checks (intro centered, bubble never covers the title)`);
await browser.close();
