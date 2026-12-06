/**
 * WCAG AA contrast over theme tokens in src/modules/theme/themes.css.
 *
 * Body text pairs (text, text-muted, chip-ink, danger, success on surfaces)
 * must be at least 4.5:1. Accent ink on accent (UI / large control labels)
 * must be at least 3:1. Player themes console / house / case are checked too;
 * this test does not require changing them unless a pair fails.
 *
 * Semi-transparent backgrounds are composited over both #000 and #fff;
 * the worse ratio must still pass.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const css = readFileSync(join(root, 'src/modules/theme/themes.css'), 'utf8');

function lin(c) {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function lum([r, g, b]) {
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const L1 = lum(a);
  const L2 = lum(b);
  const hi = Math.max(L1, L2);
  const lo = Math.min(L1, L2);
  return (hi + 0.05) / (lo + 0.05);
}

function hexToRgb(hex) {
  let h = hex.replace('#', '').trim();
  if (h.length === 3 || h.length === 4) h = [...h].map((ch) => ch + ch).join('');
  if (h.length === 8) h = h.slice(0, 6);
  if (h.length !== 6) return null;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function parseColor(value) {
  if (!value) return null;
  const v = value.trim();
  if (v.startsWith('#')) {
    const rgb = hexToRgb(v);
    return rgb ? { rgb, a: 1 } : null;
  }
  const m = v.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (m) return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], a: m[4] == null ? 1 : Number(m[4]) };
  return null;
}

function composite(fg, bg) {
  const a = fg.a;
  return fg.rgb.map((c, i) => Math.round(c * a + bg[i] * (1 - a)));
}

function extractBlock(src, selector) {
  const re = new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{`);
  const m = re.exec(src);
  if (!m) return '';
  let i = m.index + m[0].length;
  let depth = 1;
  const start = i;
  while (i < src.length && depth) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') depth--;
    i++;
  }
  return src.slice(start, i - 1);
}

function parseDecls(block) {
  const tokens = {};
  for (const line of block.split('\n')) {
    const m = line.match(/^\s*(--[a-z0-9-]+)\s*:\s*(.+?);?\s*$/i);
    if (m) tokens[m[1]] = m[2].replace(/;+\s*$/, '').trim();
  }
  return tokens;
}

function resolveValue(tokens, value, seen = new Set()) {
  if (value == null) return null;
  return value.replace(/var\(\s*(--[a-z0-9-]+)\s*(?:,\s*([^)]+))?\)/gi, (_, ref, fallback) => {
    if (seen.has(ref)) return fallback ?? _;
    seen.add(ref);
    const inner = tokens[ref];
    if (inner == null) return fallback ?? _;
    return resolveValue(tokens, inner, seen);
  });
}

function palette(name, layers) {
  // Resolve each layer against already-resolved earlier layers so cycles like
  // --text: var(--ink) / --ink: var(--text) keep the earlier concrete value.
  let resolved = {};
  for (const block of layers) {
    const decls = parseDecls(block);
    const merged = { ...resolved, ...decls };
    const next = {};
    for (const [k, v] of Object.entries(merged)) {
      const got = resolveValue(merged, v);
      next[k] = parseColor(got) ? got : (resolved[k] ?? got);
    }
    resolved = next;
  }
  const get = (n) => parseColor(resolved[n]);
  return { name, tokens: resolved, get };
}

const rootBlock = extractBlock(css, ':root');
const phoneBlock = extractBlock(css, '.phone');
assert.ok(rootBlock && phoneBlock, 'expected :root and .phone blocks');

const palettes = [
  palette('fallback', [rootBlock, phoneBlock]),
  palette('console', [rootBlock, phoneBlock, extractBlock(css, '.phone[data-theme="console"]')]),
  palette('house', [rootBlock, phoneBlock, extractBlock(css, '.phone[data-theme="house"]')]),
  palette('case', [rootBlock, phoneBlock, extractBlock(css, '.phone[data-theme="case"]')]),
];

const BODY = 4.5;
const UI = 3.0;
const OVER = [[0, 0, 0], [255, 255, 255]];

function worstRatio(fg, bg) {
  if (!fg || !bg) return null;
  let worst = Infinity;
  for (const under of OVER) {
    const b = bg.a < 1 ? composite(bg, under) : bg.rgb;
    const f = fg.a < 1 ? composite(fg, b) : fg.rgb;
    worst = Math.min(worst, contrast(f, b));
  }
  return worst;
}

const bodyPairs = [
  ['--text', '--surface'],
  ['--text', '--surface-2'],
  ['--text-muted', '--surface'],
  ['--text-muted', '--surface-2'],
  ['--chip-ink', '--chip'],
  ['--danger', '--surface'],
  ['--danger', '--surface-2'],
  ['--success', '--surface'],
  ['--success', '--surface-2'],
];

const uiPairs = [
  ['--accent-ink', '--accent'],
];

const failures = [];
const report = [];

for (const pal of palettes) {
  for (const [fgName, bgName] of bodyPairs) {
    const ratio = worstRatio(pal.get(fgName), pal.get(bgName));
    const line = `${pal.name} ${fgName} on ${bgName}: ${ratio == null ? 'missing' : ratio.toFixed(2)}`;
    report.push(line);
    if (ratio == null || Number(ratio.toFixed(2)) < BODY) failures.push(`${line} (need ${BODY})`);
  }
  for (const [fgName, bgName] of uiPairs) {
    const ratio = worstRatio(pal.get(fgName), pal.get(bgName));
    const line = `${pal.name} ${fgName} on ${bgName}: ${ratio == null ? 'missing' : ratio.toFixed(2)}`;
    report.push(line);
    if (ratio == null || Number(ratio.toFixed(2)) < UI) failures.push(`${line} (need ${UI})`);
  }
}

if (failures.length) {
  console.error(report.join('\n'));
  assert.fail(`themeContrast: ${failures.length} pair(s) below WCAG AA\n${failures.join('\n')}`);
}

console.log('themeContrast: ok');
for (const line of report) console.log('  ' + line);
