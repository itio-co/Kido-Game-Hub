// Fails when the built client (everything in dist/, including the editor chunk) contains flow editor data:
// case-02 text or world-library ids that only live in case02.yaml / src/modules/world. The data is God-only and is
// served by GET /api/god/editor-data from the Worker bundle. Runs after every `vite build` (vite.config.ts)
// and as `node scripts/checkEditorBundle.mjs [distDir]`.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildEditorData } from './flowEditorData.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** Candidate needles: every short string value and every world id key in the compiled data. */
function candidates() {
  const out = new Set();
  const walk = (v, k) => {
    if (typeof k === 'string' && /^(place|character|prop|shot|style)\//.test(k)) out.add(k);
    if (typeof v === 'string') { if (v.length >= 6 && v.length <= 120 && !v.includes('\n')) out.add(v); }
    else if (Array.isArray(v)) v.forEach((x) => walk(x));
    else if (v && typeof v === 'object') for (const [kk, x] of Object.entries(v)) walk(x, kk);
  };
  walk(buildEditorData());
  return [...out];
}

function files(dir, acc = []) {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) files(p, acc);
    else acc.push(p);
  }
  return acc;
}

/**
 * Needles that are editor data and appear nowhere in the repo's public client sources except the data itself:
 * we keep only candidates that no file of the built client contains... no: that would hide a leak. Instead the
 * baseline is the client source: a candidate already present in src/ (outside the YAML data), public/ or index/god html
 * is shipped by the game itself and is not editor data leaking.
 */
function baselineText() {
  const parts = [];
  const skip = (p) => /\.(yaml|yml)$/.test(p) || p.includes('/flow-editor/') || /\.(png|jpe?g|webp|gif|glb|woff2?|mp3|ogg|wasm)$/i.test(p);
  const read = (d) => {
    if (!fs.existsSync(d)) return;
    for (const p of files(d)) if (!skip(p) && fs.statSync(p).size < 20_000_000) parts.push(fs.readFileSync(p));
  };
  read(path.join(ROOT, 'src'));
  read(path.join(ROOT, 'public'));
  for (const h of ['index.html', 'god.html']) parts.push(fs.readFileSync(path.join(ROOT, h)));
  return Buffer.concat(parts.map((b) => Buffer.concat([b, Buffer.from('\n')])));
}

export function editorDataNeedles() {
  const base = baselineText();
  const all = candidates();
  // Distinctive = case text in Thai, or a world id (place/..., character/..., prop/..., shot/...). Other YAML values
  // (image paths, colour hexes, English prop descriptions) are also shipped by the game itself, so they prove nothing.
  const distinctive = (s) => /[\u0E00-\u0E7F]/.test(s) || /^(place|character|prop|shot|style)\/[a-z0-9]/.test(s);
  const needles = all.filter((s) => distinctive(s) && !base.includes(s));
  const thai = needles.filter((s) => /[\u0E00-\u0E7F]/.test(s));
  const ids = needles.filter((s) => /^(place|character|prop|shot)\//.test(s));
  return { needles, thai, ids, total: all.length };
}

/** Returns a list of "<file>: <needle>" leaks (empty = clean). */
export function findEditorDataLeaks(distDir) {
  const { needles } = editorDataNeedles();
  const leaks = [];
  for (const p of files(distDir)) {
    const b = fs.readFileSync(p);
    for (const s of needles) if (b.includes(s)) leaks.push(path.relative(distDir, p) + ': ' + s);
  }
  return leaks;
}

export function checkEditorBundlePlugin() {
  let outDir = '';
  return {
    name: 'nesg-check-editor-bundle',
    apply: 'build',
    configResolved(config) { outDir = path.resolve(config.root, config.build.outDir); },
    closeBundle() {
      const { needles, thai, ids } = editorDataNeedles();
      if (thai.length < 3 || ids.length < 3) this.error('editor bundle check: too few distinctive needles (' + thai.length + ' Thai, ' + ids.length + ' ids)');
      const leaks = findEditorDataLeaks(outDir);
      if (leaks.length) this.error('editor bundle check: flow editor data found in client build:\n' + leaks.slice(0, 40).join('\n'));
      console.log('editor bundle check: ok (' + needles.length + ' needles, ' + thai.length + ' Thai strings, ' + ids.length + ' world ids; none in ' + path.relative(ROOT, outDir) + ')');
    },
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const dir = path.resolve(process.argv[2] ?? path.join(ROOT, 'dist'));
  const { needles, thai, ids } = editorDataNeedles();
  const leaks = findEditorDataLeaks(dir);
  console.log('needles: ' + needles.length + ' (' + thai.length + ' Thai, ' + ids.length + ' world ids)');
  console.log('sample Thai: ' + thai.slice(0, 6).join(' | '));
  console.log('sample ids: ' + ids.slice(0, 6).join(' | '));
  if (leaks.length) { console.error('LEAKS:\n' + leaks.slice(0, 40).join('\n')); process.exit(1); }
  console.log('editor bundle check: ok, no editor data in ' + dir);
}
