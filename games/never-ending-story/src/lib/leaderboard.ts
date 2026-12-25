/**
 * Game-agnostic client for per-board Percentile + Top-100 leaderboards (/api/leaderboard/<challengeId>).
 * Any minigame can import these helpers: submit a finished board, read a board, and pick the percentile copy.
 * Every call resolves to null when the API is unreachable (offline, static preview, 401/5xx), so callers show a
 * local fallback instead of failing.
 */
import { apiCall, ensureToken } from './cloudSync';
import {
  formatPercentile, percentileCopyKind,
  type CopyKind, type EntryMeta, type PercentileCopy,
  percentileCopy,
} from './boardLeaderboard';

export { formatPercentile, percentileCopy, percentileCopyKind, type CopyKind, type PercentileCopy };

/** The challengeId that owns the leaderboard, e.g. "meawdoku:easy:1" or "meawdoku:challenge:easy-1". */
export type BoardRef = string;

export type BoardTopEntry = {
  rank: number;
  displayName: string;
  score: number;
  tieBreaker: number;
  meta: EntryMeta;
  isMe: boolean;
};

export type BoardMe = { score: number; rank: number; percentile: number; displayName: string; inTop: boolean };

export type BoardView = {
  ok: boolean;
  challengeId?: string;
  totalPlayers: number;
  bucketWidth?: number;
  top: BoardTopEntry[];
  me: BoardMe | null;
};

export type BoardSubmitResult = BoardView & {
  rank: number | null;
  percentile: number | null;
  isNewBest: boolean;
  prevBest: number | null;
  bestScore: number;
};

export type BoardSubmit = {
  score: number;
  /** Lower is better (e.g. time in ms). */
  tieBreaker?: number;
  /** Game-specific details shown in the list (e.g. Meawdoku stars, bestCombo, timeSec, mistakes, hints). */
  meta?: EntryMeta;
  /** false = percentile only, the Top-100 list is not written. Default true. */
  includeTop?: boolean;
};

const pathOf = (challengeId: BoardRef) => `leaderboard/${encodeURIComponent(challengeId)}`;

async function parse(res: Response | null): Promise<BoardView | null> {
  if (!res || !res.ok) return null;
  try {
    const data = (await res.json()) as BoardView;
    return data && data.ok !== false && Array.isArray(data.top) ? data : null;
  } catch { return null; }
}

/** Read a board. Sends the player token when there is one, so the reply includes `me`. */
export async function fetchBoardLeaderboard(board: BoardRef, opts: { limit?: number; includeTop?: boolean } = {}): Promise<BoardView | null> {
  const q = new URLSearchParams();
  if (opts.limit) q.set('limit', String(opts.limit));
  if (opts.includeTop === false) q.set('includeTop', '0');
  const qs = q.toString();
  return parse(await apiCall(pathOf(board) + (qs ? '?' + qs : ''), { method: 'GET' }));
}

/** Submit a finished board for the signed-in player. Null when offline or not signed in. */
export async function submitBoardScore(board: BoardRef, submit: BoardSubmit): Promise<BoardSubmitResult | null> {
  const token = await ensureToken().catch(() => null);
  if (!token) return null;
  const res = await apiCall(pathOf(board) + '/score', {
    method: 'POST',
    body: JSON.stringify({
      score: Math.max(0, Math.round(submit.score)),
      tieBreaker: Math.max(0, Math.round(submit.tieBreaker ?? 0)),
      meta: submit.meta ?? {},
      includeTop: submit.includeTop !== false,
    }),
  });
  return (await parse(res)) as BoardSubmitResult | null;
}

