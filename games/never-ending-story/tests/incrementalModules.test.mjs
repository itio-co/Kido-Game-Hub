import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildIncrementalModules,
  computeModuleSourceHash,
  findDanglingModuleImports,
  listIncrementalModules,
  relativeJsSpecifiers,
} from '../scripts/buildModules.mjs';
import { listModuleHistory, rollbackModule } from '../scripts/rollbackModule.mjs';
import { classifyChangedFiles, selectModuleTestCommands } from '../scripts/verifyChanged.mjs';

const NES_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 1. Module discovery audit (Q2: 11 Lab games + 5 easy older games = 16)
const mods = listIncrementalModules(NES_ROOT);
const ids = mods.map((m) => m.id);
const expectedLab = [
  'color-paths',
  'connecting-star',
  'knot-untangle',
  'lantern-shadow',
  'meawdoku',
  'quiz-dash',
  'river-crossing',
  'squirrel-go-nuts',
  'star-spin',
  'stirfry-grandma',
  'sudoku',
];
const expectedOlder = ['piano', 'rhythm', 'stirfry', 'typing', 'typist'];
for (const id of [...expectedLab, ...expectedOlder]) {
  assert.ok(ids.includes(id), `expected incremental module "${id}" to be included`);
}
for (const coreKept of ['crossword', 'jigsaw', 'slide', 'books', 'corporate-connect']) {
  assert.ok(!ids.includes(coreKept), `core-coupled module "${coreKept}" must stay in core`);
}
assert.equal(mods.length, 16, `expected 16 incremental modules, got ${mods.length}: ${ids.join(', ')}`);

// Dangling-import scanner (Wish #26): a published chunk that imports ./missing.js must fail
// even when the real build is clean.
{
  const scanRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nes-dangling-'));
  const modDir = path.join(scanRoot, 'modules', 'sudoku');
  fs.mkdirSync(modDir, { recursive: true });
  const entry = path.join(modDir, 'entry.js');
  fs.writeFileSync(entry, 'import { a } from "./minigame-core-DnAIvBDc.js";\nimport("./lab-missing.js");\nimport { b } from "svelte";\n');
  fs.writeFileSync(path.join(modDir, 'present.js'), 'export const ok = 1;\n');
  fs.writeFileSync(path.join(modDir, 'uses-present.js'), 'import { ok } from "./present.js";\nexport { ok };\n');
  const found = findDanglingModuleImports(scanRoot);
  assert.deepEqual(
    found.map((item) => item.specifier).sort(),
    ['./lab-missing.js', './minigame-core-DnAIvBDc.js'],
  );
  assert.equal(found.every((item) => item.file === 'modules/sudoku/entry.js'), true);
  assert.deepEqual(relativeJsSpecifiers('import { x } from "svelte/internal/client";\n'), []);
  fs.rmSync(scanRoot, { recursive: true, force: true });
}

// 2. Content hash determinism (Q4: content hash only)
const sudokuMod = mods.find((m) => m.id === 'sudoku');
const h1 = computeModuleSourceHash(sudokuMod, NES_ROOT);
const h2 = computeModuleSourceHash(sudokuMod, NES_ROOT);
assert.equal(h1, h2);
assert.match(h1, /^[0-9a-f]{16}$/);

// 3. Incremental build cache-miss -> cache-hit + per-module rollback (Q1, Q3, Q6)
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nes-inc-test-'));
try {
  const distDir = path.join(tmpRoot, 'dist');
  const cacheDir = path.join(tmpRoot, 'cache');
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><html><head><title>NES</title></head><body></body></html>');

  // First run: cache miss
  // Every standalone module, not only sudoku: the same lib build emitted the broken sibling chunks.
  const first = await buildIncrementalModules({
    root: NES_ROOT,
    distDir,
    cacheDir,
    only: ids,
    skipPrecache: true,
  });
  assert.deepEqual(first.stats.built.sort(), [...ids].sort());
  assert.deepEqual(first.stats.cached, []);
  assert.deepEqual(findDanglingModuleImports(distDir), [], 'built modules must not import missing relative .js chunks');
  for (const id of ids) {
    const published = fs.readFileSync(path.join(distDir, first.manifest.modules[id].file), 'utf8');
    assert.deepEqual(relativeJsSpecifiers(published), [], `${id} must be one file (no sibling chunk imports)`);
    const dirJs = fs.readdirSync(path.dirname(path.join(distDir, first.manifest.modules[id].file))).filter((name) => name.endsWith('.js'));
    assert.deepEqual(dirJs, [path.basename(first.manifest.modules[id].file)], `${id} published extra js chunks`);
  }
  assert.match(
    fs.readFileSync(path.join(distDir, first.manifest.modules.sudoku.file), 'utf8'),
    /lab-sudoku/,
    'sudoku chunk must contain the lab view, not a shell that imports it from a missing chunk',
  );
  const manifestPath = path.join(distDir, 'modules', 'manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'manifest.json written');
  assert.ok(fs.existsSync(path.join(distDir, 'modules', 'published-games.json')), 'published-games.json written');
  const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('<script type="importmap">'), 'importmap injected into index.html');

  // Second run: unchanged -> 100% cache hit
  const second = await buildIncrementalModules({
    root: NES_ROOT,
    distDir,
    cacheDir,
    only: ids,
    skipRuntime: true,
    skipPrecache: true,
  });
  assert.deepEqual(second.stats.built, []);
  assert.deepEqual(second.stats.cached.sort(), [...ids].sort());
  assert.deepEqual(findDanglingModuleImports(distDir), []);

  // Simulate an older retained chunk in cache + manifest, then test rollback
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const currentHash = manifest.modules.sudoku.current;
  const oldHash = '000000000000abcd';
  const oldFile = `modules/sudoku/${oldHash}.js`;
  const oldCachePath = path.join(cacheDir, 'chunks', 'sudoku', `${oldHash}.js`);
  fs.mkdirSync(path.dirname(oldCachePath), { recursive: true });
  fs.writeFileSync(oldCachePath, 'export default function OldSudoku() {}');
  manifest.modules.sudoku.retained.push({
    hash: oldHash,
    sourceHash: '1111111111111111',
    file: oldFile,
    size: 38,
    builtAt: '2026-12-18T00:00:00.000Z',
  });
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  // Dry run does not mutate manifest
  const dry = rollbackModule({ distDir, cacheDir, moduleId: 'sudoku', dryRun: true });
  assert.equal(dry.changed, true);
  assert.equal(dry.current, oldHash);
  assert.equal(JSON.parse(fs.readFileSync(manifestPath, 'utf8')).modules.sudoku.current, currentHash);

  // Real rollback switches pointer + restores missing chunk from cache
  const rb = rollbackModule({ distDir, cacheDir, moduleId: 'sudoku' });
  assert.equal(rb.changed, true);
  assert.equal(rb.previous, currentHash);
  assert.equal(rb.current, oldHash);
  assert.equal(rb.restoredFromCache, true);
  assert.ok(fs.existsSync(path.join(distDir, oldFile)), 'rolled-back chunk restored to dist');
  const afterRb = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(afterRb.modules.sudoku.current, oldHash);
  assert.equal(afterRb.modules.sudoku.file, oldFile);
  assert.equal(afterRb.modules.sudoku.rolledBackFrom, currentHash);

  // Roll forward back to currentHash works because retained history is preserved
  const hist = listModuleHistory({ distDir, moduleId: 'sudoku' });
  assert.equal(hist.retained.length, 2);
  const rf = rollbackModule({ distDir, cacheDir, moduleId: 'sudoku', targetHash: currentHash });
  assert.equal(rf.changed, true);
  assert.equal(rf.current, currentHash);

  // Unknown module / hash errors cleanly
  assert.throws(() => rollbackModule({ distDir, cacheDir, moduleId: 'nonexistent' }), /unknown incremental module/);
  assert.throws(() => rollbackModule({ distDir, cacheDir, moduleId: 'sudoku', targetHash: 'deadbeef' }), /not in retained history/);
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}

// 4. Module-only verify classifier (Q5)
const modOnly = classifyChangedFiles(
  ['games/never-ending-story/src/modules/sudoku/board.ts', 'games/never-ending-story/tests/sudoku.test.ts'],
  ids,
);
assert.equal(modOnly.mode, 'module-only');
assert.deepEqual(modOnly.modules, ['sudoku']);

const coreChange = classifyChangedFiles(
  ['games/never-ending-story/src/modules/sudoku/board.ts', 'games/never-ending-story/src/App.svelte'],
  ids,
);
assert.equal(coreChange.mode, 'full');

const nonIncChange = classifyChangedFiles(
  ['games/never-ending-story/src/modules/event-core/FlowView.svelte'],
  ids,
);
assert.equal(nonIncChange.mode, 'full');

const pkg = JSON.parse(fs.readFileSync(path.join(NES_ROOT, 'package.json'), 'utf8'));
const selected = selectModuleTestCommands(pkg.scripts.test, ['sudoku']);
assert.ok(selected.some((c) => c.startsWith('tsc ')), 'includes tsc compilation');
assert.ok(selected.some((c) => c.toLowerCase().includes('sudoku')), 'includes sudoku tests');
assert.ok(selected.length < 15, `narrowed test list should be much smaller than full suite (got ${selected.length})`);

console.log('incrementalModules.test.mjs ok');
