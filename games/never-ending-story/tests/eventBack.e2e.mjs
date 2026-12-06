// Event in-scene back sits at the bottom right, not in the shared status bar.
// Hidden while dialogue is open (ปิด dismisses it). Zoom-out / room-back still works.
//   BASE=http://127.0.0.1:4159/ CHROME=/usr/bin/google-chrome-stable node tests/eventBack.e2e.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173/';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';

function flowSave({ screen, history, talkSlug = null }) {
  return JSON.stringify({
    version: 1,
    player: {
      onboardingComplete: true, prologueSeen: true, textSize: 'md', soundEnabled: false,
      calendarTheme: null, decor: {}, room: { calendar: 'original', grandpaPhoto: 'shelf' },
    },
    knowledge: { evidence: [], solvedCaseIds: [], exploreHints: 0 },
    caseState: { facts: {} },
    flow: {
      evidence: [], solved: false, deduced: false, reward: false, poster: false,
      caseDone: false, cleared: false, mapUnlocked: true, difficulty: 'ง่าย',
      played: [], seen: [], levels: { cross: [], jig: [], slide: [] }, bag: [],
      nav: { screen, history, slot: 'now', page: 0, talkSlug, context: 'event', schema: 2, practice: false },
    },
  });
}

const overlaps = (a, b) =>
  a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader'] });

async function open(viewport, save) {
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: viewport.width < 800 ? 2 : 1,
    hasTouch: viewport.width < 800,
    serviceWorkers: 'block',
    locale: 'th-TH',
  });
  const page = await ctx.newPage();
  await page.route('**/api/**', (route) => route.abort());
  await page.addInitScript((s) => {
    localStorage.setItem('nesg.player.v1', s);
    sessionStorage.setItem('seeded', '1');
  }, save);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('game-status-bar').waitFor({ timeout: 20000 });
  return { ctx, page };
}

for (const viewport of [{ width: 412, height: 915 }, { width: 1024, height: 792 }]) {
  {
    const { ctx, page } = await open(viewport, flowSave({
      screen: 'grandma',
      history: ['player-room', 'event-select', 'living-room'],
      talkSlug: 'flow/dialogue/grandma-open',
    }));
    await page.getByTestId('dialog').waitFor({ timeout: 20000 });
    await page.waitForTimeout(400);
    assert.equal(await page.getByTestId('game-status-back').count(), 0, `${viewport.width}: no status-bar back with dialogue`);
    assert.equal(await page.getByTestId('event-back').count(), 0, `${viewport.width}: event back hidden while dialogue is open`);
    const dlg = await page.getByTestId('dialog').boundingBox();
    assert.ok(dlg, 'dialogue visible');
    await page.getByRole('button', { name: 'ปิด' }).click();
    await page.getByTestId('dialog').waitFor({ state: 'hidden', timeout: 5000 });
    const ev = page.getByTestId('event-back');
    await ev.waitFor({ timeout: 5000 });
    const box = await ev.boundingBox();
    assert.ok(box, `${viewport.width}: event back appears after ปิด`);
    assert.ok(box.x + box.width > viewport.width * 0.55, `${viewport.width}: event back on the right`);
    assert.ok(box.y > viewport.height * 0.55, `${viewport.width}: event back at the bottom`);
    const boxOf = async (id) => {
      const loc = page.getByTestId(id);
      return (await loc.count()) ? loc.boundingBox() : null;
    };
    const bag = await boxOf('bag-btn');
    const map = await boxOf('house-map-btn');
    const note = await boxOf('case-notebook');
    for (const [name, other] of [['bag', bag], ['map', map], ['notebook', note]]) {
      if (other) assert.ok(!overlaps(box, other), `${viewport.width}: event back overlaps ${name}`);
    }
    await ev.click();
    await page.waitForTimeout(700);
    const title = (await page.getByTestId('game-status-title').innerText()).replace(/\s+/g, ' ');
    assert.ok(!title.includes('ยายมะลิ') && !title.includes('ย่ามะลิ'), `${viewport.width}: back zooms out of grandma (title=${title})`);
    assert.equal(await page.getByTestId('game-status-back').count(), 0, `${viewport.width}: still no status-bar back in the room`);
    assert.equal(await page.getByTestId('event-back').count(), 1, `${viewport.width}: event back remains in the room`);
    await ctx.close();
    console.log(`eventBack dialogue+zoom e2e ok at ${viewport.width}x${viewport.height}`);
  }

  {
    const { ctx, page } = await open(viewport, flowSave({
      screen: 'living-room',
      history: ['player-room', 'event-select', 'living-room'],
    }));
    await page.waitForSelector('.stage', { timeout: 20000 });
    await page.waitForTimeout(400);
    const ev = page.getByTestId('event-back');
    await ev.waitFor({ timeout: 10000 });
    const box = await ev.boundingBox();
    assert.ok(box, `${viewport.width}: room event back visible`);
    assert.ok(box.x + box.width > viewport.width * 0.55, `${viewport.width}: room event back on the right`);
    assert.ok(box.y > viewport.height * 0.55, `${viewport.width}: room event back at the bottom`);
    // On a wide dock the icons live in the side panels; on a phone they share the bottom row.
    const bagLoc = page.getByTestId('bag-btn');
    const bag = (await bagLoc.count()) ? await bagLoc.boundingBox() : null;
    if (bag) assert.ok(!overlaps(box, bag), `${viewport.width}: room event back overlaps bag`);
    const subLoc = page.locator('.flow-sub');
    const sub = (await subLoc.count()) ? await subLoc.boundingBox() : null;
    if (sub) assert.ok(!overlaps(box, sub), `${viewport.width}: room event back overlaps the scene caption`);
    await ctx.close();
    console.log(`eventBack room e2e ok at ${viewport.width}x${viewport.height}`);
  }
}

await browser.close();
console.log('eventBack e2e ok');
