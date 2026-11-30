// Book Mark: add a reading book from the room bookshelf, then reload and check it persists.
// Not in `npm test` (needs a browser and a static server):
//   BASE=http://127.0.0.1:4173/ CHROME=/usr/bin/google-chrome-stable SHOTS=/path node tests/bookmark.e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS ?? '';
const TITLE = 'แฮร์รี่ พอตเตอร์ กับศิลาอาถรรพ์';

function seed() {
  return JSON.stringify({
    version: 1,
    player: {
      onboardingComplete: true,
      prologueSeen: true,
      textSize: 'md',
      soundEnabled: false,
      locale: 'th',
      localeSource: 'user',
      calendarTheme: null,
      decor: {},
      room: { calendar: 'original', grandpaPhoto: 'shelf' },
    },
    knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
    caseState: { facts: {} },
    flow: {
      evidence: [],
      solved: false,
      deduced: false,
      reward: false,
      poster: false,
      caseDone: false,
      cleared: false,
      difficulty: 'medium',
      played: [],
      seen: [],
      levels: { cross: [], jig: [], slide: [] },
      nav: {
        screen: 'player-room',
        history: [],
        slot: 'now',
        page: 0,
        talkSlug: null,
        context: 'hub',
        schema: 2,
        practice: false,
      },
    },
  });
}

async function openShelf(page) {
  const spot = page.locator('[data-testid="hotspot-bookmark"]');
  await spot.waitFor({ state: 'visible', timeout: 15000 });
  if (await page.locator('[data-testid="bookmark-game"]').count()) return;
  await spot.click();
  await page.waitForTimeout(200);
  if (await page.locator('[data-testid="bookmark-game"]').count()) return;
  await spot.click();
  await page.waitForSelector('[data-testid="bookmark-game"]', { timeout: 8000 });
}

async function waitForRoom(page) {
  await page.waitForFunction(() => !document.querySelector('.stage.is-fading'), { timeout: 8000 }).catch(() => {});
  await page.waitForSelector('.room .backdrop', { timeout: 15000 });
  await page.waitForFunction(() => {
    const img = document.querySelector('.room .backdrop');
    if (!(img instanceof HTMLImageElement)) return false;
    const box = img.getBoundingClientRect();
    const fading = document.querySelector('.stage.is-fading');
    return !fading && img.complete && img.naturalWidth > 0 && box.width > 100 && box.height > 100;
  });
  await page.waitForTimeout(200);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--no-sandbox', '--use-gl=swiftshader'],
});

async function shot(page, name) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, name), type: 'png' });
}

const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, locale: 'th-TH' };
const desk = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: 'th-TH' };

for (const [label, opts] of [['phone', phone], ['desktop', desk]]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  await page.route('**/api/**', (route) => route.abort());
  await page.addInitScript(([s]) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('nesg.player.v1', s);
      sessionStorage.setItem('seeded', '1');
    }
  }, [seed()]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitForRoom(page);
  await page.locator('[data-testid="hotspot-bookmark"]').waitFor({ state: 'visible', timeout: 8000 });
  await page.locator('[data-testid="hotspot-bookmark"]').click();
  await page.waitForTimeout(300);
  await shot(page, `${label}-room-shelf.png`);

  await openShelf(page);
  await shot(page, `${label}-list-empty.png`);

  await page.locator('[data-testid="bookmark-add"]').click();
  await page.waitForSelector('[data-testid="bookmark-form"]');
  await shot(page, `${label}-add-form.png`);
  await page.locator('[data-testid="bookmark-title"]').fill(TITLE);
  await page.locator('[data-testid="bookmark-author"]').fill('J.K. Rowling');
  await page.locator('[data-testid="bookmark-category"]').selectOption('fiction');
  await page.locator('[data-testid="bookmark-status-reading"]').click();
  await page.locator('[data-testid="bookmark-page"]').fill('120');
  await page.locator('[data-testid="bookmark-total"]').fill('267');
  await shot(page, `${label}-reading-progress.png`);
  await page.locator('[data-testid="bookmark-save"]').click();
  const list = page.locator('[data-testid="bookmark-list"]');
  await list.waitFor({ state: 'visible', timeout: 5000 });
  const body = await list.innerText();
  assert.ok(body.includes(TITLE), body);
  assert.ok(body.includes('45%'), body);
  assert.ok(body.includes('120'), body);
  await page.locator('[data-testid="bookmark-filter-fiction"]').click();
  await shot(page, `${label}-category-filter.png`);
  assert.equal(await list.innerText().then((t) => t.includes(TITLE)), true);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="bookmark-game"], [data-testid="hotspot-bookmark"], .room .backdrop', { timeout: 20000 });
  await page.waitForTimeout(600);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('nesg.player.v1') || '{}'));
  const books = saved?.player?.bookmark?.books ?? [];
  assert.equal(books.length, 1, JSON.stringify(books));
  assert.equal(books[0].title, TITLE);
  assert.equal(books[0].status, 'reading');
  assert.equal(books[0].percent, 45);
  assert.equal(books[0].page, 120);
  assert.equal(books[0].totalPages, 267);
  if (await page.locator('[data-testid="bookmark-game"]').count() === 0) {
    await openShelf(page);
  }
  const again = await page.locator('[data-testid="bookmark-list"]').innerText();
  assert.ok(again.includes(TITLE), again);
  assert.ok(again.includes('45%'), again);
  assert.ok(again.includes('120'), again);
  await page.locator('[data-testid="bookmark-exit"]').click();
  await waitForRoom(page);
  const badge = page.locator('[data-testid="bookmark-shelf-badge"]');
  await badge.waitFor({ state: 'visible', timeout: 8000 });
  assert.equal((await badge.innerText()).trim(), '1');
  await page.locator('[data-testid="hotspot-bookmark"]').click();
  await page.waitForTimeout(300);
  await shot(page, `${label}-room-shelf-badge.png`);
  await ctx.close();
  console.log(`bookmark.e2e ${label}: ok`);
}

await browser.close();
console.log('bookmark.e2e: passed');
