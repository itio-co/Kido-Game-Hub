/** Session leaderboard: Top 10 of the sharer plus anyone who played via that share or its reshare chain. */
import { displayShareName } from './contract';

export type BoardRow = {
  rank: number;
  name: string;
  score: number;
  timeMs: number;
  me?: boolean;
};

export type ShareBoard = {
  code: string;
  root: string;
  total: number;
  rows: BoardRow[];
  me: BoardRow | null;
};

type Db = {
  prepare(q: string): {
    bind(...a: unknown[]): { all<T = Record<string, unknown>>(): Promise<{ results: T[] }>; first<T = Record<string, unknown>>(): Promise<T | null> };
  };
};

type Linked = { playerId: string; score: number; timeMs: number; nickname: string | null; hide: number | null };

function bestPerPlayer(rows: Linked[]): Linked[] {
  const best = new Map<string, Linked>();
  for (const r of rows) {
    const cur = best.get(r.playerId);
    if (!cur || r.score > cur.score || (r.score === cur.score && r.timeMs < cur.timeMs)) best.set(r.playerId, r);
  }
  return [...best.values()].sort((a, b) => b.score - a.score || a.timeMs - b.timeMs);
}

export async function shareBoard(db: Db, code: string, meId: string | null, memberNicknames?: Map<string, string>): Promise<ShareBoard | null> {
  const share = await db.prepare('SELECT code, root_share_code FROM shares WHERE code=?').bind(code).first<{ code: string; root_share_code: string }>();
  if (!share) return null;
  const root = share.root_share_code || share.code;

  const fromShares = await db.prepare(
    `SELECT r.playerId AS playerId, r.score AS score, r.timeMs AS timeMs, p.nickname AS nickname, p.share_hide_name AS hide
     FROM shares s
     JOIN runs r ON r.sessionId = s.session_id AND r.verified = 1
     LEFT JOIN players p ON p.playerId = r.playerId
     WHERE s.root_share_code = ?`,
  ).bind(root).all<Linked>();

  const fromFinishes = await db.prepare(
    `SELECT r.playerId AS playerId, r.score AS score, r.timeMs AS timeMs, p.nickname AS nickname, p.share_hide_name AS hide
     FROM share_conversions c
     JOIN shares s ON s.code = c.share_code
     JOIN runs r ON r.sessionId = c.session_id AND r.verified = 1
     LEFT JOIN players p ON p.playerId = r.playerId
     WHERE s.root_share_code = ? AND c.kind = 'finish'`,
  ).bind(root).all<Linked>();

  const combined = [...(fromShares.results ?? []), ...(fromFinishes.results ?? [])];
  const filtered = memberNicknames ? combined.filter((r) => memberNicknames.has(r.playerId)) : combined;
  const ranked = bestPerPlayer(filtered);
  const toRow = (r: Linked, rank: number, me: boolean): BoardRow => ({
    rank,
    name: memberNicknames ? (memberNicknames.get(r.playerId) || displayShareName(r.nickname, r.hide)) : displayShareName(r.nickname, r.hide),
    score: r.score,
    timeMs: r.timeMs,
    ...(me ? { me: true } : {}),
  });

  const all = ranked.map((r, i) => toRow(r, i + 1, !!meId && r.playerId === meId));
  const rows = all.slice(0, 10);
  const mine = meId ? all.find((r) => r.me) ?? null : null;
  const me = mine && mine.rank > 10 ? mine : null;
  return { code, root, total: all.length, rows, me };
}
