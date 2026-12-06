// gdp module unit tests: field validation, status rules, seed generator, seed/edit precedence over SQLite.
// Run by `npm test`. No secrets.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
const gid = await load('src/modules/gdp/ids.ts');

// ---- committed seeds.generated.ts stays valid offline (unique, sorted); not checked against a live clone
const seeds = (await load('src/modules/gdp/seeds.generated.ts')).GDP_SEEDS;
assert.ok(seeds.length >= 1, 'committed seeds file is not empty');
const ids = seeds.map((s) => s.id);
assert.equal(new Set(ids).size, ids.length, 'unique ids');
assert.deepEqual(ids, [...ids].sort(), 'sorted by id');
for (const s of seeds) {
  assert.ok(store.isGdpStatus(s.status), `${s.id} status`);
  assert.ok(s.title && s.body.length > 50, `${s.id} has a title and body`);
  assert.ok(!/^---/.test(s.body), `${s.id} body has no frontmatter`);
}
assert.ok(seeds.every((s) => /^GAME-\d{4}$/.test(s.id)), 'committed seeds are GAME ids only');
const expectedSeedRev = { 'GAME-0001': 12, 'GAME-0002': 9, 'GAME-0003': 5, 'GAME-0004': 10, 'GAME-0005': 8, 'GAME-0006': 5, 'GAME-0007': 4, 'GAME-0008': 13, 'GAME-0009': 5 };
assert.equal(seeds.length, 9);
for (const s of seeds) {
  assert.equal(s.seedRev, expectedSeedRev[s.id], `${s.id} seedRev`);
  assert.equal(s.status, 'proposed', `${s.id} seed status stays proposed`);
}
assert.ok(seeds.find((s) => s.id === 'GAME-0001').legacyId === 'GDP-0002', 'GAME-0001 keeps its legacy id');
assert.deepEqual(store.GDP_TYPES, ['minigame', 'event', 'episode', 'mode', 'system']);

// ---- folder GDP with a companion file (temp fixture; no in-repo docs/gdp)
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
  mkdirSync(path.join(dir, 'GAME-0099-folder-fixture'));
  writeFileSync(path.join(dir, 'GAME-0099-folder-fixture', 'GAME-0099-folder-fixture.md'), fixtureProposal('GAME-0099', 'folder-fixture'));
  writeFileSync(path.join(dir, 'GAME-0099-folder-fixture', 'storyboard-case-02.md'), '# storyboard companion, must be ignored\n');
  writeFileSync(path.join(dir, 'README.md'), '# not a proposal\n');
  const files = seedsGen.listProposalFiles(dir);
  assert.equal(files.length, 1);
  assert.equal(path.basename(files[0]), 'GAME-0099-folder-fixture.md');
  const folderSeeds = seedsGen.loadSeeds(dir);
  assert.deepEqual(folderSeeds.map((s) => s.id), ['GAME-0099']);
  assert.equal(folderSeeds[0].title, 'Fixture title');
  assert.ok(!folderSeeds[0].body.includes('storyboard'));
  assert.ok(!/^---/.test(folderSeeds[0].body));
  writeFileSync(path.join(dir, 'GAME-0001-flat.md'), fixtureProposal('GAME-0001', 'flat', 'Flat title'));
  assert.deepEqual(seedsGen.loadSeeds(dir).map((s) => s.id), ['GAME-0001', 'GAME-0099']);
});

withTempGdpDir((dir) => {
  writeFileSync(path.join(dir, 'GAME-0001-flat.md'), fixtureProposal('GAME-0001', 'flat'));
  mkdirSync(path.join(dir, 'GAME-0001-dup'));
  writeFileSync(path.join(dir, 'GAME-0001-dup', 'GAME-0001-dup.md'), fixtureProposal('GAME-0001', 'dup'));
  assert.throws(() => seedsGen.listProposalFiles(dir), /duplicate GAME-0001/);
});

withTempGdpDir((dir) => {
  mkdirSync(path.join(dir, 'GAME-0098-empty'));
  writeFileSync(path.join(dir, 'GAME-0098-empty', 'storyboard-case-02.md'), '# companion only\n');
  assert.throws(() => seedsGen.listProposalFiles(dir), /missing GAME-0098-\*\.md proposal/);
});

function runSeeds(args, env = {}) {
  try {
    const stdout = execFileSync(process.execPath, ['scripts/gdp-seeds.mjs', ...args], {
      encoding: 'utf8', stdio: 'pipe', env: { ...process.env, ...env },
    });
    return { status: 0, stdout, stderr: '' };
  } catch (e) {
    return { status: e.status ?? 1, stdout: e.stdout || '', stderr: e.stderr || '' };
  }
}

// ---- repo layout: scan <dir>/gdp/, skip .gitkeep and README.md
withTempGdpDir((dir) => {
  const gdp = path.join(dir, 'gdp');
  mkdirSync(path.join(gdp, 'GAME-0099-folder-fixture'), { recursive: true });
  writeFileSync(path.join(gdp, 'GAME-0099-folder-fixture', 'GAME-0099-folder-fixture.md'), fixtureProposal('GAME-0099', 'folder-fixture'));
  writeFileSync(path.join(gdp, 'GAME-0099-folder-fixture', 'storyboard-case-02.md'), '# companion, ignored\n');
  writeFileSync(path.join(gdp, 'README.md'), '# not a proposal\n');
  writeFileSync(path.join(gdp, '.gitkeep'), '');
  writeFileSync(path.join(dir, 'README.md'), '# repo readme, ignored\n');
  assert.equal(seedsGen.resolveSourceDir(dir), gdp);
  assert.equal(seedsGen.resolveSourceDir(gdp), gdp);
  const files = seedsGen.listProposalFiles(dir);
  assert.equal(files.length, 1);
  assert.equal(path.basename(files[0]), 'GAME-0099-folder-fixture.md');
  assert.deepEqual(seedsGen.loadSeeds(dir).map((s) => s.id), ['GAME-0099']);
  const out = path.join(dir, 'seeds.ts');
  const written = runSeeds(['--dir', dir, '--out', out]);
  assert.equal(written.status, 0, written.stderr);
  assert.ok(existsSync(out));
  const check = runSeeds(['--check', '--dir', dir, '--out', out]);
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /ok gdp seeds in sync/);
  const envRun = runSeeds(['--out', out, '--check'], { GDP_DIR: dir });
  assert.equal(envRun.status, 0, envRun.stderr);
});

// ---- empty source must not overwrite the seeds file (unless --allow-empty)
withTempGdpDir((dir) => {
  writeFileSync(path.join(dir, 'README.md'), '# empty clone\n');
  writeFileSync(path.join(dir, '.gitkeep'), '');
  mkdirSync(path.join(dir, 'gdp'));
  writeFileSync(path.join(dir, 'gdp', 'README.md'), '# no proposals yet\n');
  writeFileSync(path.join(dir, 'gdp', '.gitkeep'), '');
  assert.deepEqual(seedsGen.listProposalFiles(dir), []);
  const out = path.join(dir, 'seeds.generated.ts');
  writeFileSync(out, 'KEEP ME\n');
  const refused = runSeeds(['--dir', dir, '--out', out]);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /no GDP proposals found/);
  assert.equal(readFileSync(out, 'utf8'), 'KEEP ME\n');
  const checkEmpty = runSeeds(['--check', '--dir', dir, '--out', out]);
  assert.equal(checkEmpty.status, 1);
  assert.match(checkEmpty.stderr, /no GDP proposals found/);
  assert.equal(readFileSync(out, 'utf8'), 'KEEP ME\n');
  const allowed = runSeeds(['--dir', dir, '--out', out, '--allow-empty']);
  assert.equal(allowed.status, 0, allowed.stderr);
  assert.match(readFileSync(out, 'utf8'), /export const GDP_SEEDS: GdpSeed\[] = \[];/);
});

// ---- default dir is the gitignored clone folder, not docs/gdp
assert.ok(seedsGen.DEFAULT_DIR.endsWith(path.join(".gdp-src", "game")));
assert.ok(!seedsGen.DEFAULT_DIR.includes(`${path.sep}docs${path.sep}gdp`));

// ---- frontmatter parser
const fm = seedsGen.parseFrontmatter('---\nid: GAME-0009\ntitle: "x"\nmodules: [a, b-c]\ngdd_modules: []\n---\n\n# body\n');
assert.deepEqual(fm.meta, { id: 'GAME-0009', title: 'x', modules: ['a', 'b-c'], gdd_modules: [] });
assert.equal(fm.body, '# body\n');
assert.throws(() => seedsGen.seedOf('GAME-0009-x.md', '---\nid: GAME-0009\ntitle: t\nstatus: done\ncreated: 2026-12-05T00:00:00+07:00\nseed_rev: 1\n---\nb'), /status/);
assert.throws(() => seedsGen.seedOf('GAME-0009-x.md', '---\nid: GAME-0009\ntitle: t\nstatus: superseded\ncreated: 2026-12-05T00:00:00+07:00\nseed_rev: 1\n---\nb'), /superseded_by/);
assert.throws(() => seedsGen.seedOf('GAME-0008-x.md', '---\nid: GAME-0009\ntitle: t\nstatus: proposed\ncreated: 2026-12-05T00:00:00+07:00\nseed_rev: 1\n---\nb'), /file name/);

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
const cur = { id: 'GAME-0001', status: 'proposed' };
assert.equal(store.checkStatusChange(cur, { status: 'proposed' }).error, 'same-status');
assert.equal(store.checkStatusChange(cur, { status: 'nope' }).error, 'bad-status');
assert.equal(store.checkStatusChange(cur, { status: 'superseded' }).error, 'bad-superseded-by');
assert.equal(store.checkStatusChange(cur, { status: 'superseded', supersededBy: 'GAME-0001' }).error, 'self-supersede');
assert.deepEqual(store.checkStatusChange(cur, { status: 'superseded', supersededBy: 'GAME-0002', note: 'n' }), { ok: true, to: 'superseded', supersededBy: 'GAME-0002', note: 'n' });
assert.equal(store.checkStatusChange(cur, { status: 'accepted', supersededBy: 'GAME-0002' }).supersededBy, null);
assert.equal(store.actorRole('god:abc'), 'god');
assert.equal(store.actorRole('password'), 'password');
assert.equal(gid.gdpIdFor('game', 7), 'GAME-0007');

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
const seed = { ...seeds[1], id: 'GAME-0002', seedRev: 1, title: 'v1' };
await store.ensureGdpTables(db, [seed], 1000);
assert.equal(sqlite.prepare('SELECT title, seed_rev FROM gdp_proposals').get().title, 'v1');
assert.equal(await store.applySeed(db, seed, 2000), false, 'same seed_rev is a no-op');
assert.equal(await store.applySeed(db, { ...seed, title: 'v2', seedRev: 2, status: 'accepted' }, 3000), true, 'newer seed_rev refreshes an unedited row');
assert.equal(sqlite.prepare('SELECT title FROM gdp_proposals').get().title, 'v2');
assert.equal(sqlite.prepare('SELECT status FROM gdp_proposals').get().status, 'proposed', 'a seed refresh never overwrites status');
const edited = await store.updateGdp(db, 'GAME-0002', { title: 'mine' }, 'god:p1', 4000);
assert.equal(edited.status, 200);
assert.equal(edited.body.gdp.seeded, false);
assert.equal(await store.applySeed(db, { ...seed, title: 'v3', seedRev: 3 }, 5000), false, 'an edited row is never overwritten by a seed');
assert.equal(sqlite.prepare('SELECT title FROM gdp_proposals').get().title, 'mine');
const created = await store.createGdp(db, { title: 'next' }, 'password', 6000);
assert.equal(created.body.gdp.id, 'GAME-0003', 'next id follows the highest');
assert.equal(created.body.gdp.author, 'password');
assert.equal(created.body.gdp.type, null);
const typed = await store.updateGdp(db, 'GAME-0003', { type: 'system', updatedAt: created.body.gdp.updatedAt }, 'password', 6500);
assert.equal(typed.body.gdp.type, 'system');
const conflict = await store.updateGdp(db, 'GAME-0003', { title: 'x', updatedAt: 1 }, 'password', 7000);
assert.equal(conflict.status, 409);

// ---- prod-like: GAME row with seed_rev NULL (God accept / never-gdp PUT) gets content from a newer seed, status kept
function d1(sql) {
  return {
    prepare(q) {
      let args = [];
      return {
        bind(...a) { args = a; return this; },
        async first() { return sql.prepare(q).get(...args) ?? null; },
        async all() { return { results: sql.prepare(q).all(...args) }; },
        async run() { const r = sql.prepare(q).run(...args); return { meta: { changes: Number(r.changes) } }; },
      };
    },
  };
}
const healSql = new DatabaseSync(':memory:');
const putSeed = { ...seeds.find((s) => s.id === 'GAME-0005'), seedRev: 1, title: 'old', status: 'proposed' };
await store.ensureGdpTables(d1(healSql), [putSeed], 10_000);
healSql.prepare("UPDATE gdp_proposals SET status='accepted', seed_rev=NULL, title='god-put', updated_by='service:never-gdp' WHERE id=?").run('GAME-0005');
healSql.prepare('DELETE FROM god_meta WHERE key=?').run(store.GDP_GAME_NULL_SEED_REV_HEAL);
const nextSeed = { ...putSeed, seedRev: 8, title: 'v8', status: 'proposed' };
await store.ensureGdpTables(d1(healSql), [nextSeed], 11_000);
const healed = healSql.prepare('SELECT title, status, seed_rev FROM gdp_proposals WHERE id=?').get('GAME-0005');
assert.equal(healed.title, 'v8', 'null seed_rev GAME row receives the new seed content at ensure');
assert.equal(healed.status, 'accepted', 'God-accepted status is not reverted to the seed status');
assert.equal(healed.seed_rev, 8);
assert.ok(healSql.prepare('SELECT value FROM god_meta WHERE key=?').get(store.GDP_GAME_NULL_SEED_REV_HEAL), 'heal flag is set');
// a later God edit stays protected: the one-shot flag is already set
healSql.prepare("UPDATE gdp_proposals SET title='god-later', seed_rev=NULL, updated_by='super_god:x' WHERE id=?").run('GAME-0005');
await store.ensureGdpTables(d1(healSql), [nextSeed], 12_000);
const afterEdit = healSql.prepare('SELECT title, status, seed_rev FROM gdp_proposals WHERE id=?').get('GAME-0005');
assert.equal(afterEdit.title, 'god-later', 'a later God edit is not overwritten on the next ensure');
assert.equal(afterEdit.status, 'accepted');
assert.equal(afterEdit.seed_rev, null);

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
await store.ensureGdpTables(oldDb, [{ ...seeds[0], id: 'GAME-0001', seedRev: 1 }], 8000);
assert.equal(oldDbSql.prepare(`SELECT type FROM gdp_proposals WHERE id='GAME-0001'`).get().type, seeds[0].type);
console.log('ok gdp unit');
