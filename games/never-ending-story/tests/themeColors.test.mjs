/**
 * The theme module is the only owner of color values.
 * Shared chrome must use global semantic tokens (var(--surface), var(--text), …).
 * Namespaced tokens (--piano-*, --typing-*, …) are only for that minigame's unique art.
 *
 * This test fails on hex / rgb() / rgba() / hsl() literals in CSS and in <style>
 * (and quoted color strings in JS/TS) outside src/modules/theme/.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const src = join(root, 'src');
const THEME_DIR = 'src/modules/theme/';

const HEX = /#(?:[0-9A-Fa-f]{3,4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\b/;
const RGB = /rgba?\(\s*[^)]+\)/i;
const HSL = /hsla?\(\s*[^)]+\)/i;
const QUOTED = /['"](#(?:[0-9A-Fa-f]{3,4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})|rgba?\([^'"]+\)|hsla?\([^'"]+\))['"]/g;

const STYLE_EXTS = new Set(['.css']);
const CODE_EXTS = new Set(['.ts', '.js', '.mjs', '.svelte']);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.test-out' || name === 'dist') continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

function rel(p) {
  return relative(root, p).split('\\').join('/');
}

function isThemeFile(r) {
  return r.startsWith(THEME_DIR);
}

function styleChunks(text, file) {
  if (file.endsWith('.css')) return [text];
  const chunks = [];
  for (const m of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) chunks.push(m[1]);
  for (const m of text.matchAll(/style="([^"]*)"/g)) chunks.push(m[1]);
  return chunks;
}

function lineNo(text, idx) {
  return text.slice(0, idx).split('\n').length;
}

const files = walk(src);
const violations = [];

for (const file of files) {
  const r = rel(file);
  if (isThemeFile(r)) continue;
  const ext = file.slice(file.lastIndexOf('.'));
  const text = readFileSync(file, 'utf8');

  if (ext === '.css' || ext === '.svelte') {
    for (const chunk of styleChunks(text, file)) {
      const lines = chunk.split('\n');
      lines.forEach((line, i) => {
        if (/rgba?\(\s*var\(/.test(line) || /hsla?\(\s*var\(/.test(line)) return;
        if (HEX.test(line) || RGB.test(line) || HSL.test(line)) {
          violations.push(`${r} style: ${line.trim()}`);
        }
      });
    }
  }

  if (CODE_EXTS.has(ext)) {
    // Quoted color literals in script / TS (canvas, SVG builders).
    // Ignore CSS var() and svelte #each (not a quoted hex).
    for (const m of text.matchAll(QUOTED)) {
      const lit = m[1];
      violations.push(`${r}:${lineNo(text, m.index)} quoted ${lit}`);
    }
  }
}

if (violations.length) {
  console.error(`themeColors: ${violations.length} literal(s) outside ${THEME_DIR}`);
  for (const v of violations.slice(0, 80)) console.error('  ' + v);
  if (violations.length > 80) console.error(`  … +${violations.length - 80} more`);
  assert.fail(`${violations.length} hardcoded color(s) outside the theme module`);
} else {
  
const godFloat = readFileSync(join(src, 'modules/god-mode/GodFloat.svelte'), 'utf8');
const godFloatStyle = [...godFloat.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
assert.match(
  godFloatStyle,
  /\.menu button[^{]*\{[^}]*color:\s*var\(--text\)/,
  'God float menu buttons must use var(--text) on var(--surface)',
);
assert.doesNotMatch(
  godFloatStyle,
  /\.menu button[^{]*\{[^}]*color:\s*white\b/,
  'God float menu buttons must not hard-code white',
);

const flowView = readFileSync(join(src, 'modules/event-core/FlowView.svelte'), 'utf8');
const flowStyle = [...flowView.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
assert.match(flowStyle, /\.evt[^{]*\{[^}]*color:\s*var\(--on-image\)/, 'Event card title uses var(--on-image)');
assert.match(flowStyle, /\.evt[^{]*\{[^}]*var\(--on-image-scrim\)/, 'Event card has a bottom on-image scrim');
assert.match(flowStyle, /\.evt small[^{]*\{[^}]*color:\s*var\(--on-image-muted\)/, 'Event card subtitle uses var(--on-image-muted)');
assert.match(flowStyle, /\.lock[^{]*\{[^}]*color:\s*var\(--on-image-muted\)/, 'Locked event card uses var(--on-image-muted)');
assert.doesNotMatch(flowStyle, /\.evt[^{]*\{[^}]*color:\s*var\(--text\)/, 'Event card title must not use var(--text) over the photo');
assert.doesNotMatch(flowStyle, /\.lock[^{]*\{[^}]*color:\s*var\(--text\)/, 'Locked event card must not use var(--text) over the photo');

const themesCss = readFileSync(join(src, 'modules/theme/themes.css'), 'utf8');
for (const token of ['--on-image:', '--on-image-muted:', '--on-image-scrim:']) {
  const n = [...themesCss.matchAll(new RegExp(token.replaceAll('-', '\\-'), 'g'))].length;
  assert.equal(n, 5, `${token} must be set on :root, .phone, console, house, and case (got ${n})`);
}

console.log('themeColors: ok (no color literals outside src/modules/theme/)');
}
