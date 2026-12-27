#!/usr/bin/env node
// Verify that a copied D1 database matches its source: schema objects, row counts, per-table content hash,
// sqlite_sequence, and foreign_key_check on the target. Read-only on both sides.
// Usage: node scripts/d1-move/verify.mjs --source local:<file>|d1:<uuid> --target local:<file>|d1:<uuid>
import {
  parseEndpoint, openEndpoint, readOnly, readSchema, userTables, tableColumns, tableDigest, readSequence, schemaKey,
} from './lib.mjs';
import { parseArgs } from './copy.mjs';

export async function verifyDatabase(sourceEp, targetEp, { log = console.log } = {}) {
  const src = readOnly(await openEndpoint(sourceEp, { readOnly: true }));
  const dst = readOnly(await openEndpoint(targetEp, { readOnly: true }));
  const problems = [];
  try {
    const [a, b] = [await readSchema(src), await readSchema(dst)];
    const ka = new Set(a.map(schemaKey));
    const kb = new Set(b.map(schemaKey));
    for (const k of ka) if (!kb.has(k)) problems.push('schema missing in target: ' + k.slice(0, 120));
    for (const k of kb) if (!ka.has(k)) problems.push('schema extra in target: ' + k.slice(0, 120));

    const tables = (await userTables(src)).filter((t) => a.some((o) => o.type === 'table' && o.name === t));
    const report = [];
    for (const t of tables) {
      const cols = await tableColumns(src, t);
      const da = await tableDigest(src, t, cols);
      let db2;
      try { db2 = await tableDigest(dst, t, cols); } catch (e) { problems.push('target table unreadable: ' + t); continue; }
      if (da.rows !== db2.rows) problems.push(`row count differs in ${t}: source ${da.rows}, target ${db2.rows}`);
      if (da.sha256 !== db2.sha256) problems.push('content hash differs in ' + t);
      report.push({ table: t, rows: da.rows, sha256: da.sha256.slice(0, 16), ok: da.rows === db2.rows && da.sha256 === db2.sha256 });
    }

    const [sa, sb] = [await readSequence(src), await readSequence(dst)];
    if (JSON.stringify(sa) !== JSON.stringify(sb)) problems.push('sqlite_sequence differs: source ' + JSON.stringify(sa) + ' target ' + JSON.stringify(sb));

    const fk = await dst.query('PRAGMA foreign_key_check');
    if (fk.length) problems.push('foreign_key_check on target found ' + fk.length + ' violations');

    for (const r of report) log(`${r.ok ? 'ok  ' : 'DIFF'} ${r.table} rows=${r.rows} sha256=${r.sha256}`);
    log(`schema objects: source ${a.length}, target ${b.length}; sqlite_sequence rows: ${sa.length}; foreign_key_check violations: ${fk.length}`);
    log(problems.length ? 'VERIFY FAILED\n- ' + problems.join('\n- ') : 'VERIFY OK');
    return { ok: problems.length === 0, problems, report };
  } finally {
    src.close();
    dst.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = parseArgs(process.argv.slice(2));
  verifyDatabase(parseEndpoint(args.source), parseEndpoint(args.target))
    .then((r) => { if (!r.ok) process.exit(1); })
    .catch((e) => { console.error('verify failed: ' + e.message); process.exit(1); });
}
