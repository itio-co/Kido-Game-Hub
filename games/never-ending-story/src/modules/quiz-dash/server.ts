/**
 * Quiz Dash deck storage & API (GAME-0012 §7.2).
 * Backed by D1 tables `quiz_dash_decks` and `quiz_dash_deck_audit` (migration 031_quiz_dash_decks.sql).
 * Gracefully falls back to code `STARTER_DECKS` if the D1 migration has not been applied yet.
 *
 * Public:
 *   GET    /api/quiz-dash/decks                  -> merged non-hidden decks (code starters + D1 overrides/custom), cached 30 s
 * God (requires `minigame:configure`):
 *   GET    /api/god/quiz-decks                   -> all decks (including hidden) + audit log
 *   PUT    /api/god/quiz-decks/:id               -> create or update deck (validated)
 *   POST   /api/god/quiz-decks/:id/duplicate     -> duplicate deck to new id
 *   PATCH  /api/god/quiz-decks/:id/hidden        -> { hidden: boolean }
 *   DELETE /api/god/quiz-decks/:id               -> delete custom deck or reset starter deck back to code default
 */
import type { Principal } from '../../lib/roles';
import { actorLabel, type RulesDb } from '../rules/server.ts';
import { DECK_ID_RE, STARTER_DECKS, starterDeckById, validateDeck, type QuizDeck } from './decks.ts';

export const QUIZ_DECK_ACTION = 'minigame:configure';
export const QUIZ_DECK_AUDIT_MAX = 50;

export interface QuizDeckAuditEntry {
  id: string;
  at: number;
  actor: string;
  deckId: string;
  action: 'save' | 'duplicate' | 'hide' | 'show' | 'delete' | 'reset';
  before: QuizDeck | null;
  after: QuizDeck | null;
}

const json = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, nofollow',
      ...extra,
    },
  });

const fail = (status: number, error: string, extra: Record<string, unknown> = {}) =>
  json({ ok: false, error, ...extra }, status);

const parse = <T>(raw: unknown): T | null => {
  try {
    return JSON.parse(String(raw)) as T;
  } catch {
    return null;
  }
};

type DeckRow = { id: string; deck_json: string; hidden: number; updated_at: number; updated_by: string };
type AuditRow = { id: string; at: number; actor: string; deck_id: string; action: string; prev_json: string | null; next_json: string | null };

async function readDbDecks(db: RulesDb): Promise<Map<string, { deck: QuizDeck; hidden: boolean; updatedAt: number; updatedBy: string }>> {
  const out = new Map<string, { deck: QuizDeck; hidden: boolean; updatedAt: number; updatedBy: string }>();
  try {
    const res = await db.prepare('SELECT id, deck_json, hidden, updated_at, updated_by FROM quiz_dash_decks').all<DeckRow>();
    for (const row of res.results ?? []) {
      const parsed = parse<QuizDeck>(row.deck_json);
      if (parsed && validateDeck(parsed).length === 0) {
        out.set(row.id, {
          deck: { ...parsed, hidden: row.hidden === 1 },
          hidden: row.hidden === 1,
          updatedAt: Number(row.updated_at) || 0,
          updatedBy: String(row.updated_by || ''),
        });
      }
    }
  } catch {
    /* table may not exist before migration 031 is applied — fall back to starter decks */
  }
  return out;
}

async function mergedDecks(db: RulesDb, includeHidden: boolean): Promise<QuizDeck[]> {
  const dbMap = await readDbDecks(db);
  const result: QuizDeck[] = [];
  const seen = new Set<string>();

  for (const starter of STARTER_DECKS) {
    seen.add(starter.id);
    const ov = dbMap.get(starter.id);
    const deck: QuizDeck = ov
      ? { ...ov.deck, hidden: ov.hidden, isStarter: true }
      : { ...starter, hidden: false, isStarter: true };
    if (includeHidden || !deck.hidden) result.push(deck);
  }

  for (const [id, entry] of dbMap.entries()) {
    if (seen.has(id)) continue;
    const deck: QuizDeck = { ...entry.deck, hidden: entry.hidden, isStarter: false };
    if (includeHidden || !deck.hidden) result.push(deck);
  }
  return result;
}

async function readAudit(db: RulesDb): Promise<QuizDeckAuditEntry[]> {
  try {
    const res = await db
      .prepare('SELECT id, at, actor, deck_id, action, prev_json, next_json FROM quiz_dash_deck_audit ORDER BY at DESC LIMIT ?')
      .bind(QUIZ_DECK_AUDIT_MAX)
      .all<AuditRow>();
    return (res.results ?? []).map((r) => ({
      id: r.id,
      at: Number(r.at) || 0,
      actor: r.actor,
      deckId: r.deck_id,
      action: r.action as QuizDeckAuditEntry['action'],
      before: r.prev_json ? parse<QuizDeck>(r.prev_json) : null,
      after: r.next_json ? parse<QuizDeck>(r.next_json) : null,
    }));
  } catch {
    return [];
  }
}

async function logAudit(
  db: RulesDb,
  entry: Omit<QuizDeckAuditEntry, 'id' | 'at'>,
): Promise<void> {
  const id = `qda_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const at = Date.now();
  try {
    await db
      .prepare('INSERT INTO quiz_dash_deck_audit (id, at, actor, deck_id, action, prev_json, next_json) VALUES (?,?,?,?,?,?,?)')
      .bind(
        id,
        at,
        entry.actor,
        entry.deckId,
        entry.action,
        entry.before ? JSON.stringify(entry.before) : null,
        entry.after ? JSON.stringify(entry.after) : null,
      )
      .run();
    await db
      .prepare('DELETE FROM quiz_dash_deck_audit WHERE id NOT IN (SELECT id FROM quiz_dash_deck_audit ORDER BY at DESC LIMIT ?)')
      .bind(QUIZ_DECK_AUDIT_MAX)
      .run();
  } catch {
    /* ignore if audit table not applied yet */
  }
}

export async function publicQuizDecks(db: RulesDb): Promise<Response> {
  const decks = await mergedDecks(db, false);
  return json({ ok: true, decks }, 200, { 'cache-control': 'public, max-age=30' });
}

export async function quizDecksGodApi(
  req: Request,
  db: RulesDb,
  path: string,
  who: Principal,
  can: (action: string) => Promise<boolean>,
): Promise<Response | null> {
  if (path !== '/quiz-decks' && !path.startsWith('/quiz-decks/')) return null;

  if (!(await can(QUIZ_DECK_ACTION))) return fail(403, 'forbidden');

  if (path === '/quiz-decks' && req.method === 'GET') {
    const [decks, audit] = await Promise.all([mergedDecks(db, true), readAudit(db)]);
    return json({ ok: true, decks, audit });
  }

  const m = /^\/quiz-decks\/([^/]+)(?:\/(duplicate|hidden))?$/.exec(path);
  if (!m) return fail(404, 'not_found');
  const deckId = decodeURIComponent(m[1]);
  const sub = m[2] ?? '';

  if (!DECK_ID_RE.test(deckId)) return fail(400, 'invalid_deck_id');

  const actor = actorLabel(who);
  const existingMap = await readDbDecks(db);
  const existing = existingMap.get(deckId)?.deck ?? starterDeckById(deckId) ?? null;

  if (sub === '' && req.method === 'PUT') {
    let body: { deck?: unknown; hidden?: unknown };
    try {
      body = (await req.json()) as typeof body;
    } catch {
      return fail(400, 'bad_json');
    }
    const candidate = (body.deck ?? body) as Record<string, unknown>;
    const normalized: QuizDeck = {
      id: deckId,
      title: (candidate.title as QuizDeck['title']) ?? {},
      theme: String(candidate.theme || 'lab'),
      tags: Array.isArray(candidate.tags) ? candidate.tags.map(String) : [],
      questions: Array.isArray(candidate.questions) ? (candidate.questions as QuizDeck['questions']) : [],
    };
    const errors = validateDeck(normalized);
    if (errors.length) return fail(400, 'validation_failed', { errors });

    const hidden = typeof body.hidden === 'boolean' ? (body.hidden ? 1 : 0) : existingMap.get(deckId)?.hidden ? 1 : 0;
    const now = Date.now();
    try {
      await db
        .prepare(
          'INSERT INTO quiz_dash_decks (id, deck_json, hidden, updated_at, updated_by) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET deck_json=excluded.deck_json, hidden=excluded.hidden, updated_at=excluded.updated_at, updated_by=excluded.updated_by',
        )
        .bind(deckId, JSON.stringify(normalized), hidden, now, actor)
        .run();
    } catch {
      return fail(503, 'migration_required');
    }
    await logAudit(db, { actor, deckId, action: 'save', before: existing, after: normalized });
    return json({ ok: true, deck: { ...normalized, hidden: hidden === 1, isStarter: !!starterDeckById(deckId) } });
  }

  if (sub === 'duplicate' && req.method === 'POST') {
    if (!existing) return fail(404, 'deck_not_found');
    let body: { newId?: string } = {};
    try { body = (await req.json()) as typeof body; } catch { /* optional */ }
    const newId =
      body.newId && DECK_ID_RE.test(body.newId)
        ? body.newId
        : `${deckId.slice(0, 48)}-copy-${Date.now().toString(36).slice(-4)}`;
    const copy: QuizDeck = {
      ...existing,
      id: newId,
      title: {
        th: existing.title.th ? `${existing.title.th} (Copy)` : undefined,
        en: existing.title.en ? `${existing.title.en} (Copy)` : undefined,
      },
      isStarter: false,
      hidden: false,
    };
    const now = Date.now();
    try {
      await db
        .prepare(
          'INSERT INTO quiz_dash_decks (id, deck_json, hidden, updated_at, updated_by) VALUES (?,?,?,?,?)',
        )
        .bind(newId, JSON.stringify(copy), 0, now, actor)
        .run();
    } catch {
      return fail(503, 'migration_required');
    }
    await logAudit(db, { actor, deckId: newId, action: 'duplicate', before: null, after: copy });
    return json({ ok: true, deck: copy }, 201);
  }

  if (sub === 'hidden' && req.method === 'PATCH') {
    if (!existing) return fail(404, 'deck_not_found');
    let body: { hidden?: boolean };
    try {
      body = (await req.json()) as typeof body;
    } catch {
      return fail(400, 'bad_json');
    }
    const hidden = body.hidden === true ? 1 : 0;
    const now = Date.now();
    try {
      await db
        .prepare(
          'INSERT INTO quiz_dash_decks (id, deck_json, hidden, updated_at, updated_by) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET hidden=excluded.hidden, updated_at=excluded.updated_at, updated_by=excluded.updated_by',
        )
        .bind(deckId, JSON.stringify(existing), hidden, now, actor)
        .run();
    } catch {
      return fail(503, 'migration_required');
    }
    await logAudit(db, {
      actor,
      deckId,
      action: hidden ? 'hide' : 'show',
      before: existing,
      after: { ...existing, hidden: hidden === 1 },
    });
    return json({ ok: true, id: deckId, hidden: hidden === 1 });
  }

  if (sub === '' && req.method === 'DELETE') {
    const isStarter = !!starterDeckById(deckId);
    try {
      await db.prepare('DELETE FROM quiz_dash_decks WHERE id=?').bind(deckId).run();
    } catch {
      return fail(503, 'migration_required');
    }
    await logAudit(db, {
      actor,
      deckId,
      action: isStarter ? 'reset' : 'delete',
      before: existing,
      after: isStarter ? starterDeckById(deckId) ?? null : null,
    });
    return json({ ok: true, id: deckId, resetToStarter: isStarter });
  }

  return fail(405, 'method_not_allowed');
}
