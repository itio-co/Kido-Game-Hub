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


function makeBooks(count) {
  const statuses = ['reading', 'want', 'finished'];
  return Array.from({ length: count }, (_, i) => ({
    id: `shelf-${i}`,
    title: `เล่ม ${i + 1}`,
    author: '',
    category: i % 2 ? 'fiction' : 'nonfiction',
    status: statuses[i % 3],
    ...(statuses[i % 3] === 'reading' ? { percent: 45, page: 120, totalPages: 267 } : {}),
  }));
}

async function setShelfBooks(page, count) {
  await page.evaluate((books) => {
    const save = JSON.parse(localStorage.getItem('nesg.player.v1') || '{}');
    save.player = save.player || {};
    save.player.bookmark = { books };
    localStorage.setItem('nesg.player.v1', JSON.stringify(save));
  }, makeBooks(count));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForRoom(page);
}

async function deselectShelf(page) {
  const miss = page.locator('.room .miss');
  if (await miss.count()) {
    await miss.click({ position: { x: 16, y: 16 }, force: true });
  } else {
    await page.mouse.click(24, 200);
  }
  await page.waitForTimeout(200);
}

async function shotShelf(page, name, { selected = false, spines = 0, extra = 0 } = {}) {
  if (selected) {
    const spot = page.locator('[data-testid="hotspot-bookmark"]');
    await spot.click();
    await page.waitForTimeout(250);
    await page.locator('[data-testid="bookmark-shelf-pill"]').waitFor({ state: 'visible', timeout: 5000 });
  } else {
    await deselectShelf(page);
    assert.equal(await page.locator('[data-testid="bookmark-shelf-pill"]').count(), 0);
  }
  if (spines > 0) {
    const list = page.locator('[data-testid="bookmark-shelf-spines"] .spine');
    await list.first().waitFor({ state: 'visible', timeout: 8000 });
    assert.equal(await list.count(), spines);
  }
  if (extra > 0) {
    const badge = page.locator('[data-testid="bookmark-shelf-badge"]');
    await badge.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal((await badge.innerText()).trim(), `+${extra}`);
  } else {
    assert.equal(await page.locator('[data-testid="bookmark-shelf-badge"]').count(), 0);
  }
  if (selected && spines > 0) {
    const gap = await page.evaluate(() => {
      const pill = document.querySelector('[data-testid="bookmark-shelf-pill"]');
      const bay = document.querySelector('[data-testid="bookmark-shelf-spines"]');
      if (!pill || !bay) return { missing: true };
      const a = pill.getBoundingClientRect();
      const b = bay.getBoundingClientRect();
      const overlap = !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
      return { overlap, pillBottom: a.bottom, bayTop: b.top };
    });
    assert.ok(!gap.missing, 'pill or spines missing');
    assert.ok(!gap.overlap && gap.pillBottom <= gap.bayTop + 0.5, `pill covers spines ${JSON.stringify(gap)}`);
  }
  await shot(page, name);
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
  await setShelfBooks(page, 3);
  await shotShelf(page, `${label}-room-shelf-3.png`, { selected: false, spines: 3 });
  await shotShelf(page, `${label}-room-shelf-3-selected.png`, { selected: true, spines: 3 });
  await shot(page, `${label}-room-shelf-badge.png`);
  if (label === 'phone') {
    await setShelfBooks(page, 8);
    await shotShelf(page, `${label}-room-shelf-8.png`, { selected: false, spines: 8 });
    await shotShelf(page, `${label}-room-shelf-8-selected.png`, { selected: true, spines: 8 });
    await setShelfBooks(page, 10);
    await shotShelf(page, `${label}-room-shelf-10.png`, { selected: false, spines: 8, extra: 2 });
    await shotShelf(page, `${label}-room-shelf-10-selected.png`, { selected: true, spines: 8, extra: 2 });
  }
  await ctx.close();
  console.log(`bookmark.e2e ${label}: ok`);
}

// Phone add-form stays above a simulated software keyboard (minigame-core 1.7.3 installDialogKeyboard).
{
  const W = 412;
  const H = 915;
  const KB = 450;
  const VISIBLE = H - KB;
  const ctx = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    locale: 'th-TH',
  });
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
  await openShelf(page);
  await page.locator('[data-testid="bookmark-add"]').click();
  await page.waitForSelector('[data-testid="bookmark-form"]');
  await page.locator('[data-testid="bookmark-title"]').click();
  const inset = await page.evaluate(({ width, visible }) => {
    window.__NES_VISIBLE_FRAME__ = { top: 0, left: 0, width, height: visible };
    window.dispatchEvent(new Event('nes-visible-frame'));
    window.visualViewport?.dispatchEvent(new Event('resize'));
    return new Promise((resolve) => requestAnimationFrame(() => {
      resolve(document.querySelector('[data-testid="bookmark-form"]')?.getAttribute('data-keyboard-lifted') ?? null);
    }));
  }, { width: W, visible: VISIBLE });
  assert.ok(inset === '1' || inset === 'scroll', `form should lift for the keyboard, got ${inset}`);
  const boxOf = (sel) => page.evaluate(({ sel, visible }) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, fullyVisible: r.top >= -0.5 && r.bottom <= visible + 0.5 && r.height > 0 };
  }, { sel, visible: VISIBLE });
  const titleBox = await boxOf('[data-testid="bookmark-title"]');
  assert.ok(titleBox?.fullyVisible, `title field hidden by keyboard ${JSON.stringify(titleBox)}`);
  await page.locator('[data-testid="bookmark-status-reading"]').click();
  await page.locator('[data-testid="bookmark-page"]').click();
  await page.waitForTimeout(120);
  const pageBox = await boxOf('[data-testid="bookmark-page"]');
  const saveBox = await boxOf('[data-testid="bookmark-save"]');
  assert.ok(pageBox?.fullyVisible, `page field hidden by keyboard ${JSON.stringify(pageBox)}`);
  assert.ok(saveBox?.fullyVisible, `save button hidden by keyboard ${JSON.stringify(saveBox)}`);
  if (SHOTS) {
    await page.evaluate((kb) => {
      const bar = document.createElement('div');
      bar.setAttribute('data-testid', 'e2e-fake-keyboard');
      bar.style.cssText = `position:fixed;left:0;right:0;bottom:0;height:${kb}px;z-index:99999;pointer-events:none;background:linear-gradient(#3a3a40,#1c1c20);color:#eee;display:flex;align-items:center;justify-content:center;font:700 14px sans-serif;letter-spacing:.04em;border-top:1px solid #555`;
      bar.textContent = 'Keyboard';
      document.body.appendChild(bar);
    }, KB);
    await shot(page, 'phone-add-form-keyboard.png');
  }
  await ctx.close();
  console.log('bookmark.e2e keyboard: ok');
}

await browser.close();
console.log('bookmark.e2e: passed');
