// Publish step (world 0.1.1, kido nes-publish-asset-cdn). The repo is the only source of every picture.
// The world library (src/modules/world/**, YAML-LD) decides what is published (src/modules/world/publish.ts):
//   public  -> stays in dist (Static Assets), unchanged for players
//   private -> never in dist; uploaded from the repo to the PRIVATE R2 bucket and served only by
//              GET /never/api/god/asset/<file> (admin:access + feature:flow-editor)
//
//   node scripts/publishAssets.mjs                     dry run: list what goes public and what goes to R2 (default)
//   node scripts/publishAssets.mjs --check-dist dist   exit 1 when a private picture (path, bytes or name) is in dist
//   NES_PUBLISH_CONFIRM=release node scripts/publishAssets.mjs --apply [--create-bucket]
//        release only, with the owner's OK: (create the bucket and) upload every private file with wrangler --remote.
// The vite build runs the strip + check on every build (publishedAssetsPlugin), so a leak fails the build.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildEditorData } from './flowEditorData.mjs';
import { splitAssets, strippedFromDist, PRIVATE_KEY } from '../src/modules/world/publish.ts';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/** Private R2 bucket (binding EDITOR_ASSETS in wrangler.jsonc). Never public: no r2.dev URL, no custom domain. */
export const BUCKET = 'nes-editor-assets';
export const BINDING = 'EDITOR_ASSETS';
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
export const contentTypeOf = (f) => TYPES[f.split('.').pop().toLowerCase()] ?? 'application/octet-stream';
/**
 * Public copies of private pictures that the live game already ships and uses (src/lib/showcaseAssets.ts, the model
 * editor's camera match). Byte-identical to assets-src/{clock,nightstand}/ref/*.png. Kept public so players and the
 * live build stay unchanged; whether to move them behind the God route is an open question for the owner.
 * Any other byte copy of a private picture in dist fails the build.
 */
export const KNOWN_PUBLIC_COPIES = new Set(['showcase/clock-ref.png', 'showcase/nightstand-ref.png']);
const sha256 = (b) => createHash('sha256').update(b).digest('hex');

/** { public: [file], private: [{ file, key, bytes, sha256, contentType }], stripped: [dist-relative] } */
export function publishPlan() {
  const split = splitAssets(buildEditorData().worldFiles);
  const priv = split.private.map((file) => {
    const abs = path.join(ROOT, file);
    const buf = fs.readFileSync(abs);
    if (!PRIVATE_KEY.test(file)) throw new Error('publish: unsafe private file path ' + file);
    return { file, key: file, bytes: buf.length, sha256: sha256(buf), contentType: contentTypeOf(file) };
  });
  return { public: split.public, private: priv, stripped: strippedFromDist(split) };
}

/** Dist-relative paths of private files under public/ (the build deletes them from dist). */
export function strippedPaths() {
  return publishPlan().stripped;
}

function files(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files(p, acc); else if (e.isFile()) acc.push(p);
  }
  return acc;
}

/** Deletes private files that vite copied from public/ into dist. Returns what it removed. */
export function stripUnpublished(distDir, plan = publishPlan()) {
  const removed = [];
  for (const rel of plan.stripped) {
    const p = path.join(distDir, rel);
    if (fs.existsSync(p)) { fs.rmSync(p); removed.push(rel); }
  }
  return removed;
}

/** "<dist file>: <why>" for every private picture found in dist, by path, by identical bytes, or by name in a text file. */
export function findPrivateInDist(distDir, plan = publishPlan()) {
  const leaks = [];
  const byHash = new Map(plan.private.map((p) => [p.sha256, p.file]));
  const stripped = new Set(plan.stripped);
  const names = plan.private.flatMap((p) => [p.file, p.file.replace(/^public\//, '')]).filter((n) => n.includes('/'));
  for (const abs of files(distDir)) {
    const rel = path.relative(distDir, abs).split(path.sep).join('/');
    if (stripped.has(rel)) { leaks.push(rel + ': private file by path'); continue; }
    const buf = fs.readFileSync(abs);
    const same = byHash.get(sha256(buf));
    if (same && !KNOWN_PUBLIC_COPIES.has(rel)) leaks.push(rel + ': same bytes as private ' + same);
    if (/\.(js|mjs|json|html|css|txt|webmanifest|map)$/.test(rel)) {
      const text = buf.toString('utf8');
      for (const n of names) if (text.includes(n)) leaks.push(rel + ': names private ' + n);
    }
  }
  return leaks;
}

/** Vite plugin: after the bundle is written, strip private files from dist, then fail the build on any leak. */
export function publishedAssetsPlugin() {
  let outDir = '';
  return {
    name: 'nesg-published-assets',
    apply: 'build',
    configResolved(config) { outDir = path.resolve(config.root, config.build.outDir); },
    writeBundle: {
      order: 'pre',
      sequential: true,
      handler() {
        const plan = publishPlan();
        const removed = stripUnpublished(outDir, plan);
        const leaks = findPrivateInDist(outDir, plan);
        if (leaks.length) this.error('published assets check: private pictures in the client build:\n' + leaks.slice(0, 40).join('\n'));
        console.log('published assets check: ok (' + plan.public.length + ' public, ' + plan.private.length + ' private, ' + removed.length + ' stripped from dist)');
      },
    },
  };
}

function wrangler(args) {
  console.log('$ npx wrangler ' + args.join(' '));
  const r = spawnSync('npx', ['wrangler', ...args], { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) { console.error('wrangler failed (' + r.status + ')'); process.exit(r.status || 1); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const plan = publishPlan();
  const i = args.indexOf('--check-dist');
  if (i >= 0) {
    const dir = path.resolve(args[i + 1] ?? path.join(ROOT, 'dist'));
    const leaks = findPrivateInDist(dir, plan);
    if (leaks.length) { console.error('LEAKS:\n' + leaks.join('\n')); process.exit(1); }
    console.log('published assets check: ok, no private picture in ' + path.relative(ROOT, dir) + ' (' + plan.private.length + ' private files checked)');
    process.exit(0);
  }
  const apply = args.includes('--apply');
  const kb = (n) => (n / 1024).toFixed(1) + ' KB';
  console.log((apply ? 'PUBLISH' : 'DRY RUN') + ' — bucket ' + BUCKET + ' (binding ' + BINDING + ', private)');
  console.log('public (stay in dist / Static Assets, unchanged): ' + plan.public.length);
  for (const f of plan.public) console.log('  public  ' + f);
  console.log('private (excluded from dist, uploaded to R2): ' + plan.private.length + ', ' + kb(plan.private.reduce((s, p) => s + p.bytes, 0)));
  for (const p of plan.private) console.log('  r2      ' + p.key + '  ' + p.contentType + '  ' + kb(p.bytes) + '  sha256:' + p.sha256.slice(0, 12));
  console.log('stripped from dist (private files under public/): ' + plan.stripped.length + (plan.stripped.length ? ' — ' + plan.stripped.join(', ') : ''));
  if (!apply) { console.log('dry run: nothing uploaded. Release only: NES_PUBLISH_CONFIRM=release node scripts/publishAssets.mjs --apply [--create-bucket]'); process.exit(0); }
  if (process.env.NES_PUBLISH_CONFIRM !== 'release') { console.error('refusing: set NES_PUBLISH_CONFIRM=release (only when the owner said «release»)'); process.exit(2); }
  if (args.includes('--create-bucket')) wrangler(['r2', 'bucket', 'create', BUCKET]);
  for (const p of plan.private) wrangler(['r2', 'object', 'put', BUCKET + '/' + p.key, '--file', path.join(ROOT, p.file), '--content-type', p.contentType, '--cache-control', 'private, no-store', '--remote']);
  console.log('published ' + plan.private.length + ' private files to ' + BUCKET);
}
