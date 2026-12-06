// nes-pbac migration 024 on a local SQLite copy of the pre-024 prod schema (node:sqlite standing in for D1; prod is never touched).
// Checks the id remap (rows, events, comments, superseded_by), kind/legacy_id, the new tables, idempotent re-runs, cleanup of a stale
// re-seeded GDP-NNNN, and that the Worker heal path (healGdpIds) lands on exactly the same data as the SQL file.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}
const store = await load('src/modules/gdp/store.ts');
const groups = await load('src/lib/groupStore.ts');
const legacy = JSON.parse(readFileSync('src/modules/gdp/legacyIds.json', 'utf8'));
const migration = readFileSync('worker/migrations/024_pbac.sql', 'utf8');

const OLD_SCHEMA = `
CREATE TABLE gdp_proposals (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'proposed', type TEXT NOT NULL DEFAULT '', superseded_by TEXT,
  modules_json TEXT NOT NULL DEFAULT '[]', gdd_modules_json TEXT NOT NULL DEFAULT '[]', source_wish_ids_json TEXT NOT NULL DEFAULT '[]',
  target_version TEXT, author TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  created_by TEXT NOT NULL, updated_by TEXT NOT NULL, seed_rev INTEGER);
CREATE INDEX gdp_proposals_status ON gdp_proposals (status, id);
CREATE TABLE gdp_events (id INTEGER PRIMARY KEY AUTOINCREMENT, gdp_id TEXT NOT NULL, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, from_status TEXT, to_status TEXT, note TEXT);
CREATE TABLE gdp_comments (id INTEGER PRIMARY KEY AUTOINCREMENT, gdp_id TEXT NOT NULL, author_id TEXT NOT NULL, author_name TEXT NOT NULL DEFAULT '', body TEXT NOT NULL, created_at INTEGER NOT NULL, deleted_at INTEGER, deleted_by TEXT);`;

function oldDb() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(OLD_SCHEMA);
  for (const old of Object.keys(legacy)) {
    const n = Number(old.slice(4));
    sql.prepare('INSERT INTO gdp_proposals (id, title, status, type, superseded_by, body, created_at, updated_at, created_by, updated_by, seed_rev) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(old, `title ${old}`, n === 3 ? 'superseded' : 'proposed', 'event', n === 3 ? 'GDP-0004' : null, `body of ${old}`, n, n, 'seed', 'seed', 1);
    sql.prepare('INSERT INTO gdp_events (gdp_id, at, actor, action) VALUES (?,?,?,?)').run(old, n, 'seed', 'seed');
    sql.prepare('INSERT INTO gdp_comments (gdp_id, author_id, author_name, body, created_at) VALUES (?,?,?,?,?)').run(old, 'god:x', 'x', `comment on ${old}`, n);
  }
  return sql;
}
const d1 = (sql) => ({
  prepare(q) {
    let args = [];
    return {
      bind(...a) { args = a; return this; },
      async first() { return sql.prepare(q).get(...args) ?? null; },
      async all() { return { results: sql.prepare(q).all(...args) }; },
      async run() { const r = sql.prepare(q).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
  },
});
const snapshot = (sql) => ({
  gdps: sql.prepare('SELECT id, title, status, type, kind, legacy_id, superseded_by, body, seed_rev FROM gdp_proposals ORDER BY id').all().map((r) => ({ ...r })),
  events: sql.prepare('SELECT gdp_id, action FROM gdp_events ORDER BY id').all().map((r) => ({ ...r })),
  comments: sql.prepare('SELECT gdp_id, body FROM gdp_comments ORDER BY id').all().map((r) => ({ ...r })),
});

// ---- SQL file
const a = oldDb();
a.exec(migration);
const s1 = snapshot(a);
assert.equal(s1.gdps.length, 16);
for (const [old, next] of Object.entries(legacy)) {
  const row = s1.gdps.find((g) => g.id === next);
  assert.ok(row, `${next} exists`);
  assert.equal(row.legacy_id, old);
  assert.equal(row.kind, next.split('-')[0].toLowerCase());
  assert.equal(row.title, `title ${old}`, 'content is preserved');
  assert.equal(row.body, `body of ${old}`);
  assert.equal(row.seed_rev, 1);
  assert.ok(s1.events.some((e) => e.gdp_id === next), `${next} history moved`);
  assert.ok(s1.comments.some((c) => c.gdp_id === next && c.body === `comment on ${old}`), `${next} comment moved`);
}
assert.ok(!s1.gdps.some((g) => g.id.startsWith('GDP-')) && !s1.events.some((e) => e.gdp_id.startsWith('GDP-')) && !s1.comments.some((c) => c.gdp_id.startsWith('GDP-')), 'no old id left anywhere');
assert.equal(s1.gdps.find((g) => g.id === 'GAME-0002').superseded_by, 'GAME-0003', 'superseded_by follows the remap (GDP-0003 -> GDP-0004)');
assert.deepEqual(['game', 'event', 'feature'].map((k) => s1.gdps.filter((g) => g.kind === k).length), [9, 3, 4]);
assert.ok(!s1.gdps.some((g) => g.kind === 'infra'), 'no infra kind (nes-infra is not a GDP repo)');
assert.equal(a.prepare("SELECT count(*) n FROM sqlite_master WHERE type='index' AND name IN ('gdp_proposals_status','gdp_proposals_kind','gdp_proposals_legacy')").get().n, 3);
assert.equal(a.prepare("SELECT count(*) n FROM sqlite_master WHERE name='gdp_proposals_v2'").get().n, 0, 'no leftover rebuild table');
assert.equal(a.prepare('SELECT count(*) n FROM gdp_legacy_ids').get().n, Object.keys(legacy).length);
for (const t of ['rbac_groups', 'player_groups', 'rbac_group_audit', 'player_github_links', 'github_link_pending', 'github_sync_log']) {
  assert.equal(a.prepare('SELECT count(*) n FROM sqlite_master WHERE name=?').get(t).n, 1, `${t} created`);
}
assert.deepEqual(a.prepare('SELECT id FROM rbac_groups ORDER BY id').all().map((r) => r.id), ['event:admin', 'event:read', 'event:write', 'feature:admin', 'feature:read', 'feature:write', 'game:admin', 'game:read', 'game:write', 'infra:admin', 'infra:read', 'infra:write']);
assert.equal(a.prepare("SELECT repo FROM rbac_groups WHERE id='infra:read'").get().repo, 'itio-co/nes-infra');
// the catalog the Worker would insert is identical (same rows whichever path ran first)
await groups.ensureGroupTables(d1(a));
assert.equal(a.prepare('SELECT count(*) n FROM rbac_groups').get().n, 12);

// ---- idempotent: a second run changes nothing
a.exec(migration);
assert.deepEqual(snapshot(a), s1, 're-run is a no-op');

// ---- an old Worker re-seeds GDP-0002 (and a comment lands on it) between migration and deploy: re-running the file cleans it up
a.prepare('INSERT INTO gdp_proposals (id, title, status, created_at, updated_at, created_by, updated_by, seed_rev) VALUES (?,?,?,?,?,?,?,?)').run('GDP-0002', 'stale reseed', 'proposed', 99, 99, 'seed', 'seed', 1);
a.prepare('INSERT INTO gdp_comments (gdp_id, author_id, body, created_at) VALUES (?,?,?,?)').run('GDP-0002', 'god:y', 'late comment', 99);
a.exec(migration);
const s2 = snapshot(a);
assert.equal(s2.gdps.length, 16, 'the stale row collapsed into GAME-0001');
assert.equal(s2.gdps.find((g) => g.id === 'GAME-0001').title, 'title GDP-0002', 'the migrated row wins');
assert.ok(s2.comments.some((c) => c.gdp_id === 'GAME-0001' && c.body === 'late comment'), 'the late comment follows');

// ---- events renumbered into story order (t174u): the legacy map and a database a run of the first numbering wrote
assert.deepEqual([legacy['GDP-0001'], legacy['GDP-0008'], legacy['GDP-0010']], ['EVENT-0004', 'EVENT-0005', 'EVENT-0002']);
const FIRST = { 'EVENT-0004': 'EVENT-0001', 'EVENT-0005': 'EVENT-0002', 'EVENT-0002': 'EVENT-0003' };
function firstNumbering() {
  const f = oldDb();
  f.exec(migration);
  f.exec('DROP TABLE gdp_event_renumber');
  f.exec(`CREATE TABLE IF NOT EXISTS player_groups (player_id TEXT NOT NULL, group_id TEXT NOT NULL, scope TEXT NOT NULL DEFAULT '', granted_by TEXT NOT NULL, granted_at INTEGER NOT NULL, PRIMARY KEY (player_id, group_id, scope))`);
  f.prepare("UPDATE gdp_proposals SET superseded_by='EVENT-0002' WHERE id='FEATURE-0002'").run();
  f.prepare("INSERT INTO player_groups (player_id, group_id, scope, granted_by, granted_at) VALUES ('p1', 'event:write', 'gdp:EVENT-0002', 'a', 1)").run();
  for (const t of [['gdp_proposals', 'id'], ['gdp_proposals', 'superseded_by'], ['gdp_events', 'gdp_id'], ['gdp_comments', 'gdp_id']]) {
    for (const now of Object.keys(FIRST)) f.prepare(`UPDATE ${t[0]} SET ${t[1]}=? WHERE ${t[1]}=?`).run(`T-${now}`, now);
    for (const [now, was] of Object.entries(FIRST)) f.prepare(`UPDATE ${t[0]} SET ${t[1]}=? WHERE ${t[1]}=?`).run(was, `T-${now}`);
  }
  f.prepare("UPDATE player_groups SET scope='gdp:EVENT-0003' WHERE scope='gdp:EVENT-0002'").run();
  f.exec('DELETE FROM gdp_legacy_ids');
  for (const [o, n] of Object.entries(legacy)) f.prepare('INSERT INTO gdp_legacy_ids (old_id, new_id) VALUES (?,?)').run(o, FIRST[n] ?? n);
  assert.equal(f.prepare("SELECT legacy_id FROM gdp_proposals WHERE id='EVENT-0001'").get().legacy_id, 'GDP-0001', 'fixture: first numbering');
  return f;
}
const expected = { ...s1, gdps: s1.gdps.map((g) => (g.id === 'FEATURE-0002' ? { ...g, superseded_by: 'EVENT-0002' } : g)) };
const r1 = firstNumbering();
r1.exec(migration);
assert.deepEqual(snapshot(r1), expected, 'the SQL file moves first-numbering rows, history and comments onto the story-order ids');
assert.deepEqual(r1.prepare('SELECT scope FROM player_groups').all().map((r) => r.scope), ['gdp:EVENT-0002'], 'a gdp: scope follows its GDP');
assert.deepEqual(r1.prepare('SELECT old_id, new_id FROM gdp_legacy_ids WHERE old_id IN (?,?,?) ORDER BY old_id').all('GDP-0001', 'GDP-0008', 'GDP-0010').map((r) => r.new_id), ['EVENT-0004', 'EVENT-0005', 'EVENT-0002']);
r1.exec(migration);
assert.deepEqual(snapshot(r1), expected, 'a re-run after the move changes nothing');
r1.prepare("INSERT INTO gdp_proposals (id, title, status, kind, created_at, updated_at, created_by, updated_by) VALUES ('EVENT-0001', 'เยี่ยมบ้านย่า', 'implemented', 'event', 5, 5, 'sync', 'sync')").run();
r1.prepare("INSERT INTO gdp_proposals (id, title, status, kind, created_at, updated_at, created_by, updated_by) VALUES ('EVENT-0003', 'Halloween', 'proposed', 'event', 5, 5, 'sync', 'sync')").run();
r1.exec(migration);
assert.deepEqual(r1.prepare("SELECT id, title FROM gdp_proposals WHERE id IN ('EVENT-0001','EVENT-0003') ORDER BY id").all().map((r) => `${r.id} ${r.title}`), ['EVENT-0001 เยี่ยมบ้านย่า', 'EVENT-0003 Halloween'], 'the new EVENT-0001 / EVENT-0003 are never moved');
assert.equal(r1.prepare('SELECT count(*) n FROM gdp_proposals').get().n, 18);
// a run cut off between the two steps finishes on the next run
const r2 = firstNumbering();
const cut = migration.indexOf('UPDATE gdp_proposals SET id = (SELECT r.to_id');
r2.exec(migration.slice(0, cut));
assert.ok(r2.prepare("SELECT count(*) n FROM gdp_proposals WHERE id LIKE 'REMAP-%'").get().n === 3, 'fixture: cut after step one');
r2.exec(migration);
assert.deepEqual(snapshot(r2), expected, 'a cut-off run is finished by the next run');
// the Worker heal path does the same
const r3 = firstNumbering();
await store.healGdpIds(d1(r3));
assert.deepEqual(snapshot(r3), expected, 'healGdpIds moves first-numbering rows too');
assert.deepEqual(r3.prepare('SELECT scope FROM player_groups').all().map((r) => r.scope), ['gdp:EVENT-0002']);
await store.healGdpIds(d1(r3));
assert.deepEqual(snapshot(r3), expected, 'and is idempotent');

// ---- an id outside the map stays, as a game GDP
const u = oldDb();
u.prepare('INSERT INTO gdp_proposals (id, title, status, created_at, updated_at, created_by, updated_by) VALUES (?,?,?,?,?,?,?)').run('GDP-0017', 'unmapped', 'proposed', 1, 1, 'god:z', 'god:z');
u.exec(migration);
assert.deepEqual(u.prepare("SELECT id, kind, legacy_id FROM gdp_proposals WHERE title='unmapped'").get() && { ...u.prepare("SELECT id, kind, legacy_id FROM gdp_proposals WHERE title='unmapped'").get() }, { id: 'GDP-0017', kind: 'game', legacy_id: null });

// ---- Worker heal path == SQL path
const b = oldDb();
await store.ensureGdpTables(d1(b), []);
assert.deepEqual(snapshot(b), s1, 'healGdpIds ends with the same rows, events and comments as 024_pbac.sql');
await store.healGdpIds(d1(b));
assert.deepEqual(snapshot(b), s1, 'heal is idempotent');

// ---- fresh install: worker/schema.sql has the new shape and the migration is not needed
const fresh = new DatabaseSync(':memory:');
fresh.exec(readFileSync('worker/schema.sql', 'utf8'));
const cols = fresh.prepare("SELECT name FROM pragma_table_info('gdp_proposals')").all().map((r) => r.name);
for (const c of ['kind', 'legacy_id', 'type']) assert.ok(cols.includes(c), `schema.sql gdp_proposals.${c}`);
assert.equal(fresh.prepare('SELECT count(*) n FROM rbac_groups').get().n, 12);
console.log('ok pbac migration');
