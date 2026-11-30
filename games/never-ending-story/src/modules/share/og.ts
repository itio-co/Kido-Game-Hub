/** Dynamic share-card PNG (1200×630) plus the SVG used as a fallback description. */
import { displayShareName, localeOfSetting, type ShareSettingV1, type ShareStats } from './contract';
import { addTable, emptyTables, lookup, type Locale } from '../../lib/i18nCore';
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
  const game = input.setting.module;
  const bits = [ogT(locale, 'share.og.score', { score }), game, input.setting.level];
  if (input.stats.wpm != null) bits.push(`${Math.round(input.stats.wpm)} WPM`);
  return ogT(locale, 'share.og.footer', { bits: bits.join(' · ') });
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

function fillRect(px: Uint8Array, w: number, x: number, y: number, rw: number, rh: number, color: string, W = OG_WIDTH, H = OG_HEIGHT): void {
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

function blitText(px: Uint8Array, text: string, x: number, y: number, scale: number, color: string): number {
  let cx = x;
  for (const ch of text.toUpperCase()) {
    const g = FONT[ch] ?? FONT[' '];
    for (let row = 0; row < 7; row++) {
      const bits = g[row]!;
      for (let col = 0; col < 5; col++) {
        if (bits & (1 << (4 - col))) fillRect(px, OG_WIDTH, cx + col * scale, y + row * scale, scale, scale, color);
      }
    }
    cx += 6 * scale;
  }
  return cx - x;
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
  return new Uint8Array([ (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255 ]);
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
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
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

export async function renderOgPng(input: OgInput): Promise<Uint8Array> {
  const px = new Uint8Array(OG_WIDTH * OG_HEIGHT * 4);
  fillRect(px, OG_WIDTH, 0, 0, OG_WIDTH, OG_HEIGHT, '#06212f');
  fillRect(px, OG_WIDTH, 36, 36, OG_WIDTH - 72, OG_HEIGHT - 72, '#0a2c3e');
  fillRect(px, OG_WIDTH, 36, 36, OG_WIDTH - 72, 8, '#39e0ff');
  fillRect(px, OG_WIDTH, 36, OG_HEIGHT - 44, OG_WIDTH - 72, 8, '#39e0ff');
  fillRect(px, OG_WIDTH, 36, 36, 8, OG_HEIGHT - 72, '#39e0ff');
  fillRect(px, OG_WIDTH, OG_WIDTH - 44, 36, 8, OG_HEIGHT - 72, '#39e0ff');

  blitText(px, 'NES', 80, 70, 5, '#39e0ff');
  const game = `${input.setting.module}  ${input.setting.level}`.toUpperCase();
  blitText(px, game.slice(0, 28), 80, 130, 4, '#9ad8ea');

  const score = input.stats.score.toLocaleString('en-US');
  blitText(px, score, 80, 230, 12, '#ffcf4a');

  const extras: string[] = [];
  extras.push(`${Math.max(0, Math.round(input.stats.timeMs / 1000))}S`);
  if (input.stats.wpm != null) extras.push(`${Math.round(input.stats.wpm)} WPM`);
  if (input.stats.accuracy != null) extras.push(`${Math.round(input.stats.accuracy)}%`);
  blitText(px, extras.join('  ·  ').replace(/·/g, '.'), 80, 400, 4, '#eaf6ff');

  const rawName = displayShareName(input.name, input.hideName, localeOfSetting(input.setting));
  const ascii = /^[\x20-\x7e]+$/.test(rawName) ? rawName : 'PLAYER';
  blitText(px, ascii.slice(0, 24), 80, 470, 3, '#9ad8ea');
  blitText(px, 'PLAY THIS CHALLENGE', 80, 540, 4, '#39e0ff');
  return encodePng(px);
}

export function renderOgSvg(input: OgInput): string {
  const name = displayShareName(input.name, input.hideName, localeOfSetting(input.setting));
  const score = input.stats.score.toLocaleString('en-US');
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#06212f"/><rect x="36" y="36" width="1128" height="558" fill="none" stroke="#39e0ff" stroke-width="8"/><text x="80" y="120" fill="#39e0ff" font-size="36" font-family="sans-serif">NES</text><text x="80" y="200" fill="#9ad8ea" font-size="32" font-family="sans-serif">${esc(input.setting.module)} · ${esc(input.setting.level)}</text><text x="80" y="380" fill="#ffcf4a" font-size="140" font-family="sans-serif" font-weight="700">${esc(score)}</text><text x="80" y="500" fill="#eaf6ff" font-size="36" font-family="sans-serif">${esc(name)}</text><text x="80" y="570" fill="#39e0ff" font-size="32" font-family="sans-serif">Play this Challenge</text></svg>`;
}
