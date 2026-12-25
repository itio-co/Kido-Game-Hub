/**
 * Board leaderboard math, game-agnostic. Shared by the Worker, BoardLeaderboardDO, the client helper
 * (src/lib/leaderboard.ts) and unit tests.
 *
 * One Durable Object per challengeId (e.g. "meawdoku:easy:1" for a level,
 * "meawdoku:challenge:<id>" for a challenge, "quiz-dash:deck:<id>" for another game) keeps:
 *   - a score histogram packed into ONE SQLite row (MAX_BUCKETS = 50 counts; width starts at 50 and doubles
 *     when scores outgrow it), which powers Percentile and approximate rank;
 *   - an optional Top-100 list (top_scores) with generic columns only.
 * Storage and reads stay O(1) whether 100 or 10,000,000 players clear the board. One player = one voice (best score).
 */

export const MAX_BUCKETS = 50;
export const DEFAULT_BUCKET_WIDTH = 50;
export const TOP_LIMIT = 100;
export const DEFAULT_TOP_LIMIT = 100;
/** Hard cap on a submitted score (keeps bucket widths sane). */
export const MAX_SCORE = 10_000_000;
/** Max serialized size of a game's meta object. */
export const MAX_META_BYTES = 512;

export type Bucket = { bucket: number; count: number };

/** Game-specific details stored as JSON in top_scores.meta_json (e.g. Meawdoku: stars, bestCombo, timeSec, mistakes, hints). */
export type EntryMeta = Record<string, string | number | boolean | null>;

export type TopEntry = {
  playerId: string;
  displayName: string;
  score: number;
  /** Lower is better (e.g. time in ms). 0 when the game has no tie-breaker. */
  tieBreaker: number;
  meta: EntryMeta;
  updatedAt: number;
};

export type ScoreSubmission = {
  playerId: string;
  displayName: string;
  score: number;
  /** Previous best of this player on this challenge, or null on the first clear. */
  prevBest: number | null;
  tieBreaker: number;
  meta: EntryMeta;
  /** false = percentile only: do not write top_scores. */
  includeTop: boolean;
};

/**
 * Leaderboard (DO) binds 1:1 to a Challenge; a Challenge targets a board/stage, a game, or an event.
 * The DO is named by the challengeId only:
 *   - built-in board challenge:  "<game>:<difficulty>:<board>"   e.g. "meawdoku:easy:1"
 *   - shared Meawdoku challenge: "<game>:challenge:<difficulty>-<board>"  e.g. "meawdoku:challenge:easy-1"
 *   - share-code challenge:      "share:<code>"
 *   - any future game / stage / event passes its own challengeId.
 */
export type ChallengeTargetType = 'board' | 'game' | 'event';

const CHALLENGE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_.-]{0,119}$/;
const SEGMENT_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

/** Built-in challengeId of a normal board: "<game>:<scope>:<id>". */
export function boardKey(game: string, scope: string, id: string | number): string {
  return game + ':' + scope + ':' + id;
}

/** Validate a challengeId (decoded path segment). Returns it normalized, or null. */
/**
 * 6-character shareable Challenge Room Code (unambiguous alphabet 23456789ABCDEFGHJKLMNPQRSTUVWXYZ, 32^6 > 1B codes).
 * Accepted case-insensitively and normalized to upper case, so "k7m9p2" and "K7M9P2" are the same challenge.
 */
export const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_RE = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/;

export function validChallengeId(raw: string): string | null {
  const room = raw.toUpperCase();
  if (raw.length === 6 && ROOM_CODE_RE.test(room)) return room;
  return CHALLENGE_ID_RE.test(raw) ? raw : null;
}

/**
 * Challenge id from route segments: one segment is the challengeId itself (colons allowed, may be percent-encoded);
 * three segments "<game>/<scope>/<id>" are the built-in board challenge "<game>:<scope>:<id>".
 */
export function challengeIdFromSegments(segments: string[]): string | null {
  try {
    if (segments.length === 1) return validChallengeId(decodeURIComponent(segments[0]!));
    if (segments.length === 3) {
      const parts = segments.map((s) => decodeURIComponent(s));
      if (!parts.every((p) => SEGMENT_RE.test(p))) return null;
      return validChallengeId(parts.join(':'));
    }
  } catch { return null; }
  return null;
}

/** Bucket start for a score at the given width: floor(max(0, score) / width) * width. */
export function bucketOf(score: number, width: number): number {
  const w = width > 0 ? width : DEFAULT_BUCKET_WIDTH;
  return Math.floor(Math.max(0, Math.floor(score)) / w) * w;
}

/** Index (0..MAX_BUCKETS-1) of a score inside the packed histogram. */
export function bucketIndex(score: number, width: number): number {
  const w = width > 0 ? width : DEFAULT_BUCKET_WIDTH;
  return Math.min(MAX_BUCKETS - 1, Math.floor(bucketOf(score, w) / w));
}

export function emptyHistogram(): number[] {
  return new Array<number>(MAX_BUCKETS).fill(0);
}

/** Parse the packed JSON row; always returns an array of exactly MAX_BUCKETS non-negative integers. */
export function unpackHistogram(raw: unknown): number[] {
  let arr: unknown = raw;
  if (typeof raw === 'string') { try { arr = JSON.parse(raw); } catch { arr = null; } }
  const out = emptyHistogram();
  if (Array.isArray(arr)) for (let i = 0; i < MAX_BUCKETS; i++) {
    const v = Number(arr[i]);
    out[i] = Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  }
  return out;
}

export const packHistogram = (counts: number[]): string => JSON.stringify(unpackHistogram(counts));

/** Smallest width (DEFAULT_BUCKET_WIDTH doubled as needed) such that score < width * MAX_BUCKETS. */
export function widthForScore(score: number, width: number): number {
  let w = width > 0 ? width : DEFAULT_BUCKET_WIDTH;
  while (score >= w * MAX_BUCKETS) w *= 2;
  return w;
}

/**
 * Re-pack the histogram for a wider width (a power-of-two multiple of the old one): each new slot k sums the
 * old slots whose starts fall inside it, i.e. adjacent pairs merge on every doubling.
 */
export function rewidthHistogram(counts: number[], oldWidth: number, newWidth: number): number[] {
  const out = emptyHistogram();
  const src = unpackHistogram(counts);
  for (let i = 0; i < MAX_BUCKETS; i++) {
    if (!src[i]) continue;
    const k = Math.min(MAX_BUCKETS - 1, Math.floor((i * oldWidth) / newWidth));
    out[k] = (out[k] ?? 0) + src[i]!;
  }
  return out;
}

/** Sparse view of a packed histogram (non-empty buckets only), for tests and debugging. */
export function histogramBuckets(counts: number[], width: number): Bucket[] {
  const out: Bucket[] = [];
  unpackHistogram(counts).forEach((count, i) => { if (count > 0) out.push({ bucket: i * width, count }); });
  return out;
}

export type Standing = {
  totalPlayers: number;
  rank: number;
  percentile: number;
  below: number;
  same: number;
  above: number;
};

/**
 * Rank + percentile of one best score.
 * - rank: exact position in top_scores when the player is listed there, else approximate
 *   sum(count of buckets strictly above the player's bucket) + 1.
 * - percentile ("higher score than X% of players"):
 *     total <= 1            -> 100
 *     rank === 1            -> 100
 *     otherwise             -> round1( (below + 0.5 * max(0, same - 1)) / (total - 1) * 100 ), clamped to 0.1..99.9
 *   where below = players in buckets strictly below, same = players in the player's own bucket.
 */
export function standingFor(score: number, counts: number[], totalPlayers: number, width: number, exactRank: number | null): Standing {
  const k = bucketIndex(score, width);
  const h = unpackHistogram(counts);
  let below = 0, above = 0;
  for (let i = 0; i < MAX_BUCKETS; i++) {
    if (i < k) below += h[i]!;
    else if (i > k) above += h[i]!;
  }
  const same = h[k]!;
  const total = Math.max(0, totalPlayers);
  const rank = exactRank ?? above + 1;
  let percentile: number;
  if (total <= 1 || rank === 1) percentile = 100;
  else {
    const raw = ((below + 0.5 * Math.max(0, same - 1)) / Math.max(1, total - 1)) * 100;
    percentile = Math.round(raw * 10) / 10;
    percentile = Math.min(99.9, Math.max(0.1, percentile));
  }
  return { totalPlayers: total, rank, percentile, below, same, above };
}

/** Top-100 order: score DESC, tie_breaker ASC, updated_at ASC. Negative when a ranks before b. */
export function compareTop(
  a: Pick<TopEntry, 'score' | 'tieBreaker' | 'updatedAt'>,
  b: Pick<TopEntry, 'score' | 'tieBreaker' | 'updatedAt'>,
): number {
  return b.score - a.score || a.tieBreaker - b.tieBreaker || a.updatedAt - b.updatedAt;
}

export type CopyKind = 'empty' | 'first' | 'rank' | 'percentile';

/** Percentile copy rule: 0 players -> empty, 1 -> first clearer, 2..4 -> "Rank #r of n", >= 5 -> percentile. */
export function percentileCopyKind(totalPlayers: number): CopyKind {
  if (!Number.isFinite(totalPlayers) || totalPlayers <= 0) return 'empty';
  if (totalPlayers === 1) return 'first';
  if (totalPlayers < 5) return 'rank';
  return 'percentile';
}

/** Percentile text: one decimal only when needed (87.5, 90). */
export function formatPercentile(p: number): string {
  return Number.isInteger(p) ? String(p) : p.toFixed(1);
}

const intIn = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v) && v >= min && v <= max ? v : null;

export function parseMeta(v: unknown): EntryMeta | null {
  if (v === undefined || v === null) return {};
  if (typeof v !== 'object' || Array.isArray(v)) return null;
  const out: EntryMeta = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (!/^[A-Za-z0-9_]{1,32}$/.test(k)) return null;
    if (val === null || typeof val === 'boolean') out[k] = val;
    else if (typeof val === 'number') { if (!Number.isFinite(val)) return null; out[k] = val; }
    else if (typeof val === 'string') { if (val.length > 64) return null; out[k] = val; }
    else return null;
  }
  if (JSON.stringify(out).length > MAX_META_BYTES) return null;
  return out;
}

export type ParsedScore = { score: number; tieBreaker: number; meta: EntryMeta; includeTop: boolean };

/** Strict validation of a POST body { score, tieBreaker?, meta?, includeTop? }. Returns null when invalid. */
export function parseScoreBody(b: unknown): ParsedScore | null {
  if (!b || typeof b !== 'object') return null;
  const o = b as Record<string, unknown>;
  const score = intIn(o.score, 0, MAX_SCORE);
  if (score === null) return null;
  const tieBreaker = o.tieBreaker === undefined || o.tieBreaker === null ? 0 : intIn(o.tieBreaker, 0, 1_000_000_000);
  if (tieBreaker === null) return null;
  const meta = parseMeta(o.meta);
  if (meta === null) return null;
  if (o.includeTop !== undefined && typeof o.includeTop !== 'boolean') return null;
  return { score, tieBreaker, meta, includeTop: o.includeTop !== false };
}

export function cleanDisplayName(name: unknown): string {
  const s = typeof name === 'string' ? name.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '';
  return (s || 'Player').slice(0, 40);
}

export function readMetaJson(raw: unknown): EntryMeta {
  if (typeof raw !== 'string' || !raw) return {};
  try { return parseMeta(JSON.parse(raw)) ?? {}; } catch { return {}; }
}

export type PercentileCopy = { kind: CopyKind; key: string; params: Record<string, string | number> };

/**
 * Copy rule shared by every game. `keys` maps each kind to a locale key of the calling game.
 * Returns null for an empty board.
 */
export function percentileCopy(
  view: { totalPlayers: number; rank: number | null; percentile: number | null },
  keys: { first: string; rank: string; percentile: string },
): PercentileCopy | null {
  const kind = percentileCopyKind(view.totalPlayers);
  if (kind === 'empty') return null;
  if (kind === 'first') return { kind, key: keys.first, params: {} };
  if (kind === 'rank') return { kind, key: keys.rank, params: { rank: view.rank ?? 1, total: view.totalPlayers } };
  return { kind, key: keys.percentile, params: { pct: formatPercentile(view.percentile ?? 0) } };
}
