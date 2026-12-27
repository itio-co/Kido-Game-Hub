#!/usr/bin/env node
// Copy a whole D1 database (schema + data) from a read-only source into an EMPTY target.
// Usage: node scripts/d1-move/copy.mjs --source local:<file>|d1:<uuid> --target local:<file>|d1:<uuid> [--allow-prod-target]
// Reads sqlite_master (no d1 export), creates tables, inserts rows with bound parameters (large wish images work),
// then creates indexes and triggers, then reconciles sqlite_sequence. Never writes to the source.
import {
  PROD_D1_ID, DEV_D1_ID, parseEndpoint, sameEndpoint, openEndpoint, readOnly, readSchema,
  assertTargetEmpty, tableColumns, readSequence, q,
} from './lib.mjs';

export function parseArgs(argv) {
  const out = { allowProdTarget: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--source') out.source = argv[++i];
    else if (argv[i] === '--target') out.target = argv[++i];
    else if (argv[i] === '--allow-prod-target') out.allowProdTarget = true;
    else throw new Error('unknown argument ' + argv[i]);
  }
  if (!out.source || !out.target) throw new Error('usage: --source <endpoint> --target <endpoint>');
  return out;
}

const MAX_BATCH_BYTES = 4_000_000;
const MAX_BATCH_STMTS = 200;

function rowBytes(values) {
  let n = 0;
  for (const v of values) n += v == null ? 1 : typeof v === 'string' ? Buffer.byteLength(v) : 8;
  return n;
}

async function readAllRows(src, table, cols) {
  // Page by rowid so a table with large values stays under the D1 response limits.
  const out = [];
  const page = 50;
  for (let offset = 0; ; offset += page) {
    const rows = await src.query(`SELECT * FROM ${q(table)} ORDER BY rowid LIMIT ${page} OFFSET ${offset}`);
    out.push(...rows);
    if (rows.length < page) break;
  }
  return out.map((r) => cols.map((c) => (r[c] === undefined ? null : r[c])));
}


/** Strongly connected components (Tarjan), parents first. */
export function fkGroups(names, edges) {
  let index = 0;
  const idx = {}, low = {}, onStack = {}, stack = [], sccs = [];
  const visit = (v) => {
    idx[v] = low[v] = index++;
    stack.push(v); onStack[v] = true;
    for (const w of edges[v] ?? []) {
      if (idx[w] === undefined) { visit(w); low[v] = Math.min(low[v], low[w]); }
      else if (onStack[w]) low[v] = Math.min(low[v], idx[w]);
    }
    if (low[v] === idx[v]) {
      const comp = [];
      let w;
      do { w = stack.pop(); onStack[w] = false; comp.push(w); } while (w !== v);
      sccs.push(comp);
    }
  };
  for (const n of names) if (idx[n] === undefined) visit(n);
  return sccs;
}

export async function copyDatabase(sourceEp, targetEp, { allowProdTarget = false, log = console.log } = {}) {
  if (sameEndpoint(sourceEp, targetEp)) throw new Error('source and target are the same database');
  if (targetEp.kind === 'd1' && targetEp.id === PROD_D1_ID) throw new Error('refusing to write to production D1 nes-game');
  if (targetEp.kind === 'd1' && targetEp.id === DEV_D1_ID && !allowProdTarget) throw new Error('refusing to write to dev D1 nes-game-dev');

  const src = readOnly(await openEndpoint(sourceEp, { readOnly: true }));
  const dst = await openEndpoint(targetEp, { create: true });
  try {
    await assertTargetEmpty(dst);

    const schema = await readSchema(src);
    const tables = schema.filter((o) => o.type === 'table');
    const views = schema.filter((o) => o.type === 'view');
    const indexes = schema.filter((o) => o.type === 'index' && o.sql);
    const triggers = schema.filter((o) => o.type === 'trigger');
    const other = schema.filter((o) => !['table', 'view', 'index', 'trigger'].includes(o.type));
    if (other.length) throw new Error('unsupported schema objects: ' + other.map((o) => o.type + ' ' + o.name).join(', '));
    if (views.length) log('note: ' + views.length + ' views');

    // 1. Tables (and views), in sqlite_master order. Foreign keys are checked at commit / by foreign_key_check later.
    await dst.batch([...tables, ...views].map((o) => ({ sql: o.sql })));

    // 2. Data with bound parameters.
    // D1 checks foreign keys, and each REST batch is its own transaction. Rows are therefore ordered parent
    // tables first (strongly connected groups together), and a group with a cycle or self-reference is never
    // split across batches; each D1 batch starts with PRAGMA defer_foreign_keys = ON.
    const copied = {};
    const data = {};
    for (const t of tables) {
      const cols = await tableColumns(src, t.name);
      data[t.name] = { cols, rows: await readAllRows(src, t.name, cols) };
      copied[t.name] = data[t.name].rows.length;
    }
    const names = tables.map((t) => t.name);
    const edges = {};
    for (const n of names) {
      const fks = await src.query('PRAGMA foreign_key_list(' + q(n) + ')');
      edges[n] = [...new Set(fks.map((f) => f.table).filter((p) => names.includes(p)))];
    }
    const groups = fkGroups(names, edges);
    const inserts = [];
    for (const group of groups) {
      const cyclic = group.length > 1 || (edges[group[0]] ?? []).includes(group[0]);
      const stmts = [];
      for (const name of group) {
        const { cols, rows } = data[name];
        const sql = 'INSERT INTO ' + q(name) + ' (' + cols.map(q).join(', ') + ') VALUES (' + cols.map(() => '?').join(', ') + ')';
        for (const values of rows) stmts.push({ sql, params: values, bytes: rowBytes(values) });
      }
      inserts.push({ group, cyclic, stmts });
    }
    {
      let batch = [];
      let bytes = 0;
      const flush = async () => {
        if (!batch.length) return;
        await dst.batch([{ sql: 'PRAGMA defer_foreign_keys = ON' }, ...batch]);
        batch = [];
        bytes = 0;
      };
      for (const { group, cyclic, stmts } of inserts) {
        const size = stmts.reduce((acc, st) => acc + st.bytes, 0);
        if (cyclic) {
          if (size > MAX_BATCH_BYTES) throw new Error('FK-cycle group too large for one D1 batch: ' + group.join(','));
          if (batch.length && bytes + size > MAX_BATCH_BYTES) await flush();
          for (const st of stmts) { batch.push({ sql: st.sql, params: st.params }); bytes += st.bytes; }
          continue;
        }
        for (const st of stmts) {
          if (batch.length && (bytes + st.bytes > MAX_BATCH_BYTES || batch.length >= MAX_BATCH_STMTS)) await flush();
          batch.push({ sql: st.sql, params: st.params });
          bytes += st.bytes;
        }
      }
      await flush();
    }

    // 3. sqlite_sequence: keep the source high-water marks (may exceed MAX(rowid) after deletes).
    const seq = await readSequence(src);
    if (seq.length) {
      const stmts = [{ sql: 'DELETE FROM sqlite_sequence' }, ...seq.map((s) => ({ sql: 'INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)', params: [s.name, s.seq] }))];
      try {
        await dst.batch(stmts);
      } catch (e) {
        // If DELETE on sqlite_sequence is refused, set each row: update it, or insert it when missing.
        for (const s of seq) {
          const have = await dst.query('SELECT name FROM sqlite_sequence WHERE name = ?', [s.name]);
          if (have.length) await dst.batch([{ sql: 'UPDATE sqlite_sequence SET seq = ? WHERE name = ?', params: [s.seq, s.name] }]);
          else await dst.batch([{ sql: 'INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)', params: [s.name, s.seq] }]);
        }
        log('sqlite_sequence reconciled row by row (' + String(e.message).slice(0, 80) + ')');
      }
    }

    // 4. Indexes, then triggers (after data, so append-only triggers cannot interfere with the load).
    if (indexes.length) await dst.batch(indexes.map((o) => ({ sql: o.sql })));
    if (triggers.length) await dst.batch(triggers.map((o) => ({ sql: o.sql })));

    const total = Object.values(copied).reduce((a, b) => a + b, 0);
    log(`copied ${tables.length} tables, ${total} rows, ${indexes.length} indexes, ${triggers.length} triggers, ${seq.length} sqlite_sequence rows`);
    return { tables: tables.length, rows: total, indexes: indexes.length, triggers: triggers.length, sequence: seq.length, copied };
  } finally {
    src.close();
    dst.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = parseArgs(process.argv.slice(2));
  copyDatabase(parseEndpoint(args.source), parseEndpoint(args.target), { allowProdTarget: args.allowProdTarget })
    .catch((e) => { console.error('copy failed: ' + e.message); process.exit(1); });
}
