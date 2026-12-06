/**
 * God "merge players" (users:merge, super_god by default): duplicates by LINE identity, a read-only preview and the confirmed merge.
 * The engine is mergePlayers (lineLink.ts, kind 'admin'): same alias/tombstone mechanism as the LINE merge, but the God picks the primary.
 * LINE subjects are never returned whole (maskSubject). There is no one-click undo; player_merge_backups holds the pre-merge copy.
 */
import { bangkokDay, readRecord } from './streak';
import { highestRole, itemCount, mergeStateDoc, mergeStreak } from './lineMerge';
import { ensureLineTables, linkOfPlayer, maskSubject, mergePlayers, progressOf, snapshotPlayer, type LineEnv } from './lineLink';
import type { Actor } from '../modules/gamification/server';

const ID_RE = /^[A-Za-z0-9-]{8,64}$/;
/** A source seen this recently is probably playing right now: the preview warns. */
const ACTIVE_MS = 15 * 60 * 1000;

export type MergeError = { ok: false; error: string; status: number };
type Row = Record<string, unknown>;

/** Full id, or a unique prefix (the admin pages show 8-character ids). */
export async function resolvePlayerId(env: LineEnv, idOrPrefix: string): Promise<string | MergeError> {
  const id = String(idOrPrefix ?? '').trim();
  if (!ID_RE.test(id)) return { ok: false, error: 'bad-id', status: 400 };
  const rows = (await env.DB.prepare('SELECT playerId FROM players WHERE playerId=? OR playerId LIKE ? LIMIT 3').bind(id, `${id}%`).all<{ playerId: string }>()).results;
  const exact = rows.find((r) => r.playerId === id);
  if (exact) return exact.playerId;
  if (rows.length === 0) return { ok: false, error: 'player-not-found', status: 404 };
  if (rows.length > 1) return { ok: false, error: 'ambiguous-id', status: 409 };
  return rows[0].playerId;
}

async function side(env: LineEnv, pid: string, now: number) {
  const db = env.DB;
  const snap = await snapshotPlayer(db, pid);
  const pl = (snap.player ?? {}) as Row;
  const link = await linkOfPlayer(db, pid);
  const rec = readRecord(snap.streakRec);
  const n = async (sql: string) => Number((await db.prepare(sql).bind(pid).first<{ n: number }>().catch(() => null))?.n ?? 0);
  const best = await db.prepare('SELECT max(score) AS b FROM runs WHERE playerId=? AND verified=1').bind(pid).first<{ b: number | null }>().catch(() => null);
  const wallet: Record<string, number> = {};
  for (const w of (await db.prepare('SELECT currency, balance FROM player_wallet WHERE player_id=?').bind(pid).all<{ currency: string; balance: number }>().catch(() => ({ results: [] as { currency: string; balance: number }[] }))).results) wallet[w.currency] = Number(w.balance);
  return {
    playerId: pid,
    nickname: String(pl.nickname ?? ''),
    role: String(pl.role ?? 'player'),
    createdAt: Number(pl.created_at ?? 0),
    lastSeen: Number(pl.last_seen ?? 0),
    mergedInto: (pl.merged_into as string | null) ?? null,
    activeNow: Number(pl.last_seen ?? 0) > now - ACTIVE_MS,
    linked: !!link,
    hasProgress: progressOf(snap),
    runs: snap.runs.length,
    bestScore: Number(best?.b ?? 0),
    events: snap.eventRows.length,
    streak: rec.count, bestStreak: rec.best,
    items: itemCount(snap.stateDoc),
    wallet,
    achievements: await n('SELECT count(*) AS n FROM player_achievements WHERE player_id=?'),
    winReports: await n('SELECT count(*) AS n FROM win_reports WHERE playerId=?'),
    shares: await n('SELECT count(*) AS n FROM shares WHERE player_id=?'),
    devices: await n('SELECT count(*) AS n FROM player_tokens WHERE playerId=?'),
    tombstones: await n('SELECT count(*) AS n FROM players WHERE merged_into=?'),
    snap,
  };
}
type Side = Awaited<ReturnType<typeof side>>;
const pub = ({ snap: _snap, ...rest }: Side) => rest;

/** Read-only: both sides, what the merged player will have, blockers and warnings. Never writes. */
export async function previewMerge(env: LineEnv, primaryIn: string, sourceIn: string, now = Date.now()): Promise<{ ok: true; preview: Row } | MergeError> {
  await ensureLineTables(env.DB);
  const primaryId = await resolvePlayerId(env, primaryIn);
  if (typeof primaryId !== 'string') return primaryId;
  const sourceId = await resolvePlayerId(env, sourceIn);
  if (typeof sourceId !== 'string') return sourceId;
  const [p, s] = [await side(env, primaryId, now), await side(env, sourceId, now)];
  const blockers: string[] = [];
  if (primaryId === sourceId) blockers.push('same-player');
  if (p.mergedInto) blockers.push('primary-merged');
  if (s.mergedInto) blockers.push('source-merged');
  if (p.linked && s.linked) blockers.push('both-linked');
  const warnings: string[] = [];
  if (s.activeNow) warnings.push('source-active');
  if (p.activeNow) warnings.push('primary-active');
  if (p.hasProgress && s.hasProgress) warnings.push('both-progress');
  if (!p.hasProgress && !s.hasProgress) warnings.push('no-progress');
  const sourceBase = !p.hasProgress && s.hasProgress;
  const [b, o] = sourceBase ? [s, p] : [p, s];
  const rec = mergeStreak([{ rec: b.snap.streakRec, primary: true }, { rec: o.snap.streakRec, primary: false }], bangkokDay(now));
  const wallet: Record<string, number> = { ...p.wallet };
  for (const [c, v] of Object.entries(s.wallet)) wallet[c] = (wallet[c] ?? 0) + v;
  const result = {
    docBase: sourceBase ? 'source' : 'primary',
    runs: p.runs + s.runs,
    bestScore: Math.max(p.bestScore, s.bestScore),
    streak: rec.count, bestStreak: rec.best,
    items: itemCount(mergeStateDoc(b.snap.stateDoc, o.snap.stateDoc)),
    wallet,
    achievements: p.achievements + s.achievements,
    winReports: p.winReports + s.winReports,
    shares: p.shares + s.shares,
    role: highestRole([p.role, s.role]),
    createdAt: Math.min(p.createdAt || Infinity, s.createdAt || Infinity),
    nickname: p.nickname || s.nickname,
    lineLink: s.linked ? 'from-source' : p.linked ? 'keep-primary' : 'none',
    tombstonesRetargeted: s.tombstones,
  };
  return { ok: true, preview: { primary: pub(p), source: pub(s), result, blockers, warnings, canMerge: blockers.length === 0 } };
}

export type AdminMergeInput = { primary: string; source: string; confirm?: boolean; nickname?: string; reason?: string };

/** The confirmed merge. Re-reads and re-validates (same blockers as the preview) in the same request as the write. */
export async function adminMerge(env: LineEnv, actor: Actor, input: AdminMergeInput, now = Date.now()): Promise<{ ok: true; mergeId: string | null; noop: boolean; primaryId: string; sourceId: string } | MergeError> {
  if (input.confirm !== true) return { ok: false, error: 'confirm-required', status: 400 };
  const nickname = input.nickname === 'source' ? 'source' : 'primary';
  const reason = String(input.reason ?? '').trim().slice(0, 300);
  const pv = await previewMerge(env, input.primary, input.source, now);
  if (!pv.ok) return pv;
  const primaryId = String((pv.preview.primary as Row).playerId), sourceId = String((pv.preview.source as Row).playerId);
  const merged = (pv.preview.source as Row).mergedInto;
  if (merged === primaryId) return { ok: true, mergeId: null, noop: true, primaryId, sourceId }; // already done
  const blockers = pv.preview.blockers as string[];
  if (blockers.length) return { ok: false, error: blockers[0], status: 409 };
  const sLink = await linkOfPlayer(env.DB, sourceId), pLink = await linkOfPlayer(env.DB, primaryId);
  const subject = sLink?.line_subject ?? pLink?.line_subject ?? '';
  const r = await mergePlayers(env, subject, primaryId, sourceId, 'admin', now, { actor, reason, nickname });
  return { ok: true, mergeId: r.mergeId, noop: r.noop, primaryId, sourceId };
}

/**
 * Duplicate candidates by the same LINE identity, read-only:
 * - 'pending': a LINE sign-in ticket (even expired) from a player other than the one holding that LINE link;
 * - 'kido-sub': one kido account (kido_sub) linked to more than one live player;
 * - 'line-subject': a line_subject on more than one player (the primary key forbids it; listed in case that ever changes).
 * Suggested primary = the player holding the LINE link. Tombstones are skipped.
 */
export async function listDuplicates(env: LineEnv): Promise<{ groups: Row[] }> {
  await ensureLineTables(env.DB);
  const db = env.DB;
  const live = async (ids: string[]) => {
    const out: Row[] = [];
    for (const id of ids) {
      const r = await db.prepare(
        `SELECT p.playerId, p.nickname, p.role, p.created_at, p.last_seen,
           (SELECT count(*) FROM runs r WHERE r.playerId=p.playerId) AS runs,
           (SELECT count(*) FROM player_line_links l WHERE l.playerId=p.playerId) AS linked
         FROM players p WHERE p.playerId=? AND p.merged_into IS NULL`,
      ).bind(id).first<Row>();
      if (r) out.push({ playerId: r.playerId, nickname: r.nickname, role: r.role ?? 'player', createdAt: r.created_at, lastSeen: r.last_seen, runs: Number(r.runs), linked: Number(r.linked) > 0 });
    }
    return out;
  };
  const groups = new Map<string, Row>();
  const add = async (kind: string, subject: string, ids: string[], extra: Row = {}) => {
    const members = await live([...new Set(ids)]);
    if (members.length < 2) return;
    const key = members.map((m) => m.playerId).sort().join('|');
    if (groups.has(key)) return;
    const holder = members.find((m) => m.linked);
    groups.set(key, { kind, line: maskSubject(subject), candidates: members, suggestedPrimary: holder ? holder.playerId : null, ...extra });
  };
  const pend = (await db.prepare(
    `SELECT t.line_subject, t.playerId AS ticket_player, l.playerId AS link_player, max(t.created_at) AS at, max(t.expires_at) AS exp
     FROM player_line_pending t JOIN player_line_links l ON l.line_subject = t.line_subject
     WHERE t.playerId <> l.playerId GROUP BY t.line_subject, t.playerId, l.playerId ORDER BY at DESC LIMIT 200`,
  ).all<Row>()).results;
  for (const r of pend) await add('pending', String(r.line_subject), [String(r.link_player), String(r.ticket_player)], { lastAt: r.at });
  for (const r of (await db.prepare('SELECT kido_sub, group_concat(DISTINCT playerId) AS ids FROM player_line_links WHERE kido_sub IS NOT NULL GROUP BY kido_sub HAVING count(DISTINCT playerId) > 1 LIMIT 100').all<Row>()).results) {
    await add('kido-sub', String(r.kido_sub), String(r.ids).split(','));
  }
  for (const r of (await db.prepare('SELECT line_subject, group_concat(DISTINCT playerId) AS ids FROM player_line_links GROUP BY line_subject HAVING count(DISTINCT playerId) > 1 LIMIT 100').all<Row>()).results) {
    await add('line-subject', String(r.line_subject), String(r.ids).split(','));
  }
  return { groups: [...groups.values()] };
}
