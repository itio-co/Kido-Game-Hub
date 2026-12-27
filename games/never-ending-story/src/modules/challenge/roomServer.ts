/**
 * Challenge Room codes (nes-challenge-room-code-6char).
 * Leaderboard (DO) <-> Challenge -> (Stage | Game | Event): a short public 6-character
 * Crockford Base32 code (case-insensitive) names one challenge target, e.g. a Meawdoku
 * difficulty + board plus the challenger's score / time / stars. Shared as /never/c/XXXXXX.
 *
 * Storage: D1 table `challenge_rooms`. The Worker creates it on first use (same SQL as
 * worker/schema.sql and worker/migrations/035_challenge_rooms.sql), so no manual migration
 * is needed at release.
 */
import { isSafeChallengeHash, newChallengeCode, normalizeAnyCode, normalizeChallengeCode } from '../share/codes';

type Stmt = {
  bind(...a: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
};
export type ChallengeRoomEnv = { DB: { prepare(q: string): Stmt }; APP_BASE?: string };

export const CHALLENGE_ROOMS_SQL = [
  `CREATE TABLE IF NOT EXISTS challenge_rooms (
  code TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,
  game_id TEXT NOT NULL,
  world_id TEXT,
  season_id TEXT,
  payload_json TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  created_at INTEGER NOT NULL
)`,
  'CREATE UNIQUE INDEX IF NOT EXISTS challenge_rooms_fingerprint ON challenge_rooms (fingerprint)',
];

const TARGET_TYPES = ['stage', 'game', 'event'] as const;
type TargetType = (typeof TARGET_TYPES)[number];
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const MAX_PAYLOAD_BYTES = 4096;
const MAX_BODY_BYTES = 8192;

type Row = {
  code: string;
  target_type: string;
  game_id: string;
  world_id: string | null;
  season_id: string | null;
  payload_json: string;
  created_at: number;
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const err = (status: number, error: string) => json({ ok: false, error }, status);

let ready: WeakMap<object, Promise<void>> = new WeakMap();
function ensureTable(env: ChallengeRoomEnv): Promise<void> {
  const key = env.DB as unknown as object;
  let p = ready.get(key);
  if (!p) {
    p = (async () => { for (const sql of CHALLENGE_ROOMS_SQL) await env.DB.prepare(sql).run(); })().catch((e) => { ready.delete(key); throw e; });
    ready.set(key, p);
  }
  return p;
}

/** Stable JSON (sorted keys) so the same challenge always gets the same fingerprint. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return '{' + Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => JSON.stringify(k) + ':' + stable(o[k])).join(',') + '}';
  }
  return JSON.stringify(v) ?? 'null';
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const optId = (v: unknown): string | null | undefined => {
  if (v == null || v === '') return null;
  return typeof v === 'string' && ID_RE.test(v) ? v : undefined;
};

function publicRow(row: Row) {
  let payload: unknown = {};
  try { payload = JSON.parse(row.payload_json); } catch { payload = {}; }
  return {
    ok: true as const,
    code: row.code,
    targetType: row.target_type,
    gameId: row.game_id,
    worldId: row.world_id ?? null,
    seasonId: row.season_id ?? null,
    payload,
    createdAt: Number(row.created_at),
  };
}

function roomUrl(req: Request, env: ChallengeRoomEnv, code: string): string {
  const url = new URL(req.url);
  const base = (env.APP_BASE || '/never').replace(/\/+$/, '');
  return `${url.origin}${base}/c/${code}`;
}

async function createRoom(req: Request, env: ChallengeRoomEnv): Promise<Response> {
  const text = await req.text().catch(() => '');
  if (text.length > MAX_BODY_BYTES) return err(413, 'too_large');
  let b: Record<string, unknown>;
  try { b = JSON.parse(text || '{}') as Record<string, unknown>; } catch { return err(400, 'bad_json'); }
  if (!b || typeof b !== 'object') return err(400, 'bad_json');
  const targetType = (b.targetType ?? 'stage') as TargetType;
  if (!TARGET_TYPES.includes(targetType)) return err(400, 'bad_target_type');
  const gameId = typeof b.gameId === 'string' ? b.gameId : '';
  if (!ID_RE.test(gameId)) return err(400, 'bad_game_id');
  const worldId = optId(b.worldId);
  const seasonId = optId(b.seasonId);
  if (worldId === undefined || seasonId === undefined) return err(400, 'bad_scope');
  const payload = b.payload == null ? {} : b.payload;
  if (typeof payload !== 'object' || Array.isArray(payload)) return err(400, 'bad_payload');
  const payloadJson = stable(payload);
  if (new TextEncoder().encode(payloadJson).length > MAX_PAYLOAD_BYTES) return err(413, 'too_large');
  if (gameId === 'meawdoku' && targetType === 'stage') {
    const p = payload as Record<string, unknown>;
    if (!['easy', 'normal', 'hard'].includes(String(p.difficulty))) return err(400, 'bad_payload');
    const board = Number(p.board);
    if (!Number.isInteger(board) || board < 1 || board > 100000) return err(400, 'bad_payload');
  } else {
    // Any other target (nes-challenge-room-all-games): a stored hash or share code must name a known in-app route.
    const p = payload as Record<string, unknown>;
    if (p.hash != null && !isSafeChallengeHash(p.hash)) return err(400, 'bad_hash');
    if (p.shareCode != null && (typeof p.shareCode !== 'string' || !normalizeAnyCode(p.shareCode))) return err(400, 'bad_share_code');
  }

  await ensureTable(env);
  const fingerprint = await sha256Hex(stable({ targetType, gameId, worldId, seasonId, payload: JSON.parse(payloadJson) }));
  const existing = await env.DB.prepare('SELECT code FROM challenge_rooms WHERE fingerprint=?').bind(fingerprint).first<{ code: string }>();
  if (existing) return json({ ok: true, code: existing.code, url: roomUrl(req, env, existing.code), reused: true });

  for (let attempt = 0; attempt < 8; attempt++) {
    const code = newChallengeCode();
    try {
      await env.DB.prepare(
        'INSERT INTO challenge_rooms (code, target_type, game_id, world_id, season_id, payload_json, fingerprint, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).bind(code, targetType, gameId, worldId, seasonId, payloadJson, fingerprint, Date.now()).run();
      return json({ ok: true, code, url: roomUrl(req, env, code) });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!/UNIQUE|constraint/i.test(msg)) throw e;
      // Same challenge created concurrently: return the winner's code (idempotent).
      const winner = await env.DB.prepare('SELECT code FROM challenge_rooms WHERE fingerprint=?').bind(fingerprint).first<{ code: string }>();
      if (winner) return json({ ok: true, code: winner.code, url: roomUrl(req, env, winner.code), reused: true });
      // Otherwise the random code collided: try another.
    }
  }
  return err(503, 'code_exhausted');
}

async function readRoom(env: ChallengeRoomEnv, raw: string): Promise<Response> {
  const code = normalizeChallengeCode(raw);
  if (!code) return err(404, 'not_found');
  await ensureTable(env);
  const row = await env.DB.prepare('SELECT code, target_type, game_id, world_id, season_id, payload_json, created_at FROM challenge_rooms WHERE code=?').bind(code).first<Row>();
  if (!row) return err(404, 'not_found');
  return json(publicRow(row));
}

/**
 * `POST /api/challenges` and `GET /api/challenges/:code`. Returns null when `path` is not a challenge-room route.
 */
export async function challengeRoomApi(req: Request, env: ChallengeRoomEnv, path: string): Promise<Response | null> {
  if (path === '/challenges' || path === '/challenges/') {
    if (req.method !== 'POST') return err(405, 'method');
    return createRoom(req, env);
  }
  const m = /^\/challenges\/([^/]+)\/?$/.exec(path);
  if (!m) return null;
  if (req.method !== 'GET' && req.method !== 'HEAD') return err(405, 'method');
  return readRoom(env, m[1] ?? '');
}

/** Share room code stored in a Challenge Room (nes-challenge-room-all-games), for the OG preview of /never/c/:code. Null otherwise. */
export async function challengeRoomShareCode(env: ChallengeRoomEnv, raw: string): Promise<string | null> {
  const code = normalizeChallengeCode(raw);
  if (!code) return null;
  try {
    await ensureTable(env);
    const row = await env.DB.prepare('SELECT game_id, payload_json FROM challenge_rooms WHERE code=?').bind(code).first<{ game_id: string; payload_json: string }>();
    if (!row || row.game_id === 'meawdoku') return null;
    const p = JSON.parse(row.payload_json) as { shareCode?: unknown };
    return typeof p?.shareCode === 'string' ? normalizeAnyCode(p.shareCode) : null;
  } catch {
    return null;
  }
}
