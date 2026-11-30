/** Dynamic share-card PNG (1200×630) with a crop-safe dare layout over the ending-05 celebration panel, plus an SVG fallback. */
import { displayShareName, localeOfSetting, type ShareSettingV1, type ShareStats } from './contract';
import { addTable, emptyTables, lookup, type Locale } from '../../lib/i18nCore';
import { drawTextOutlined, fitText, loadAtlas, textWidth } from './ogFont';
import { OG_BG_COLORS, OG_BG_H, OG_BG_W, OG_BG_Z } from './ogBg';
import thShare from './locales/th.json';
import enShare from './locales/en.json';
import { palette } from '../theme/palette.ts';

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

const CREAM = palette.og.cream;
const GOLD = palette.og.gold;
const DARE_GOLD = palette.og.dareGold;
const PEACH = palette.og.peach;
const INK = palette.og.ink;
const FALLBACK_BG = palette.og.fallbackBg;

export type OgInput = {
  name: string;
  hideName?: boolean;
  stats: ShareStats;
  setting: ShareSettingV1;
};

function isHiddenName(input: OgInput): boolean {
  return !!input.hideName || !String(input.name ?? '').trim();
}

function playerName(input: OgInput, locale: Locale): string {
  return displayShareName(input.name, input.hideName, locale);
}

function didItLine(input: OgInput, locale: Locale): string {
  if (isHiddenName(input)) return ogT(locale, 'share.og.didItAnon');
  return ogT(locale, 'share.og.didIt', { name: playerName(input, locale) });
}

export function ogTitle(input: OgInput): string {
  const locale = localeOfSetting(input.setting);
  const score = input.stats.score.toLocaleString('en-US');
  if (isHiddenName(input)) return ogT(locale, 'share.og.inviteAnon', { score });
  return ogT(locale, 'share.og.invite', { name: playerName(input, locale), score });
}

export function ogDescription(input: OgInput): string {
  const locale = localeOfSetting(input.setting);
  const game = gameLabel(locale, input.setting);
  const diff = diffLabel(locale, input.setting.level);
  return ogT(locale, 'share.og.footer', { game, diff });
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


let bgRgba: Uint8Array | null = null;

async function loadBackground(): Promise<Uint8Array> {
  if (bgRgba) return bgRgba;
  const bin = Uint8Array.from(atob(OG_BG_Z), (c) => c.charCodeAt(0));
  const stream = new Blob([bin as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
  const raw = new Uint8Array(await new Response(stream).arrayBuffer());
  const colors = raw[0]! | (raw[1]! << 8);
  const palOff = 2;
  const idxOff = palOff + colors * 3;
  const count = OG_BG_W * OG_BG_H;
  const out = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const p = palOff + (raw[idxOff + i] ?? 0) * 3;
    const o = i * 4;
    out[o] = raw[p] ?? 0;
    out[o + 1] = raw[p + 1] ?? 0;
    out[o + 2] = raw[p + 2] ?? 0;
    out[o + 3] = 255;
  }
  // Keep the declared color count in the file so a stale encode is obvious in tests.
  if (colors !== OG_BG_COLORS || raw.length !== idxOff + count) {
    throw new Error('og background payload does not match ogBg.ts constants');
  }
  bgRgba = out;
  return out;
}

function blitBackground(px: Uint8Array, bg: Uint8Array): void {
  if (OG_BG_W === OG_WIDTH && OG_BG_H === OG_HEIGHT) {
    px.set(bg);
    return;
  }
  // Nearest-neighbor fallback if a future encode changes resolution.
  for (let y = 0; y < OG_HEIGHT; y++) {
    const sy = Math.min(OG_BG_H - 1, Math.floor((y + 0.5) * OG_BG_H / OG_HEIGHT));
    for (let x = 0; x < OG_WIDTH; x++) {
      const sx = Math.min(OG_BG_W - 1, Math.floor((x + 0.5) * OG_BG_W / OG_WIDTH));
      const s = (sy * OG_BG_W + sx) * 4;
      const d = (y * OG_WIDTH + x) * 4;
      px[d] = bg[s]!; px[d + 1] = bg[s + 1]!; px[d + 2] = bg[s + 2]!; px[d + 3] = 255;
    }
  }
}

function fillRect(px: Uint8Array, x: number, y: number, rw: number, rh: number, color: string): void {
  const r = parseInt(color.slice(1, 3), 16);
  const g = parseInt(color.slice(3, 5), 16);
  const b = parseInt(color.slice(5, 7), 16);
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(OG_WIDTH, Math.floor(x + rw));
  const y1 = Math.min(OG_HEIGHT, Math.floor(y + rh));
  for (let yy = y0; yy < y1; yy++) {
    let i = (yy * OG_WIDTH + x0) * 4;
    for (let xx = x0; xx < x1; xx++, i += 4) {
      px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255;
    }
  }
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
  const stream = new Blob([raw as unknown as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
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

function line(px: Uint8Array, atlas: Uint8Array, text: string, y: number, size: number, color: string, maxW: number, radius: number): void {
  const fit = fitText(text, maxW, size, Math.max(18, Math.round(size * 0.6)));
  drawTextOutlined(px, OG_WIDTH, OG_HEIGHT, atlas, fit.text, OG_CX, y, fit.size, color, 'center', INK, radius);
}

export async function renderOgBitmap(input: OgInput): Promise<{ width: number; height: number; pixels: Uint8Array }> {
  const atlas = await loadAtlas();
  const px = new Uint8Array(OG_WIDTH * OG_HEIGHT * 4);
  try {
    blitBackground(px, await loadBackground());
  } catch {
    fillRect(px, 0, 0, OG_WIDTH, OG_HEIGHT, FALLBACK_BG);
  }

  const locale = localeOfSetting(input.setting);
  const maxW = OG_CONTENT_W;

  line(px, atlas, didItLine(input, locale), 430, 48, CREAM, maxW, 3);

  const score = input.stats.score.toLocaleString('en-US');
  let scoreSize = 148;
  while (textWidth(score, scoreSize) > maxW && scoreSize > 64) scoreSize -= 4;
  drawTextOutlined(px, OG_WIDTH, OG_HEIGHT, atlas, score, OG_CX, 528, scoreSize, GOLD, 'center', INK, 4);

  line(px, atlas, ogT(locale, 'share.og.dare'), 586, 58, DARE_GOLD, maxW, 3);

  const game = gameLabel(locale, input.setting);
  const diff = diffLabel(locale, input.setting.level);
  line(px, atlas, `${game}  ·  ${diff}`, 622, 34, PEACH, maxW, 2);

  return { width: OG_WIDTH, height: OG_HEIGHT, pixels: px };
}

export async function renderOgPng(input: OgInput): Promise<Uint8Array> {
  const { pixels, width, height } = await renderOgBitmap(input);
  return encodePng(pixels, width, height);
}

export function renderOgSvg(input: OgInput): string {
  const locale = localeOfSetting(input.setting);
  const score = input.stats.score.toLocaleString('en-US');
  const game = gameLabel(locale, input.setting);
  const diff = diffLabel(locale, input.setting.level);
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const did = esc(didItLine(input, locale));
  const dare = esc(ogT(locale, 'share.og.dare'));
  return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="${FALLBACK_BG}"/><text x="600" y="430" text-anchor="middle" fill="${CREAM}" stroke="${INK}" stroke-width="4" font-size="48" font-family="Itim, 'Noto Sans Thai', 'Noto Sans', sans-serif">${did}</text><text x="600" y="528" text-anchor="middle" fill="${GOLD}" stroke="${INK}" stroke-width="6" font-size="148" font-family="Itim, 'Noto Sans', sans-serif">${esc(score)}</text><text x="600" y="586" text-anchor="middle" fill="${DARE_GOLD}" stroke="${INK}" stroke-width="4" font-size="58" font-family="Itim, 'Noto Sans Thai', 'Noto Sans', sans-serif">${dare}</text><text x="600" y="622" text-anchor="middle" fill="${PEACH}" stroke="${INK}" stroke-width="3" font-size="34" font-family="Itim, 'Noto Sans Thai', 'Noto Sans', sans-serif">${esc(game)}  ·  ${esc(diff)}</text></svg>`;
}
