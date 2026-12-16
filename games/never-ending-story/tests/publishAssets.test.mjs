// Publish split (world 0.1.1): which pictures stay public, which go to the private R2 bucket, the dist strip and the
// leak check. Uses temp folders only; never uploads (no --apply).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { assetVisibility, splitAssets, strippedFromDist, PRIVATE_KEY } from '../src/modules/world/publish.ts';
import { validateWorld } from '../src/modules/world/validate.ts';
import { publishPlan, stripUnpublished, findPrivateInDist } from '../scripts/publishAssets.mjs';

// 1. rule
assert.equal(assetVisibility({ file: 'public/img/a.webp' }), 'public');
assert.equal(assetVisibility({ file: 'public/img/a.webp', published: true }), 'public');
assert.equal(assetVisibility({ file: 'public/img/a.webp', published: false }), 'private');
assert.equal(assetVisibility({ file: 'assets-src/x/ref.png' }), 'private');
assert.equal(assetVisibility({ file: 'assets-src/x/ref.png', published: true }), 'private', 'outside public/ is never published');
assert.ok(PRIVATE_KEY.test('assets-src/x/ref.png') && !PRIVATE_KEY.test('assets-src/../x.png') && !PRIVATE_KEY.test('/abs.png') && !PRIVATE_KEY.test('a/b.json'));

// 2. split over a tiny library; validator rejects published: true outside public/
const doc = (assets) => ({ path: 'props/t.yaml', doc: { '@context': '../context.yaml', schema: 'nes-world/0.1', id: 'prop/t', kind: 'prop', name: { th: 'ท' }, variants: [{ id: 'prop/t/a', kind: 'variant', views: [{ id: 'prop/t/a/f', kind: 'view', assets }] }] } });
const lib = [doc([{ file: 'public/img/live.webp' }, { file: 'public/img/new.webp', published: false }, { file: 'assets-src/t/ref.png', type: 'reference' }])];
const split = splitAssets(lib);
assert.deepEqual(split, { public: ['public/img/live.webp'], private: ['assets-src/t/ref.png', 'public/img/new.webp'] });
assert.deepEqual(strippedFromDist(split), ['img/new.webp']);
const bad = validateWorld([doc([{ file: 'assets-src/t/ref.png', published: true }])]).filter((i) => i.level === 'error' && i.path.endsWith('.published'));
assert.equal(bad.length, 1, 'published: true outside public/ is an error');
assert.equal(validateWorld([doc([{ file: 'public/img/x.webp', published: 'yes' }])]).filter((i) => i.path.endsWith('.published')).length, 1, 'published must be boolean');

// 2b. editor-only floor plans are God-only: a floor-plan view that is not a player map image (house planImages) needs published: false
const house = (planAssets, editorPlan) => ({ path: 'places/h.yaml', doc: { '@context': '../context.yaml', schema: 'nes-world/0.1', id: 'place/h', kind: 'house', name: { th: 'บ' },
  properties: { planImages: ['public/img/house-map.jpg'] },
  views: [{ id: 'place/h/plan-1f', kind: 'view', camera: 'top-down', assets: planAssets }, ...(editorPlan ? [{ id: 'place/h/plan-1f-cameras', kind: 'view', camera: 'top-down', assets: editorPlan }] : [])] } });
const planErrs = (files) => validateWorld(files).filter((i) => i.level === 'error' && i.path.endsWith('.published') && i.message.includes('editor-only floor plan'));
assert.equal(planErrs([house([{ file: 'public/img/house-map.jpg' }])]).length, 0, 'the player map image stays public');
assert.equal(planErrs([house([{ file: 'public/img/house-map.jpg' }], [{ file: 'public/img/plan-editor-1f.png' }])]).length, 1, 'an editor-only floor plan under public/ without published: false is an error');
assert.equal(planErrs([house([{ file: 'public/img/house-map.jpg' }], [{ file: 'public/img/plan-editor-1f.png', published: false }])]).length, 0, 'published: false makes it God-only');
assert.deepEqual(splitAssets([house([{ file: 'public/img/house-map.jpg' }], [{ file: 'public/img/plan-editor-1f.png', published: false }])]).private, ['public/img/plan-editor-1f.png'], 'the editor-only plan goes to R2');

// 3. the real library: every picture the live game uses is public; private = editor-only files
const plan = publishPlan();
assert.ok(plan.public.length >= 70, 'live Case 01/02 pictures stay public');
assert.ok(plan.public.every((f) => f.startsWith('public/')));
assert.ok(plan.private.length >= 4 && plan.private.every((p) => PRIVATE_KEY.test(p.key) && p.sha256.length === 64));
for (const f of ['public/img/case02/study-frontal.webp', 'public/img/house-map.jpg', 'public/img/rin.jpg'].filter((f) => fs.existsSync(f))) {
  if (plan.public.includes(f) || !plan.private.some((p) => p.file === f)) continue;
  assert.fail(f + ' must stay public');
}
assert.deepEqual(plan.stripped, [], 'no live public picture is unpublished today (player build unchanged)');

// 4. strip + leak check on a temp dist
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nes-publish-'));
try {
  const priv = plan.private[0];
  const fake = { ...plan, stripped: ['img/secret.webp'], private: [...plan.private, { file: 'public/img/secret.webp', key: 'public/img/secret.webp', sha256: 'x'.repeat(64), bytes: 1 }] };
  fs.mkdirSync(path.join(tmp, 'img'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'img/ok.webp'), 'ok');
  fs.writeFileSync(path.join(tmp, 'img/secret.webp'), 'secret');
  assert.ok(findPrivateInDist(tmp, fake).some((l) => l.startsWith('img/secret.webp')), 'path leak is found');
  assert.deepEqual(stripUnpublished(tmp, fake), ['img/secret.webp']);
  assert.equal(fs.existsSync(path.join(tmp, 'img/secret.webp')), false);
  assert.deepEqual(findPrivateInDist(tmp, fake), [], 'clean after the strip');
  fs.copyFileSync(priv.file, path.join(tmp, 'img/renamed.png'));
  assert.ok(findPrivateInDist(tmp, plan).some((l) => l.includes('same bytes as private')), 'a renamed copy is found by bytes');
  fs.rmSync(path.join(tmp, 'img/renamed.png'));
  fs.writeFileSync(path.join(tmp, 'assets/x.js'), 'const u="' + priv.file + '"');
  assert.ok(findPrivateInDist(tmp, plan).some((l) => l.includes('names private')), 'a name in a script is found');
  fs.rmSync(path.join(tmp, 'assets/x.js'));
  // the former public showcase copies are gone: they are the private assets-src refs now
  for (const rel of ['showcase/clock-ref.png', 'showcase/nightstand-ref.png']) assert.equal(fs.existsSync(path.join('public', rel)), false, 'public copy removed: ' + rel);
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

// 5. CLI: dry run is the default and lists both sets; --apply refuses without the release confirmation
const out = execFileSync(process.execPath, ['scripts/publishAssets.mjs'], { encoding: 'utf8' });
assert.match(out, /^DRY RUN/m);
assert.ok(out.includes('public (stay in dist') && out.includes('private (excluded from dist, uploaded to R2): ' + plan.private.length));
const env = { ...process.env };
delete env.NES_PUBLISH_CONFIRM;
const refused = spawnSync(process.execPath, ['scripts/publishAssets.mjs', '--apply'], { encoding: 'utf8', env });
assert.equal(refused.status, 2, '--apply without NES_PUBLISH_CONFIRM=release refuses');

// 6. built client (when present) has no private picture
if (fs.existsSync('dist/index.html')) {
  assert.deepEqual(findPrivateInDist('dist', plan), [], 'no private picture in dist');
  console.log('publishAssets: dist clean');
}
console.log('publishAssets: all checks passed (' + plan.public.length + ' public, ' + plan.private.length + ' private)');
