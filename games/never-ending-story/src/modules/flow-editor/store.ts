// flow-editor server state in D1 (story nes-case01-flow), per God (player id) and per file:
//   flow_editor_drafts  the unsaved draft text, so a God can continue on another device (owner decision 2026-12-17)
//   flow_editor_prs     the God's ONE editor PR (number, head repo + branch, state), for every file that God edits (round 4)
//   flow_editor_pr_files the text of the last editor commit to each file of that PR
// Tables come from worker/migrations/030_flow_editor.sql; they are also created lazily on first use (like the group tables),
// so a deploy before the SQL is applied is safe. Nothing here holds a GitHub token.
import type { GroupDb } from '../../lib/groupStore';

export const FLOW_EDITOR_TABLES_SQL = [
  'CREATE TABLE IF NOT EXISTS flow_editor_drafts (player_id TEXT NOT NULL, file TEXT NOT NULL, event_id TEXT, yaml TEXT NOT NULL, base TEXT NOT NULL, base_sha TEXT, updated_at INTEGER NOT NULL, PRIMARY KEY (player_id, file))',
  'CREATE TABLE IF NOT EXISTS flow_editor_prs (player_id TEXT NOT NULL PRIMARY KEY, login TEXT NOT NULL, number INTEGER NOT NULL, url TEXT NOT NULL, head_repo TEXT NOT NULL, branch TEXT NOT NULL, state TEXT NOT NULL, draft INTEGER NOT NULL, updated_at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS flow_editor_pr_files (player_id TEXT NOT NULL, file TEXT NOT NULL, yaml TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (player_id, file))',
  'CREATE TABLE IF NOT EXISTS flow_editor_locks (player_id TEXT NOT NULL PRIMARY KEY, token TEXT NOT NULL, until INTEGER NOT NULL)',
];

const ensured = new WeakSet<object>();
export async function ensureFlowEditorTables(db: GroupDb): Promise<void> {
  if (ensured.has(db as object)) return;
  for (const sql of FLOW_EDITOR_TABLES_SQL) await db.prepare(sql).run();
  ensured.add(db as object);
}

/** Where a draft started: main (prod), the God's PR branch, or an older draft. */
export type DraftBase = 'main' | 'pr' | 'draft';
/** baseSha: the head commit of the God's PR when a draft started from that PR (round 5: tells a stale draft). */
export type Draft = { yaml: string; base: DraftBase; baseSha: string | null; updatedAt: number };

export async function getDraft(db: GroupDb, playerId: string, file: string): Promise<Draft | null> {
  await ensureFlowEditorTables(db);
  const r = await db.prepare('SELECT yaml, base, base_sha, updated_at FROM flow_editor_drafts WHERE player_id = ? AND file = ?').bind(playerId, file).first<{ yaml: string; base: string; base_sha: string | null; updated_at: number }>();
  return r ? { yaml: r.yaml, base: (['main', 'pr', 'draft'].includes(r.base) ? r.base : 'main') as DraftBase, baseSha: r.base_sha ?? null, updatedAt: Number(r.updated_at) } : null;
}

export async function putDraft(db: GroupDb, playerId: string, file: string, eventId: string | null, yaml: string, base: DraftBase, nowMs: number = Date.now(), baseSha: string | null = null): Promise<void> {
  await ensureFlowEditorTables(db);
  await db.prepare('INSERT INTO flow_editor_drafts (player_id, file, event_id, yaml, base, base_sha, updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT (player_id, file) DO UPDATE SET event_id = excluded.event_id, yaml = excluded.yaml, base = excluded.base, base_sha = excluded.base_sha, updated_at = excluded.updated_at')
    .bind(playerId, file, eventId, yaml, base, baseSha, nowMs).run();
}

export async function deleteDraft(db: GroupDb, playerId: string, file: string): Promise<void> {
  await ensureFlowEditorTables(db);
  await db.prepare('DELETE FROM flow_editor_drafts WHERE player_id = ? AND file = ?').bind(playerId, file).run();
}

export type PrRecord = { login: string; number: number; url: string; headRepo: string; branch: string; state: 'open' | 'closed' | 'merged'; draft: boolean; updatedAt: number };

/** The God's one editor PR (all files). */
export async function getPrRecord(db: GroupDb, playerId: string): Promise<PrRecord | null> {
  await ensureFlowEditorTables(db);
  const r = await db.prepare('SELECT login, number, url, head_repo, branch, state, draft, updated_at FROM flow_editor_prs WHERE player_id = ?').bind(playerId)
    .first<{ login: string; number: number; url: string; head_repo: string; branch: string; state: string; draft: number; updated_at: number }>();
  if (!r) return null;
  const state = r.state === 'closed' || r.state === 'merged' ? r.state : 'open';
  return { login: r.login, number: Number(r.number), url: r.url, headRepo: r.head_repo, branch: r.branch, state, draft: !!r.draft, updatedAt: Number(r.updated_at) };
}

export async function putPrRecord(db: GroupDb, playerId: string, rec: Omit<PrRecord, 'updatedAt'>, nowMs: number = Date.now()): Promise<void> {
  await ensureFlowEditorTables(db);
  await db.prepare('INSERT INTO flow_editor_prs (player_id, login, number, url, head_repo, branch, state, draft, updated_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT (player_id) DO UPDATE SET login = excluded.login, number = excluded.number, url = excluded.url, head_repo = excluded.head_repo, branch = excluded.branch, state = excluded.state, draft = excluded.draft, updated_at = excluded.updated_at')
    .bind(playerId, rec.login, rec.number, rec.url, rec.headRepo, rec.branch, rec.state, rec.draft ? 1 : 0, nowMs).run();
}

export async function setPrState(db: GroupDb, playerId: string, state: PrRecord['state'], draft: boolean, nowMs: number = Date.now()): Promise<void> {
  await ensureFlowEditorTables(db);
  await db.prepare('UPDATE flow_editor_prs SET state = ?, draft = ?, updated_at = ? WHERE player_id = ?').bind(state, draft ? 1 : 0, nowMs, playerId).run();
}

/** Last editor commit of one file in the God's PR (fallback when the branch text cannot be read). */
export async function getPrFile(db: GroupDb, playerId: string, file: string): Promise<string | null> {
  await ensureFlowEditorTables(db);
  const r = await db.prepare('SELECT yaml FROM flow_editor_pr_files WHERE player_id = ? AND file = ?').bind(playerId, file).first<{ yaml: string }>();
  return r ? r.yaml : null;
}

/** A new PR starts with no files; a save then records the file it committed. */
export async function clearPrFiles(db: GroupDb, playerId: string): Promise<void> {
  await ensureFlowEditorTables(db);
  await db.prepare('DELETE FROM flow_editor_pr_files WHERE player_id = ?').bind(playerId).run();
}

export async function putPrFile(db: GroupDb, playerId: string, file: string, yaml: string, nowMs: number = Date.now()): Promise<void> {
  await ensureFlowEditorTables(db);
  await db.prepare('INSERT INTO flow_editor_pr_files (player_id, file, yaml, updated_at) VALUES (?,?,?,?) ON CONFLICT (player_id, file) DO UPDATE SET yaml = excluded.yaml, updated_at = excluded.updated_at')
    .bind(playerId, file, yaml, nowMs).run();
}

// ---- one save at a time per God (round 5): a lease row in D1, so two tabs / devices saving together never race
const LOCK_MS = 90_000;
export async function acquireSaveLock(db: GroupDb, playerId: string, waitMs = 45_000, sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<string | null> {
  await ensureFlowEditorTables(db);
  const token = crypto.randomUUID();
  const end = Date.now() + waitMs;
  for (;;) {
    const nowMs = Date.now();
    const r = await db.prepare('INSERT INTO flow_editor_locks (player_id, token, until) VALUES (?,?,?) ON CONFLICT (player_id) DO UPDATE SET token = excluded.token, until = excluded.until WHERE flow_editor_locks.until < ?')
      .bind(playerId, token, nowMs + LOCK_MS, nowMs).run();
    if (Number(r.meta?.changes ?? 0) > 0) return token;
    if (Date.now() >= end) return null;
    await sleep(250);
  }
}
export async function releaseSaveLock(db: GroupDb, playerId: string, token: string): Promise<void> {
  await db.prepare('DELETE FROM flow_editor_locks WHERE player_id = ? AND token = ?').bind(playerId, token).run();
}
