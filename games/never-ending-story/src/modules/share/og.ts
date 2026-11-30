/** Dynamic share-card PNG (1200×630) with a centered crop-safe layout, plus an SVG fallback. */
import { displayShareName, localeOfSetting, type ShareSettingV1, type ShareStats } from './contract';
import { addTable, emptyTables, lookup, type Locale } from '../../lib/i18nCore';
import { blendPixel, drawText, fitText, loadAtlas, textWidth } from './ogFont';
import thShare from './locales/th.json';
import enShare from './locales/en.json';

const ogTables = emptyTables();
addTable(ogTables, 'th', thShare);
addTable(ogTables, 'en', enShare);

function ogT(locale: Locale, key: string, vars?: Record<string, string | number>): string {
  return lookup(ogTables, locale, key, vars);
}

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
/** Tightest common crop (4:5 at full 630px height). Key content stays inside this column. */
export const OG_SAFE_W = 504;
export const OG_SAFE_X = (OG_WIDTH - OG_SAFE_W) / 2;
export const OG_SAFE_PAD = 28;
export const OG_CONTENT_W = OG_SAFE_W - OG_SAFE_PAD * 2;
export const OG_CX = OG_WIDTH / 2;

export type OgInput = {
  name: string;
  hideName?: boolean;
  stats: ShareStats;
  setting: ShareSettingV1;
};

export function ogTitle(input: OgInput): string {
  const locale = localeOfSetting(input.setting);
  return ogT(locale, 'share.og.invite', { name: displayShareName(input.name, input.hideName, locale) });
}

export function ogDescription(input: OgInput): string {
  const locale = localeOfSetting(input.setting);
  const score = input.stats.score.toLocaleString('en-US');
  const game = gameLabel(locale, input.setting);
  const bits = [ogT(locale, 'share.og.score', { score }), game, diffLabel(locale, input.setting.level)];
  if (input.stats.wpm != null) bits.push(`${Math.round(input.stats.wpm)} WPM`);
  return ogT(locale, 'share.og.footer', { bits: bits.join(' · ') });
}

export function gameLabel(locale: Locale, setting: ShareSettingV1): string {
  if (setting.module === 'challenge' && setting.variant) {
    const fromVariant = ogT(locale, `share.game.${setting.variant}`);
    if (fromVariant !== `share.game.${setting.variant}`) return fromVariant;
  }
  const fromModule = ogT(locale, `share.game.${setting.module}`);
  if (fromModule !== `share.game.${setting.module}`) return fromModule;
  return setting.module;
}

export function diffLabel(locale: Locale, level: string): string {
  const key = `share.diff.${level.toLowerCase()}`;
  const t = ogT(locale, key);
  return t === key ? level : t;
}

/** Tiny 5×7 glyphs for 0-9 A-Z and a few punctuation marks (bit rows, MSB left, 5 bits). */
const FONT: Record<string, number[]> = {
  ' ': [0, 0, 0, 0, 0, 0, 0],
  '0': [14, 17, 19, 21, 25, 17, 14],
  '1': [4, 12, 4, 4, 4, 4, 14],
  '2': [14, 17, 1, 2, 4, 8, 31],
  '3': [14, 17, 1, 6, 1, 17, 14],
  '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 30, 1, 1, 17, 14],
  '6': [14, 17, 16, 30, 17, 17, 14],
  '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 17, 14],
  A: [14, 17, 17, 31, 17, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 19, 17, 17, 14],
  H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14],
  J: [1, 1, 1, 1, 17, 17, 14],
  K: [17, 18, 20, 24, 20, 18, 17],
  L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17],
  N: [17, 25, 21, 19, 17, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13],
  R: [30, 17, 17, 30, 20, 18, 17],
  S: [14, 17, 16, 14, 1, 17, 14],
  T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 21, 10],
  X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4],
  Z: [31, 1, 2, 4, 8, 16, 31],
  ':': [0, 4, 4, 0, 4, 4, 0],
  '.': [0, 0, 0, 0, 0, 4, 4],
  ',': [0, 0, 0, 0, 4, 4, 8],
  '-': [0, 0, 0, 14, 0, 0, 0],
  '+': [0, 4, 4, 31, 4, 4, 0],
  '!': [4, 4, 4, 4, 4, 0, 4],
  "'": [4, 4, 8, 0, 0, 0, 0],
  '*': [0, 10, 4, 31, 4, 10, 0],
  '/': [1, 1, 2, 4, 8, 16, 16],
};

function hexToRgb(h: string): [number, number, number] {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}

function fillRect(px: Uint8Array, x: number, y: number, rw: number, rh: number, color: string, W = OG_WIDTH, H = OG_HEIGHT): void {
  const [r, g, b] = hexToRgb(color);
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(W, Math.floor(x + rw));
  const y1 = Math.min(H, Math.floor(y + rh));
  for (let yy = y0; yy < y1; yy++) {
    let i = (yy * W + x0) * 4;
    for (let xx = x0; xx < x1; xx++, i += 4) {
      px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255;
    }
  }
}

function fillRoundRect(px: Uint8Array, x: number, y: number, rw: number, rh: number, rad: number, color: string): void {
  const [r, g, b] = hexToRgb(color);
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(OG_WIDTH, Math.floor(x + rw));
  const y1 = Math.min(OG_HEIGHT, Math.floor(y + rh));
  const cx0 = x + rad;
  const cy0 = y + rad;
  const cx1 = x + rw - rad;
  const cy1 = y + rh - rad;
  const r2 = rad * rad;
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      let inside = true;
      if (xx < cx0 && yy < cy0) inside = (xx - cx0) ** 2 + (yy - cy0) ** 2 <= r2;
      else if (xx > cx1 && yy < cy0) inside = (xx - cx1) ** 2 + (yy - cy0) ** 2 <= r2;
      else if (xx < cx0 && yy > cy1) inside = (xx - cx0) ** 2 + (yy - cy1) ** 2 <= r2;
      else if (xx > cx1 && yy > cy1) inside = (xx - cx1) ** 2 + (yy - cy1) ** 2 <= r2;
      if (!inside) continue;
      const i = (yy * OG_WIDTH + xx) * 4;
      px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255;
    }
  }
}

function strokeRoundRect(px: Uint8Array, x: number, y: number, rw: number, rh: number, rad: number, color: string, t = 6): void {
  fillRoundRect(px, x, y, rw, rh, rad, color);
  fillRoundRect(px, x + t, y + t, rw - t * 2, rh - t * 2, Math.max(0, rad - t), '#0a2c3e');
}

function pixelTextWidth(text: string, scale: number): number {
  return text.length * 6 * scale;
}

function blitPixelText(px: Uint8Array, text: string, x: number, y: number, scale: number, color: string): number {
  let cx = x;
  for (const ch of text.toUpperCase()) {
    const g = FONT[ch] ?? FONT[' '];
    for (let row = 0; row < 7; row++) {
      const bits = g![row]!;
      for (let col = 0; col < 5; col++) {
        if (bits & (1 << (4 - col))) fillRect(px, cx + col * scale, y + row * scale, scale, scale, color);
      }
    }
    cx += 6 * scale;
  }
  return cx - x;
}

function blitPixelTextCentered(px: Uint8Array, text: string, cx: number, y: number, scale: number, color: string): number {
  const w = pixelTextWidth(text, scale);
  return blitPixelText(px, text, Math.round(cx - w / 2), y, scale, color);
}

function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function u32(n: number): Uint8Array {
  return new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const typ = new TextEncoder().encode(type);
  const body = new Uint8Array(typ.length + data.length);
  body.set(typ, 0); body.set(data, typ.length);
  const out = new Uint8Array(4 + body.length + 4);
  out.set(u32(data.length), 0);
  out.set(body, 4);
  out.set(u32(crc32(body)), 4 + body.length);
  return out;
}

async function deflate(raw: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate');
  const w = cs.writable.getWriter();
  await w.write(raw as unknown as BufferSource);
  await w.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}

async function encodePng(px: Uint8Array, w = OG_WIDTH, h = OG_HEIGHT): Promise<Uint8Array> {
  const raw = new Uint8Array((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    const dest = y * (w * 4 + 1);
    raw[dest] = 0;
    raw.set(px.subarray(y * w * 4, (y + 1) * w * 4), dest + 1);
  }
  const ihdr = new Uint8Array(13);
  ihdr.set(u32(w), 0); ihdr.set(u32(h), 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const idat = await deflate(raw);
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const parts = [sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', new Uint8Array())];
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function drawBackground(px: Uint8Array): void {
  fillRect(px, 0, 0, OG_WIDTH, OG_HEIGHT, '#06212f');
  // Soft vertical vignette + faint scanlines on the wings.
  for (let y = 0; y < OG_HEIGHT; y++) {
    const v = y / (OG_HEIGHT - 1);
    const a = Math.round(40 * (1 - Math.sin(v * Math.PI)));
    for (let x = 0; x < OG_WIDTH; x++) {
      const wing = x < OG_SAFE_X || x >= OG_SAFE_X + OG_SAFE_W;
      const edge = Math.min(x, OG_WIDTH - 1 - x) / 220;
      const wa = wing ? Math.round(28 * (1 - Math.min(1, edge))) : 0;
      if (a > 0) blendPixel(px, OG_WIDTH, OG_HEIGHT, x, y, 2, 10, 16, a);
      if (wa > 0) blendPixel(px, OG_WIDTH, OG_HEIGHT, x, y, 8, 36, 52, wa);
      if (wing && y % 4 === 0) blendPixel(px, OG_WIDTH, OG_HEIGHT, x, y, 57, 224, 255, 10);
    }
  }
  // Decorative cyan corner ticks on the wide 1.91:1 frame.
  const tick = 56;
  const tw = 6;
  for (const [x, y, dx, dy] of [
    [28, 28, 1, 1],
    [OG_WIDTH - 28, 28, -1, 1],
    [28, OG_HEIGHT - 28, 1, -1],
    [OG_WIDTH - 28, OG_HEIGHT - 28, -1, -1],
  ] as const) {
    fillRect(px, dx < 0 ? x - tick : x, y - (tw - 1) / 2, tick, tw, '#39e0ff');
    fillRect(px, x - (tw - 1) / 2, dy < 0 ? y - tick : y, tw, tick, '#39e0ff');
  }
  // Center card (1:1-friendly frame; text stays in the narrower 4:5 column).
  const cardX = (OG_WIDTH - 630) / 2;
  const cardY = 16;
  strokeRoundRect(px, cardX, cardY, 630, OG_HEIGHT - 32, 28, '#39e0ff', 6);
}

function drawNesMark(px: Uint8Array, cx: number, y: number): void {
  const scale = 4;
  const label = 'NES';
  const w = pixelTextWidth(label, scale) + 20;
  const h = 7 * scale + 16;
  fillRoundRect(px, cx - w / 2, y, w, h, 10, '#0d3a4e');
  // inner cyan border
  const t = 3;
  fillRoundRect(px, cx - w / 2, y, w, t, 0, '#39e0ff');
  fillRoundRect(px, cx - w / 2, y + h - t, w, t, 0, '#39e0ff');
  fillRect(px, cx - w / 2, y, t, h, '#39e0ff');
  fillRect(px, cx + w / 2 - t, y, t, h, '#39e0ff');
  blitPixelTextCentered(px, label, cx, y + 8, scale, '#39e0ff');
}

function extrasLine(stats: ShareStats): string {
  const parts: string[] = [];
  const sec = Math.max(0, Math.round(stats.timeMs / 1000));
  if (sec > 0) parts.push(`${sec}s`);
  if (stats.wpm != null) parts.push(`${Math.round(stats.wpm)} WPM`);
  if (stats.accuracy != null) parts.push(`${Math.round(stats.accuracy)}%`);
  return parts.join('  ·  ');
}

export async function renderOgBitmap(input: OgInput): Promise<{ width: number; height: number; pixels: Uint8Array }> {
  const atlas = await loadAtlas();
  const px = new Uint8Array(OG_WIDTH * OG_HEIGHT * 4);
  fillRect(px, 0, 0, OG_WIDTH, OG_HEIGHT, '#06212f');
  drawBackground(px);

  const locale = localeOfSetting(input.setting);
  const cx = OG_CX;
  const maxW = OG_CONTENT_W;

  drawNesMark(px, cx, 36);

  const brand = ogT(locale, 'share.og.brand');
  const brandSub = ogT(locale, 'share.og.brandSub');
  drawText(px, OG_WIDTH, OG_HEIGHT, atlas, brand, cx, 116, 28, '#eaf6ff', 'center');
  if (brandSub && brandSub !== 'share.og.brandSub') {
    drawText(px, OG_WIDTH, OG_HEIGHT, atlas, brandSub, cx, 148, 18, '#9ad8ea', 'center');
  }

  const mode = ogT(locale, 'share.og.mode');
  const modeW = Math.min(maxW, textWidth(mode, 22) + 36);
  fillRoundRect(px, cx - modeW / 2, 166, modeW, 36, 18, '#12485c');
  drawText(px, OG_WIDTH, OG_HEIGHT, atlas, mode, cx, 192, 22, '#39e0ff', 'center');

  const game = gameLabel(locale, input.setting);
  const diff = diffLabel(locale, input.setting.level);
  const mid = `${game}  ·  ${diff}`;
  const midFit = fitText(mid, maxW, 26, 18);
  drawText(px, OG_WIDTH, OG_HEIGHT, atlas, midFit.text, cx, 234, midFit.size, '#9ad8ea', 'center');

  const score = input.stats.score.toLocaleString('en-US');
  let scoreScale = 16;
  while (pixelTextWidth(score, scoreScale) > maxW && scoreScale > 8) scoreScale -= 1;
  const scoreTop = 258;
  blitPixelTextCentered(px, score, cx, scoreTop, scoreScale, '#ffcf4a');

  const points = ogT(locale, 'share.og.points');
  const pointsY = scoreTop + 7 * scoreScale + 36;
  drawText(px, OG_WIDTH, OG_HEIGHT, atlas, points, cx, pointsY, 22, '#eaf6ff', 'center');

  const extras = extrasLine(input.stats);
  if (extras) drawText(px, OG_WIDTH, OG_HEIGHT, atlas, extras, cx, pointsY + 36, 18, '#9ad8ea', 'center');

  const rawName = displayShareName(input.name, input.hideName, locale);
  const nameFit = fitText(rawName, maxW, 26, 16);
  drawText(px, OG_WIDTH, OG_HEIGHT, atlas, nameFit.text, cx, 520, nameFit.size, '#eaf6ff', 'center');

  const cta = ogT(locale, 'share.og.cta');
  const ctaFit = fitText(cta, maxW, 22, 16);
  drawText(px, OG_WIDTH, OG_HEIGHT, atlas, ctaFit.text, cx, 568, ctaFit.size, '#39e0ff', 'center');

  return { width: OG_WIDTH, height: OG_HEIGHT, pixels: px };
}

export async function renderOgPng(input: OgInput): Promise<Uint8Array> {
  const { pixels, width, height } = await renderOgBitmap(input);
  return encodePng(pixels, width, height);
}

export function renderOgSvg(input: OgInput): string {
  const locale = localeOfSetting(input.setting);
  const name = displayShareName(input.name, input.hideName, locale);
  const score = input.stats.score.toLocaleString('en-US');
  const game = gameLabel(locale, input.setting);
  const diff = diffLabel(locale, input.setting.level);
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const extras = extrasLine(input.stats);
  return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#06212f"/><rect x="285" y="16" width="630" height="598" rx="28" fill="#0a2c3e" stroke="#39e0ff" stroke-width="6"/><text x="600" y="80" text-anchor="middle" fill="#39e0ff" font-size="28" font-family="Itim, 'Noto Sans Thai', 'Noto Sans', sans-serif">NES</text><text x="600" y="120" text-anchor="middle" fill="#eaf6ff" font-size="28" font-family="Itim, 'Noto Sans Thai', 'Noto Sans', sans-serif">${esc(ogT(locale, 'share.og.brand'))}</text><text x="600" y="200" text-anchor="middle" fill="#39e0ff" font-size="24" font-family="Itim, 'Noto Sans Thai', 'Noto Sans', sans-serif">${esc(ogT(locale, 'share.og.mode'))}</text><text x="600" y="240" text-anchor="middle" fill="#9ad8ea" font-size="26" font-family="Itim, 'Noto Sans Thai', 'Noto Sans', sans-serif">${esc(game)} · ${esc(diff)}</text><text x="600" y="400" text-anchor="middle" fill="#ffcf4a" font-size="120" font-family="Itim, 'Noto Sans', sans-serif" font-weight="700">${esc(score)}</text><text x="600" y="450" text-anchor="middle" fill="#eaf6ff" font-size="24" font-family="Itim, 'Noto Sans Thai', 'Noto Sans', sans-serif">${esc(ogT(locale, 'share.og.points'))}${extras ? ' · ' + esc(extras) : ''}</text><text x="600" y="520" text-anchor="middle" fill="#eaf6ff" font-size="26" font-family="Itim, 'Noto Sans Thai', 'Noto Sans', sans-serif">${esc(name)}</text><text x="600" y="570" text-anchor="middle" fill="#39e0ff" font-size="24" font-family="Itim, 'Noto Sans Thai', 'Noto Sans', sans-serif">${esc(ogT(locale, 'share.og.cta'))}</text></svg>`;
}
