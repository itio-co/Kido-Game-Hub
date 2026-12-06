// gdp module unit tests: field validation, status rules, seed generator, seed/edit precedence over SQLite.
// Run by `npm test`. No secrets.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}
const store = await load('src/modules/gdp/store.ts');
const seedsGen = await import('../scripts/gdp-seeds.mjs');
const policies = await load('src/lib/policies.ts');

// ---- seeds file is in sync with docs/gdp (unique, sorted, every proposal file covered)
execFileSync(process.execPath, ['scripts/gdp-seeds.mjs', '--check'], { stdio: 'pipe' });
const seeds = (await load('src/modules/gdp/seeds.generated.ts')).GDP_SEEDS;
const proposalFiles = seedsGen.listProposalFiles();
assert.equal(seeds.length, proposalFiles.length, 'generated seeds cover every proposal file');
const ids = seeds.map((s) => s.id);
const idsFromFiles = proposalFiles.map((f) => path.basename(f).match(/^(GDP-\d{4})-/)[1]);
assert.deepEqual(ids, idsFromFiles);
assert.equal(new Set(ids).size, ids.length, 'unique ids');
assert.deepEqual(ids, [...ids].sort(), 'sorted by id');
for (const s of seeds) {
  assert.ok(store.isGdpStatus(s.status), `${s.id} status`);
  assert.ok(s.title && s.body.length > 50, `${s.id} has a title and body`);
  assert.ok(!/^---/.test(s.body), `${s.id} body has no frontmatter`);
}
assert.equal(seeds.find((s) => s.id === 'GDP-0001').targetVersion, '1.0.0');
assert.deepEqual(store.GDP_TYPES, ['minigame', 'event', 'episode', 'mode', 'system']);

// ---- folder GDP with a companion file (temp fixture; does not touch docs/gdp)
function fixtureProposal(id, slug, title = 'Fixture title') {
  return `---
id: ${id}
title: ${title}
type: event
status: proposed
modules: []
gdd_modules: []
source_wish_ids: []
created: 2026-12-06T12:00:00+07:00
seed_rev: 1
---

# ${title}

This is a fixture proposal body used only in tests.
`;
}

function withTempGdpDir(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gdp-seeds-'));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

withTempGdpDir((dir) => {
  mkdirSync(path.join(dir, 'GDP-0099-folder-fixture'));
  writeFileSync(path.join(dir, 'GDP-0099-folder-fixture', 'GDP-0099-folder-fixture.md'), fixtureProposal('GDP-0099', 'folder-fixture'));
  writeFileSync(path.join(dir, 'GDP-0099-folder-fixture', 'storyboard-case-02.md'), '# storyboard companion, must be ignored\n');
  writeFileSync(path.join(dir, 'README.md'), '# not a proposal\n');
  const files = seedsGen.listProposalFiles(dir);
  assert.equal(files.length, 1);
  assert.equal(path.basename(files[0]), 'GDP-0099-folder-fixture.md');
  const folderSeeds = seedsGen.loadSeeds(dir);
  assert.deepEqual(folderSeeds.map((s) => s.id), ['GDP-0099']);
  assert.equal(folderSeeds[0].title, 'Fixture title');
  assert.ok(!folderSeeds[0].body.includes('storyboard'));
  assert.ok(!/^---/.test(folderSeeds[0].body));
  writeFileSync(path.join(dir, 'GDP-0001-flat.md'), fixtureProposal('GDP-0001', 'flat', 'Flat title'));
  assert.deepEqual(seedsGen.loadSeeds(dir).map((s) => s.id), ['GDP-0001', 'GDP-0099']);
});

withTempGdpDir((dir) => {
  writeFileSync(path.join(dir, 'GDP-0001-flat.md'), fixtureProposal('GDP-0001', 'flat'));
  mkdirSync(path.join(dir, 'GDP-0001-dup'));
  writeFileSync(path.join(dir, 'GDP-0001-dup', 'GDP-0001-dup.md'), fixtureProposal('GDP-0001', 'dup'));
  assert.throws(() => seedsGen.listProposalFiles(dir), /duplicate GDP-0001/);
});

withTempGdpDir((dir) => {
  mkdirSync(path.join(dir, 'GDP-0098-empty'));
  writeFileSync(path.join(dir, 'GDP-0098-empty', 'storyboard-case-02.md'), '# companion only\n');
  assert.throws(() => seedsGen.listProposalFiles(dir), /missing GDP-0098-\*\.md proposal/);
});

// ---- frontmatter parser
const fm = seedsGen.parseFrontmatter('---\nid: GDP-0009\ntitle: "x"\nmodules: [a, b-c]\ngdd_modules: []\n---\n\n# body\n');
assert.deepEqual(fm.meta, { id: 'GDP-0009', title: 'x', modules: ['a', 'b-c'], gdd_modules: [] });
assert.equal(fm.body, '# body\n');
assert.throws(() => seedsGen.seedOf('GDP-0009-x.md', '---\nid: GDP-0009\ntitle: t\nstatus: done\ncreated: 2026-12-05T00:00:00+07:00\nseed_rev: 1\n---\nb'), /status/);
assert.throws(() => seedsGen.seedOf('GDP-0009-x.md', '---\nid: GDP-0009\ntitle: t\nstatus: superseded\ncreated: 2026-12-05T00:00:00+07:00\nseed_rev: 1\n---\nb'), /superseded_by/);
assert.throws(() => seedsGen.seedOf('GDP-0008-x.md', '---\nid: GDP-0009\ntitle: t\nstatus: proposed\ncreated: 2026-12-05T00:00:00+07:00\nseed_rev: 1\n---\nb'), /file name/);

// ---- field validation
assert.deepEqual(store.parseModules('event-core, event-01 event-core'), ['event-core', 'event-01']);
assert.equal(store.parseModules('Event'), null);
assert.equal(store.parseModules(['../x']), null);
assert.deepEqual(store.parseWishIds(['abcdEFGH_1234-xyz']), ['abcdEFGH_1234-xyz']);
assert.equal(store.parseWishIds(['short']), null);
assert.equal(store.parseWishIds(Array.from({ length: 51 }, (_, i) => `wishid-${String(i).padStart(4, '0')}`)), null);
let f = store.parseGdpFields({ title: '  A\nB  ', targetVersion: '1.0.0', modules: 'gdp' }, false);
assert.equal(f.ok, true);
assert.equal(f.fields.title, 'A B');
assert.equal(f.fields.body, '');
assert.deepEqual(f.fields.sourceWishIds, []);
assert.equal(store.parseGdpFields({ title: '' }, false).error, 'bad-title');
assert.equal(store.parseGdpFields({ title: 'x'.repeat(201) }, false).error, 'bad-title');
assert.equal(store.parseGdpFields({ title: 'x', targetVersion: 'v1' }, false).error, 'bad-target-version');
assert.equal(store.parseGdpFields({ title: 'x', body: 'x'.repeat(store.GDP_MAX_BODY + 1) }, false).error, 'body-too-large');
assert.equal(store.parseGdpFields({ gddModules: 'BAD!' }, true).error, 'bad-gdd-modules');
assert.equal(store.parseGdpFields({ type: 'quest' }, true).error, 'bad-type');
assert.equal(store.parseGdpFields({ type: 'minigame' }, true).fields.type, 'minigame');
assert.equal(store.parseGdpFields({ type: '' }, true).fields.type, null);
f = store.parseGdpFields({ author: 'me' }, true);
assert.deepEqual(f.fields, { author: 'me' }, 'partial edit keeps only given keys');
assert.equal(store.parseCommentBody({ body: '  hi \r\n there ' }), 'hi \n there');
assert.equal(store.parseCommentBody({ body: '   ' }), null);
assert.equal(store.parseCommentBody({ body: 'x'.repeat(store.GDP_MAX_COMMENT + 1) }), null);

// ---- status rules
const cur = { id: 'GDP-0001', status: 'proposed' };
assert.equal(store.checkStatusChange(cur, { status: 'proposed' }).error, 'same-status');
assert.equal(store.checkStatusChange(cur, { status: 'nope' }).error, 'bad-status');
assert.equal(store.checkStatusChange(cur, { status: 'superseded' }).error, 'bad-superseded-by');
assert.equal(store.checkStatusChange(cur, { status: 'superseded', supersededBy: 'GDP-0001' }).error, 'self-supersede');
assert.deepEqual(store.checkStatusChange(cur, { status: 'superseded', supersededBy: 'GDP-0002', note: 'n' }), { ok: true, to: 'superseded', supersededBy: 'GDP-0002', note: 'n' });
assert.equal(store.checkStatusChange(cur, { status: 'accepted', supersededBy: 'GDP-0002' }).supersededBy, null);
assert.equal(store.actorRole('god:abc'), 'god');
assert.equal(store.actorRole('password'), 'password');
assert.equal(store.gdpIdOf(7), 'GDP-0007');

// ---- RBAC catalog
for (const a of ['gdp:read', 'gdp:write', 'gdp:comment']) assert.ok(policies.isPolicyAction(a), a);
assert.ok(!policies.GOD_SEED_ACTIONS.some((a) => a.startsWith('gdp:')), 'gdp actions come from their own seed policy');
assert.deepEqual(policies.GOD_GDP_SEED_ACTIONS, ['gdp:read', 'gdp:comment']);
assert.ok(policies.ACTION_GROUPS.find((g) => g.id === 'design').actions.includes('gdp:comment'));

// ---- seed precedence over SQLite
const sqlite = new DatabaseSync(':memory:');
const db = {
  prepare(sql) {
    let args = [];
    return {
      bind(...a) { args = a; return this; },
      async first() { return sqlite.prepare(sql).get(...args) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; },
      async run() { const r = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
  },
};
const seed = { ...seeds[1], id: 'GDP-0002', seedRev: 1, title: 'v1' };
await store.ensureGdpTables(db, [seed], 1000);
assert.equal(sqlite.prepare('SELECT title, seed_rev FROM gdp_proposals').get().title, 'v1');
assert.equal(await store.applySeed(db, seed, 2000), false, 'same seed_rev is a no-op');
assert.equal(await store.applySeed(db, { ...seed, title: 'v2', seedRev: 2 }, 3000), true, 'newer seed_rev refreshes an unedited row');
assert.equal(sqlite.prepare('SELECT title FROM gdp_proposals').get().title, 'v2');
const edited = await store.updateGdp(db, 'GDP-0002', { title: 'mine' }, 'god:p1', 4000);
assert.equal(edited.status, 200);
assert.equal(edited.body.gdp.seeded, false);
assert.equal(await store.applySeed(db, { ...seed, title: 'v3', seedRev: 3 }, 5000), false, 'an edited row is never overwritten by a seed');
assert.equal(sqlite.prepare('SELECT title FROM gdp_proposals').get().title, 'mine');
const created = await store.createGdp(db, { title: 'next' }, 'password', 6000);
assert.equal(created.body.gdp.id, 'GDP-0003', 'next id follows the highest');
assert.equal(created.body.gdp.author, 'password');
assert.equal(created.body.gdp.type, null);
const typed = await store.updateGdp(db, 'GDP-0003', { type: 'system', updatedAt: created.body.gdp.updatedAt }, 'password', 6500);
assert.equal(typed.body.gdp.type, 'system');
const conflict = await store.updateGdp(db, 'GDP-0003', { title: 'x', updatedAt: 1 }, 'password', 7000);
assert.equal(conflict.status, 409);
// ---- type column is added on a pre-019 table
const oldDbSql = new DatabaseSync(':memory:');
oldDbSql.exec(`CREATE TABLE gdp_proposals (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'proposed',
  superseded_by TEXT, modules_json TEXT NOT NULL DEFAULT '[]', gdd_modules_json TEXT NOT NULL DEFAULT '[]',
  source_wish_ids_json TEXT NOT NULL DEFAULT '[]', target_version TEXT, author TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  created_by TEXT NOT NULL, updated_by TEXT NOT NULL, seed_rev INTEGER
)`);
const oldDb = {
  prepare(sql) {
    let args = [];
    return {
      bind(...a) { args = a; return this; },
      async first() { return oldDbSql.prepare(sql).get(...args) ?? null; },
      async all() { return { results: oldDbSql.prepare(sql).all(...args) }; },
      async run() { const r = oldDbSql.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
  },
};
await store.ensureGdpTables(oldDb, [{ ...seeds[0], id: 'GDP-0001', seedRev: 1 }], 8000);
assert.equal(oldDbSql.prepare(`SELECT type FROM gdp_proposals WHERE id='GDP-0001'`).get().type, seeds[0].type);
console.log('ok gdp unit');
