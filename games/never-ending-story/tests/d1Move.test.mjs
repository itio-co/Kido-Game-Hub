// D1 move copy/verify scripts (scripts/d1-move): full copy with bound parameters, large values, foreign keys,
// append-only triggers, sqlite_sequence, refusals (same db, non-empty target, production/dev target, source writes),
// and verify catches changed content.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { copyDatabase } from '../scripts/d1-move/copy.mjs';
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
  `);
  db.close();
}

const r = await copyDatabase(local('src.sqlite'), local('dst.sqlite'), { log: quiet });
assert.equal(r.tables, 2);
assert.equal(r.rows, 4);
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
  assert.equal(d.prepare("SELECT count(*) n FROM sqlite_master WHERE type='trigger'").get().n, 2);
  assert.throws(() => d.prepare('DELETE FROM child').run(), /append-only/, 'triggers active on target');
  d.close();
}

// Refusals
await assert.rejects(copyDatabase(local('src.sqlite'), local('dst.sqlite'), { log: quiet }), /not empty/);
await assert.rejects(copyDatabase(local('src.sqlite'), local('src.sqlite'), { log: quiet }), /same database/);
await assert.rejects(copyDatabase(local('src.sqlite'), parseEndpoint('d1:' + PROD_D1_ID), { log: quiet }), /production/);
await assert.rejects(copyDatabase(local('src.sqlite'), parseEndpoint('d1:' + DEV_D1_ID), { log: quiet }), /dev D1/);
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

fs.rmSync(dir, { recursive: true, force: true });
console.log('d1Move ok');
