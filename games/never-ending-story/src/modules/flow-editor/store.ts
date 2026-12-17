// flow-editor server state in D1 (story nes-case01-flow), per God (player id) and per file:
//   flow_editor_drafts  the unsaved draft text, so a God can continue on another device (owner decision 2026-12-17)
//   flow_editor_prs     the God's editor PR for that file (number, head repo + branch, last committed text)
// Tables come from worker/migrations/030_flow_editor.sql; they are also created lazily on first use (like the group tables),
// so a deploy before the SQL is applied is safe. Nothing here holds a GitHub token.
import type { GroupDb } from '../../lib/groupStore';

export const FLOW_EDITOR_TABLES_SQL = [
  'CREATE TABLE IF NOT EXISTS flow_editor_drafts (player_id TEXT NOT NULL, file TEXT NOT NULL, event_id TEXT, yaml TEXT NOT NULL, base TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (player_id, file))',
  'CREATE TABLE IF NOT EXISTS flow_editor_prs (player_id TEXT NOT NULL, file TEXT NOT NULL, login TEXT NOT NULL, number INTEGER NOT NULL, url TEXT NOT NULL, head_repo TEXT NOT NULL, branch TEXT NOT NULL, state TEXT NOT NULL, draft INTEGER NOT NULL, yaml TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (player_id, file))',
];

const ensured = new WeakSet<object>();
export async function ensureFlowEditorTables(db: GroupDb): Promise<void> {
  if (ensured.has(db as object)) return;
  for (const sql of FLOW_EDITOR_TABLES_SQL) await db.prepare(sql).run();
  ensured.add(db as object);
}

/** Where a draft started: main (prod), the God's PR branch, or an older draft. */
export type DraftBase = 'main' | 'pr' | 'draft';
export type Draft = { yaml: string; base: DraftBase; updatedAt: number };
export type PrRecord = { login: string; number: number; url: string; headRepo: string; branch: string; state: 'open' | 'closed' | 'merged'; draft: boolean; yaml: string; updatedAt: number };

export async function getDraft(db: GroupDb, playerId: string, file: string): Promise<Draft | null> {
  await ensureFlowEditorTables(db);
  const r = await db.prepare('SELECT yaml, base, updated_at FROM flow_editor_drafts WHERE player_id = ? AND file = ?').bind(playerId, file).first<{ yaml: string; base: string; updated_at: number }>();
  return r ? { yaml: r.yaml, base: (['main', 'pr', 'draft'].includes(r.base) ? r.base : 'main') as DraftBase, updatedAt: Number(r.updated_at) } : null;
}

export async function putDraft(db: GroupDb, playerId: string, file: string, eventId: string | null, yaml: string, base: DraftBase, nowMs: number = Date.now()): Promise<void> {
  await ensureFlowEditorTables(db);
  await db.prepare('INSERT INTO flow_editor_drafts (player_id, file, event_id, yaml, base, updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT (player_id, file) DO UPDATE SET event_id = excluded.event_id, yaml = excluded.yaml, base = excluded.base, updated_at = excluded.updated_at')
    .bind(playerId, file, eventId, yaml, base, nowMs).run();
}

export async function deleteDraft(db: GroupDb, playerId: string, file: string): Promise<void> {
  await ensureFlowEditorTables(db);
  await db.prepare('DELETE FROM flow_editor_drafts WHERE player_id = ? AND file = ?').bind(playerId, file).run();
}

export async function getPrRecord(db: GroupDb, playerId: string, file: string): Promise<PrRecord | null> {
  await ensureFlowEditorTables(db);
  const r = await db.prepare('SELECT login, number, url, head_repo, branch, state, draft, yaml, updated_at FROM flow_editor_prs WHERE player_id = ? AND file = ?').bind(playerId, file)
    .first<{ login: string; number: number; url: string; head_repo: string; branch: string; state: string; draft: number; yaml: string; updated_at: number }>();
  if (!r) return null;
  const state = r.state === 'closed' || r.state === 'merged' ? r.state : 'open';
  return { login: r.login, number: Number(r.number), url: r.url, headRepo: r.head_repo, branch: r.branch, state, draft: !!r.draft, yaml: r.yaml, updatedAt: Number(r.updated_at) };
}

export async function putPrRecord(db: GroupDb, playerId: string, file: string, rec: Omit<PrRecord, 'updatedAt'>, nowMs: number = Date.now()): Promise<void> {
  await ensureFlowEditorTables(db);
  await db.prepare('INSERT INTO flow_editor_prs (player_id, file, login, number, url, head_repo, branch, state, draft, yaml, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (player_id, file) DO UPDATE SET login = excluded.login, number = excluded.number, url = excluded.url, head_repo = excluded.head_repo, branch = excluded.branch, state = excluded.state, draft = excluded.draft, yaml = excluded.yaml, updated_at = excluded.updated_at')
    .bind(playerId, file, rec.login, rec.number, rec.url, rec.headRepo, rec.branch, rec.state, rec.draft ? 1 : 0, rec.yaml, nowMs).run();
}

export async function setPrState(db: GroupDb, playerId: string, file: string, state: PrRecord['state'], draft: boolean, nowMs: number = Date.now()): Promise<void> {
  await ensureFlowEditorTables(db);
  await db.prepare('UPDATE flow_editor_prs SET state = ?, draft = ?, updated_at = ? WHERE player_id = ? AND file = ?').bind(state, draft ? 1 : 0, nowMs, playerId, file).run();
}
