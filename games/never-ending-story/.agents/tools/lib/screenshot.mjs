// 390×844 live screenshot of the NES room. Aborts /api/ so no server players are created.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE ?? 'https://games.itio.space/never/';
const OUT = process.env.OUT ?? '/tmp/nes-live-390x844.png';
const CHROME = process.env.CHROME || undefined;
const WIDTH = Number(process.env.WIDTH ?? 390);
const HEIGHT = Number(process.env.HEIGHT ?? 844);

if (/\/dev\/never/.test(BASE) && process.env.ALLOW_DEV !== '1') {
  console.error(`error: refusing ${BASE} (prod live check only; set ALLOW_DEV=1 to override)`);
  process.exit(1);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.route('**/api/**', (route) => route.abort());
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForSelector('.room .backdrop', { timeout: 30000 });
await page.waitForTimeout(800);
let version = null;
try {
  version = (await page.locator('[data-testid="version-badge"]').innerText()).trim();
} catch {
  version = null;
}
await page.screenshot({ path: OUT, fullPage: false });
await browser.close();
const meta = { base: BASE, viewport: [WIDTH, HEIGHT], screenshot: OUT, version, pageErrors: errors };
fs.writeFileSync(OUT.replace(/\.png$/i, '.json'), JSON.stringify(meta, null, 2) + '\n');
console.log(JSON.stringify(meta));
