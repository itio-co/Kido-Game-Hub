// D1 move copy/verify scripts (scripts/d1-move): full copy with bound parameters, large values, foreign keys,
// append-only triggers, sqlite_sequence, refusals (same db, non-empty target, production/dev target, source writes),
// INTEGER storage class kept in columns without INTEGER affinity and in sqlite_sequence,
// and verify catches changed content and storage-class differences.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { copyDatabase, parseArgs } from '../scripts/d1-move/copy.mjs';
import { verifyDatabase } from '../scripts/d1-move/verify.mjs';
import { parseEndpoint, openEndpoint, readOnly, PROD_D1_ID, DEV_D1_ID } from '../scripts/d1-move/lib.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'd1-move-'));
const quiet = () => {};
const local = (name) => parseEndpoint('local:' + path.join(dir, name));
const file = (name) => path.join(dir, name);

// Source shaped like production: FK parent/child with a cycle-ish self reference, append-only triggers,
// AUTOINCREMENT whose sequence is ahead of MAX(id), a >100 KB text value, NULLs, reals, unicode.
{
  const db = new DatabaseSync(file('src.sqlite'));
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE parent (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, score REAL, note TEXT);
    CREATE TABLE child (id INTEGER PRIMARY KEY AUTOINCREMENT, parent_id INTEGER NOT NULL REFERENCES parent(id), prev_id INTEGER REFERENCES child(id), big TEXT);
    CREATE INDEX child_parent ON child (parent_id);
    CREATE UNIQUE INDEX parent_name ON parent (name);
    CREATE TRIGGER child_no_delete BEFORE DELETE ON child BEGIN SELECT RAISE(ABORT, 'append-only'); END;
    CREATE TRIGGER child_frozen BEFORE UPDATE ON child BEGIN SELECT RAISE(ABORT, 'append-only'); END;
    INSERT INTO parent (name, score, note) VALUES ('ก', 1.5, NULL), ('b', 2, 'x'), ('c', NULL, '');
    DELETE FROM parent WHERE id = 3;
    INSERT INTO child (parent_id, prev_id, big) VALUES (1, NULL, '${'A'.repeat(195712)}'), (2, 1, 'small');
    UPDATE sqlite_sequence SET seq = 7 WHERE name = 'child';
    -- No declared type: no affinity, so a bound number would stay REAL unless cast.
    CREATE TABLE loose (k TEXT, v, w BLOB);
    INSERT INTO loose VALUES ('int', 5, 6), ('real', 2.5, 7.5), ('text', '5', NULL), ('null', NULL, 8);
  `);
  assert.deepEqual(db.prepare('SELECT DISTINCT typeof(seq) t FROM sqlite_sequence').all().map((x) => x.t), ['integer']);
  db.close();
}

const r = await copyDatabase(local('src.sqlite'), local('dst.sqlite'), { log: quiet });
assert.equal(r.tables, 3);
assert.equal(r.rows, 8);
assert.equal(r.indexes, 2);
assert.equal(r.triggers, 2);
let v = await verifyDatabase(local('src.sqlite'), local('dst.sqlite'), { log: quiet });
assert.equal(v.ok, true, v.problems.join('; '));

{
  const d = new DatabaseSync(file('dst.sqlite'));
  assert.equal(d.prepare('SELECT max(length(big)) m FROM child').get().m, 195712, 'large value copied intact');
  const seq = Object.fromEntries(d.prepare('SELECT name, seq FROM sqlite_sequence').all().map((x) => [x.name, x.seq]));
  assert.equal(seq.parent, 3, 'sqlite_sequence keeps source high-water mark');
  assert.equal(seq.child, 7, 'sequence ahead of MAX(id) is preserved');
  assert.deepEqual(d.prepare('SELECT name, typeof(seq) t FROM sqlite_sequence ORDER BY name').all().map((x) => x.name + ':' + x.t), ['child:integer', 'parent:integer'], 'sqlite_sequence.seq stored as INTEGER');
  assert.deepEqual(d.prepare('SELECT k, typeof(v) tv, typeof(w) tw FROM loose ORDER BY k').all().map((x) => [x.k, x.tv, x.tw].join(':')), ['int:integer:integer', 'null:null:integer', 'real:real:real', 'text:text:null'], 'storage classes kept in columns without INTEGER affinity');
  assert.equal(d.prepare("SELECT count(*) n FROM sqlite_master WHERE type='trigger'").get().n, 2);
  assert.throws(() => d.prepare('DELETE FROM child').run(), /append-only/, 'triggers active on target');
  d.close();
}

// Refusals
await assert.rejects(copyDatabase(local('src.sqlite'), local('dst.sqlite'), { log: quiet }), /not empty/);
await assert.rejects(copyDatabase(local('src.sqlite'), local('src.sqlite'), { log: quiet }), /same database/);
await assert.rejects(copyDatabase(local('src.sqlite'), parseEndpoint('d1:' + PROD_D1_ID), { log: quiet }), /production/);
await assert.rejects(copyDatabase(local('src.sqlite'), parseEndpoint('d1:' + DEV_D1_ID), { log: quiet }), /dev D1/);
// The removed --allow-prod-target flag is an unknown argument now; nothing unlocks production or dev as a target.
assert.throws(() => parseArgs(['--source', 'local:a', '--target', 'd1:' + DEV_D1_ID, '--allow-prod-target']), /unknown argument --allow-prod-target/);
await assert.rejects(copyDatabase(local('src.sqlite'), parseEndpoint('d1:' + DEV_D1_ID), { allowProdTarget: true, log: quiet }), /dev D1/);
await assert.rejects(copyDatabase(local('src.sqlite'), parseEndpoint('d1:' + PROD_D1_ID), { allowProdTarget: true, log: quiet }), /production/);
{
  const src = readOnly(await openEndpoint(local('src.sqlite'), { readOnly: true }));
  assert.throws(() => src.query("INSERT INTO parent (name) VALUES ('z')"), /read-only/);
  assert.throws(() => src.query('SELECT 1; DELETE FROM parent'), /read-only/);
  assert.throws(() => src.batch(), /read-only/);
  src.close();
}

// Verify detects a content change that keeps the same length (LENGTH sums would miss it).
{
  const d = new DatabaseSync(file('dst.sqlite'));
  d.exec("UPDATE parent SET note = 'y' WHERE id = 2");
  d.close();
  v = await verifyDatabase(local('src.sqlite'), local('dst.sqlite'), { log: quiet });
  assert.equal(v.ok, false);
  assert.ok(v.problems.some((p) => p.includes('content hash differs in parent')), v.problems.join('; '));
}
// Verify detects a missing trigger.
{
  const d = new DatabaseSync(file('dst.sqlite'));
  d.exec("UPDATE parent SET note = 'x' WHERE id = 2; DROP TRIGGER child_frozen");
  d.close();
  v = await verifyDatabase(local('src.sqlite'), local('dst.sqlite'), { log: quiet });
  assert.equal(v.ok, false);
  assert.ok(v.problems.some((p) => p.includes('schema missing in target')), v.problems.join('; '));
}

// Verify detects INTEGER vs REAL in sqlite_sequence, which the value comparison alone cannot see.
{
  const d = new DatabaseSync(file('dst.sqlite'));
  d.exec("UPDATE sqlite_sequence SET seq = CAST(seq AS REAL) WHERE name = 'child'");
  assert.equal(d.prepare("SELECT typeof(seq) t FROM sqlite_sequence WHERE name = 'child'").get().t, 'real');
  d.close();
  v = await verifyDatabase(local('src.sqlite'), local('dst.sqlite'), { log: quiet });
  assert.equal(v.ok, false);
  assert.ok(v.problems.some((p) => p.includes('sqlite_sequence differs')), v.problems.join('; '));
  const d2 = new DatabaseSync(file('dst.sqlite'));
  d2.exec("UPDATE sqlite_sequence SET seq = CAST(seq AS INTEGER) WHERE name = 'child'");
  d2.exec("CREATE TRIGGER child_frozen BEFORE UPDATE ON child BEGIN SELECT RAISE(ABORT, 'append-only'); END"); // dropped by the previous check
  d2.close();
  v = await verifyDatabase(local('src.sqlite'), local('dst.sqlite'), { log: quiet });
  assert.equal(v.ok, true, v.problems.join('; '));
}
// Verify detects INTEGER vs REAL in a column without INTEGER affinity; the JSON content hash stays equal.
{
  const d = new DatabaseSync(file('dst.sqlite'));
  d.exec("UPDATE loose SET v = CAST(v AS REAL) WHERE k = 'int'");
  d.close();
  v = await verifyDatabase(local('src.sqlite'), local('dst.sqlite'), { log: quiet });
  assert.equal(v.ok, false);
  assert.ok(v.problems.some((p) => p.includes('storage class differs in loose')), v.problems.join('; '));
  assert.ok(!v.problems.some((p) => p.includes('content hash differs in loose')), 'content hash alone hides the difference: ' + v.problems.join('; '));
}

fs.rmSync(dir, { recursive: true, force: true });
console.log('d1Move ok');
