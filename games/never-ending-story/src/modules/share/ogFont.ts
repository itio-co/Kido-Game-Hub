/** Itim atlas text + a compact Thai shaper for Worker-rendered OG cards. */
import { ATLAS_PX, ATLAS_W, ATLAS_Z, GLYPHS, type AtlasGlyph } from './ogAtlas';
import { palette } from '../theme/palette.ts';

const ABOVE = new Set(['ั', 'ิ', 'ี', 'ึ', 'ื', '็', 'ํ', '๎']);
const BELOW = new Set(['ุ', 'ู', 'ฺ']);
const TONE = new Set(['่', '้', '๊', '๋', '์']);
const DESC_CONS = new Set(['ญ', 'ฎ', 'ฏ', 'ฐ', 'ฤ', 'ฦ']);
const DESC_SHORT: Record<string, string> = {
  'ญ': 'yoYingthai.less',
  'ฎ': 'doChadathai.short',
  'ฏ': 'toPatakthai.short',
  'ฐ': 'thoThanthai.less',
  'ฤ': 'uni0E24.short',
  'ฦ': 'uni0E26.short',
};
const SHORT_DESC = new Set(Object.values(DESC_SHORT));
const TALL_RIGHT = new Set(['ป', 'ฝ', 'ฟ']);
const BELOW_SMALL: Record<string, string> = { 'ุ': 'uni0E38.small', 'ู': 'uni0E39.small', 'ฺ': 'uni0E3A.small' };
const TONE_SMALL: Record<string, string> = {
  '่': 'uni0E48.small',
  '้': 'uni0E49.small',
  '๊': 'uni0E4A.small',
  '๋': 'uni0E4B.small',
  '์': 'uni0E4C.small',
};
const TONE_NARROW: Record<string, string> = {
  '่': 'uni0E48.narrow',
  '้': 'uni0E49.narrow',
  '๊': 'uni0E4A.narrow',
  '๋': 'uni0E4B.narrow',
  '์': 'uni0E4C.narrow',
};
const ABOVE_NARROW: Record<string, string> = {
  'ั': 'uni0E31.narrow',
  'ิ': 'uni0E34.narrow',
  'ี': 'uni0E35.narrow',
  'ึ': 'uni0E36.narrow',
  'ื': 'uni0E37.narrow',
  '็': 'uni0E47.narrow',
  ...TONE_NARROW,
};
const ABOVE_AND_NARROW = new Set([
  'ั', 'ิ', 'ี', 'ึ', 'ื', '็', 'ํ', '๎', '่', '้', '๊', '๋', '์',
  'uni0E31.narrow', 'uni0E34.narrow', 'uni0E35.narrow', 'uni0E36.narrow', 'uni0E37.narrow', 'uni0E47.narrow',
  'uni0E48.narrow', 'uni0E49.narrow', 'uni0E4A.narrow', 'uni0E4B.narrow', 'uni0E4C.narrow',
  'uni0E48.small', 'uni0E49.small', 'uni0E4A.small', 'uni0E4B.small', 'uni0E4C.small',
]);

function baseName(g: string): string {
  if (g.length === 1) return g;
  const m = /^uni0E([0-9A-F]{2})/.exec(g);
  return m ? String.fromCharCode(0x0E00 + parseInt(m[1], 16)) : g;
}

function expand(text: string): string[] {
  const out: string[] = [];
  for (const ch of text) {
    if (ch === 'ำ') out.push('ํ', 'า');
    else out.push(ch);
  }
  return out;
}

function applyThaiCcmp(glyphs: string[]): string[] {
  const g = glyphs.slice();
  const prev = (i: number): string => (i > 0 ? g[i - 1]! : '');
  const prev2 = (i: number): string => (i > 1 ? g[i - 2]! : '');
  const next = (i: number): string => (i + 1 < g.length ? g[i + 1]! : '');

  for (let i = 0; i < g.length; i++) {
    const cur = g[i]!;
    if (DESC_CONS.has(cur) && BELOW.has(next(i))) g[i] = DESC_SHORT[cur] ?? cur;
  }
  for (let i = 0; i < g.length; i++) {
    const cur = g[i]!;
    if (BELOW.has(cur) && SHORT_DESC.has(prev(i))) g[i] = BELOW_SMALL[cur] ?? cur;
  }
  for (let i = 0; i < g.length; i++) {
    const cur = g[i]!;
    if (TONE.has(cur) && ABOVE_AND_NARROW.has(prev(i))) g[i] = TONE_SMALL[cur] ?? cur;
  }
  for (let i = 0; i < g.length; i++) {
    if (g[i] === 'ฬ' && (ABOVE.has(next(i)) || TONE.has(next(i)))) g[i] = 'loChulathai.short';
  }
  for (let i = 0; i < g.length; i++) {
    const cur = g[i]!;
    if (TALL_RIGHT.has(prev(i)) && (cur in ABOVE_NARROW)) g[i] = ABOVE_NARROW[cur]!;
  }
  for (let i = 0; i < g.length; i++) {
    const cur = g[i]!;
    if (TONE.has(cur) && prev(i) in TONE_NARROW) g[i] = TONE_SMALL[cur] ?? cur;
  }
  for (let i = 0; i < g.length; i++) {
    const cur = g[i]!;
    if (TONE.has(cur) && BELOW.has(prev(i)) && TALL_RIGHT.has(prev2(i))) g[i] = TONE_NARROW[cur] ?? cur;
  }
  return g;
}

function glyphOf(name: string): AtlasGlyph | undefined {
  return GLYPHS[name] ?? (name.length === 1 ? GLYPHS[name] : undefined);
}

export type LaidGlyph = { g: AtlasGlyph; x: number; y: number };

export function shapeText(text: string): { glyphs: LaidGlyph[]; width: number } {
  const names = applyThaiCcmp(expand(text));
  const glyphs: LaidGlyph[] = [];
  let pen = 0;
  for (const name of names) {
    const g = glyphOf(name) ?? glyphOf(baseName(name));
    if (!g) {
      pen += ATLAS_PX * 0.4;
      continue;
    }
    glyphs.push({ g, x: pen + g.bx, y: g.by });
    pen += g.ad;
  }
  return { glyphs, width: pen };
}

export function textWidth(text: string, size: number): number {
  return shapeText(text).width * (size / ATLAS_PX);
}

export function fitText(text: string, maxWidth: number, size: number, minSize = 18): { text: string; size: number; width: number } {
  let t = text;
  let s = size;
  let w = textWidth(t, s);
  while (w > maxWidth && s > minSize) {
    s = Math.max(minSize, s - 1);
    w = textWidth(t, s);
  }
  if (w > maxWidth) {
    const ell = '…';
    while (t.length > 1 && textWidth(t + ell, s) > maxWidth) t = t.slice(0, -1);
    t = t + ell;
    w = textWidth(t, s);
  }
  return { text: t, size: s, width: w };
}

let atlasAlpha: Uint8Array | null = null;

export async function loadAtlas(): Promise<Uint8Array> {
  if (atlasAlpha) return atlasAlpha;
  const bin = Uint8Array.from(atob(ATLAS_Z), (c) => c.charCodeAt(0));
  const stream = new Blob([bin as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
  atlasAlpha = new Uint8Array(await new Response(stream).arrayBuffer());
  return atlasAlpha;
}

function hexToRgb(h: string): [number, number, number] {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}

export function blendPixel(px: Uint8Array, W: number, H: number, x: number, y: number, r: number, g: number, b: number, a: number): void {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  if (xi < 0 || yi < 0 || xi >= W || yi >= H || a <= 0) return;
  const i = (yi * W + xi) * 4;
  const aa = a / 255;
  px[i] = Math.round(px[i]! * (1 - aa) + r * aa);
  px[i + 1] = Math.round(px[i + 1]! * (1 - aa) + g * aa);
  px[i + 2] = Math.round(px[i + 2]! * (1 - aa) + b * aa);
  px[i + 3] = 255;
}

/** Draw shaped text. (x, y) is the left (or center/right) baseline. */
export function drawText(
  px: Uint8Array,
  W: number,
  H: number,
  atlas: Uint8Array,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: 'left' | 'center' | 'right' = 'left',
): number {
  const laid = shapeText(text);
  const scale = size / ATLAS_PX;
  const width = laid.width * scale;
  let origin = x;
  if (align === 'center') origin = x - width / 2;
  else if (align === 'right') origin = x - width;
  const [r, g, b] = hexToRgb(color);
  for (const lg of laid.glyphs) {
    const dx = origin + lg.x * scale;
    const dy = y + lg.y * scale;
    const dw = lg.g.w * scale;
    const dh = lg.g.h * scale;
    if (lg.g.w <= 0 || lg.g.h <= 0) continue;
    const x0 = Math.max(0, Math.floor(dx));
    const y0 = Math.max(0, Math.floor(dy));
    const x1 = Math.min(W, Math.ceil(dx + dw));
    const y1 = Math.min(H, Math.ceil(dy + dh));
    for (let yy = y0; yy < y1; yy++) {
      const v = (yy + 0.5 - dy) / scale;
      const sy = Math.min(lg.g.h - 1, Math.max(0, v));
      const sy0 = Math.floor(sy);
      const sy1 = Math.min(lg.g.h - 1, sy0 + 1);
      const fy = sy - sy0;
      for (let xx = x0; xx < x1; xx++) {
        const u = (xx + 0.5 - dx) / scale;
        const sx = Math.min(lg.g.w - 1, Math.max(0, u));
        const sx0 = Math.floor(sx);
        const sx1 = Math.min(lg.g.w - 1, sx0 + 1);
        const fx = sx - sx0;
        const a00 = atlas[(lg.g.y + sy0) * ATLAS_W + (lg.g.x + sx0)] ?? 0;
        const a10 = atlas[(lg.g.y + sy0) * ATLAS_W + (lg.g.x + sx1)] ?? 0;
        const a01 = atlas[(lg.g.y + sy1) * ATLAS_W + (lg.g.x + sx0)] ?? 0;
        const a11 = atlas[(lg.g.y + sy1) * ATLAS_W + (lg.g.x + sx1)] ?? 0;
        const a = a00 * (1 - fx) * (1 - fy) + a10 * fx * (1 - fy) + a01 * (1 - fx) * fy + a11 * fx * fy;
        if (a > 1) blendPixel(px, W, H, xx, yy, r, g, b, a);
      }
    }
  }
  return width;
}

/** Centered/left/right text with a dark halo so it stays readable on a photo. */
export function drawTextOutlined(
  px: Uint8Array,
  W: number,
  H: number,
  atlas: Uint8Array,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: 'left' | 'center' | 'right' = 'left',
  outline = palette.og.ink,
  radius = 3,
): number {
  if (radius > 0) {
    const step = Math.PI / 8;
    for (let a = 0; a < 16; a++) {
      const dx = Math.round(Math.cos(a * step) * radius);
      const dy = Math.round(Math.sin(a * step) * radius);
      if (dx === 0 && dy === 0) continue;
      drawText(px, W, H, atlas, text, x + dx, y + dy, size, outline, align);
    }
  }
  return drawText(px, W, H, atlas, text, x, y, size, color, align);
}
