/**
 * Cloudflare Worker for games.itio.space/never.
 * - Static files: Workers Static Assets (binding ASSETS, uploaded under the app base, e.g. "/never/index.html").
 *   Without an ASSETS binding (dev Worker, tests) or on an asset miss, they come from Workers KV
 *   (binding ASSETS_KV, key = path under /never, e.g. "/index.html"); KV keeps old hashed chunks for one release.
 * - Leaderboard API under /never/api backed by D1 (binding DB). See docs/online-leaderboard.md.
 */
import { normalizeAppBase } from '../src/lib/deployment';
import { godApi } from '../src/modules/god/server';
import { flowEditorDataApi, flowEditorAssetApi, type EditorAssetsBucket } from '../src/modules/flow-editor/server';
import { flowEditorSaveApi } from '../src/modules/flow-editor/server';
import { decodeRun, tagFor, unb64url, type ChallengeRunPb } from '../src/modules/challenge/proto';
import { ALL_RULESETS, acceptRuleset, legacyRuleset, rhythmFor, scoringFor, versionIn, resolveGame } from '../src/lib/rulesetCatalog';
import { parseAGodIds, playerRoleByTokenHash } from '../src/lib/roles';
import { acceptedNickname } from '../src/lib/nickname';
import { streakRead, streakWin, streakWinTotal, type StreakReply } from './streak';
import { logWin, tagRun, tagsFrom, unlogWin } from './scoreTags';
import { liveRunFilter, playerAchievements, walletOf, type GamDb } from '../src/modules/gamification/server';
import { AuthError, authConfig, lineChannel, lineIdentity, type AuthEnv } from './kidoAuth';
import { allowedLinePictureUrl } from '../src/lib/linePicture';
import { beginLineSignup, completeLineSignup, confirmMerge, extraTokenPlayer, lineSession, lineStatus, lineUnlink, revokeOwnToken } from '../src/lib/lineLink';
import { booksApi } from '../src/modules/books/server';
import { publicRules, type RulesDb } from '../src/modules/rules/server';
import { publicSettings } from '../src/modules/settings/server';
import { publicProfiles } from '../src/modules/profile/server';
import { publicQuizDecks } from '../src/modules/quiz-dash/server';
import { roomsApi, type LiveRoomNamespace } from '../src/modules/rooms/server';
import { challengeRoomApi, challengeRoomShareCode, type ChallengeRoomEnv } from '../src/modules/challenge/roomServer';
import { boardLeaderboardApi, type BoardLeaderboardNamespace } from './boardLeaderboard';
export { BoardLeaderboardDO } from './boardLeaderboard';
export { LiveRoomDO } from '../src/modules/rooms/durableObject';
import { starSpinApi } from '../src/modules/star-spin/server';
import { bagApi, bagGodApi, type BagDb } from '../src/modules/item-bag/server';
import { seasonApi } from '../src/modules/season/server';
import { seasonFishApi } from '../src/modules/season-fish/server';
import { corporateConnectApi, checkActiveTenantMember, getTenantMemberNicknames, recordTenantShareLink, type CorpEnv, type CorpSecretStore } from '../src/modules/corporate-connect/server';
import type { CloudflareSendEmailBinding } from '../src/modules/corporate-connect/adapters';
import type { CorpD1Database } from '../src/modules/corporate-connect/tenantDb';
import { canFor } from '../src/lib/policyStore';
import { inviteApi, registerGate, applyReferrer, grantBetaPlayer, healBetaPlayers } from '../src/modules/invite/server';
import { runTeamSync, syncState, type GithubSyncEnv } from '../src/lib/githubSync';
import { bindRedisEnv, cachedGet, invalidate, invalidatePlayers, playerKey, publicKey, PLAYER_TTL_S, PUBLIC_TTL_S } from './redisCache';
import { shareApi, shareLandingHtml, shareOgResponse, setReferredByOnRegister, findShareReferrer, applySharePrefs, readSharePrefs } from '../src/modules/share/server';

interface Env extends AuthEnv {
  /** Workers Static Assets (free, unlimited reads). Optional until every Worker is switched over. */
  ASSETS?: Fetcher;
  ASSETS_KV: KVNamespace;
  DB: D1Database;
  /** Private R2 bucket nes-editor-assets (God-only pictures, filled at release by scripts/publishAssets.mjs). Missing -> 503. */
  EDITOR_ASSETS?: EditorAssetsBucket;
  /** Optional separate nes-corporate D1 database (FEATURE-0005 Option B). Absent = graceful 503 on /api/org/*. */
  CORP_DB?: D1Database;
  /** Write freeze for the D1 move (docs/d1-apac-move.md). "1" = every request except GET/HEAD /api/health gets 503 maintenance, and the cron skips. Unset or anything else = normal. Not in wrangler.jsonc: set it on the Worker only during the cutover. */
  NES_MAINTENANCE?: string;
  NES_CORP_KEK_V1?: string;
  NES_CORP_KEK_V1_STORE?: CorpSecretStore;
  EMAIL_SEND?: CloudflareSendEmailBinding;
  SEND_EMAIL?: CloudflareSendEmailBinding;
  CORP_EMAIL_FROM?: string;
  LIVE_ROOMS?: LiveRoomNamespace;
  /** Per-board Percentile + Top-100 leaderboards (one SQLite DO per "<game>:<scope>:<id>"). */
  BOARD_LEADERBOARD?: BoardLeaderboardNamespace;

  GOD_ADMIN_PASSWORD?: string;
  GOD_ADMIN_PASSWORD_STORE?: { get(): Promise<string | null | undefined> };
  APP_BASE?: string;
  /** Secret: seals the client streak token (AES-GCM). Without it the streak still counts, just with no token. */
  STREAK_TOKEN_KEY?: string;
  STREAK_TOKEN_KEY_STORE?: { get(): Promise<string | null | undefined> };
  /** books 2.0.0 Google Books API key: secret_text, or Secrets Store binding GOOGLE_BOOKS_API_KEY_STORE. Never logged. */
  GOOGLE_BOOKS_API_KEY?: string;
  GOOGLE_BOOKS_API_KEY_STORE?: { get(): Promise<string | null | undefined> };
  /** Open Beta gate default: `beta` (waiting list, also when unset) or `public`. The God admin setting in D1 wins. */
  INVITE_MODE?: string;
  /** Plain-text var (not a secret): comma-separated full player ids that resolve to role a_god (src/lib/roles.ts). Empty / unset = none. */
  NES_A_GOD_IDS?: string;
  /** nes-pbac, names only (src/lib/githubLink.ts, githubSync.ts). All unset = the GitHub features are a safe no-op. */
  GDP_GITHUB_TOKEN?: string;
  GITHUB_OAUTH_CLIENT_ID?: string;
  GITHUB_OAUTH_CLIENT_SECRET?: string;
  GITHUB_APP_ID?: string;
  GITHUB_APP_PRIVATE_KEY?: string;
  GITHUB_ORG?: string;
  GITHUB_TEAM_SYNC?: string;
  GITHUB_SYNC_ENFORCE?: string;
}

const GAMES = ['cross', 'jig', 'slide'];
const DIFFS = ['easy', 'medium', 'hard'];
const MULT: Record<string, number> = { easy: 1, medium: 1.5, hard: 2 };
const PAR: Record<string, Record<string, number>> = {
  cross: { easy: 45, medium: 75, hard: 110 },
  jig: { easy: 30, medium: 50, hard: 90 },
  slide: { easy: 40, medium: 70, hard: 150 },
};
const ID_RE = /^[A-Za-z0-9-]{8,64}$/;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const err = (status: number, error: string) => json({ ok: false, error }, status);

async function sha256Hex(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function bearer(req: Request): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '');
  return m ? m[1] : null;
}
const cleanNick = (s: unknown) => String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 24);

/** Reject cross-site browser writes (same-origin only). Non-browser callers send no Origin. */
function sameOrigin(req: Request): boolean {
  const o = req.headers.get('origin');
  return !o || o === new URL(req.url).origin;
}

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const t = await req.text();
    if (!t) return {};
    try { return JSON.parse(t); } catch { return { token: t.trim() }; }
  } catch { return {}; }
}

async function tokenOk(env: Env, playerId: string, token: string | null): Promise<boolean> {
  if (!token) return false;
  const row = await env.DB.prepare('SELECT token_hash FROM players WHERE playerId=?').bind(playerId).first<{ token_hash: string | null }>();
  const h = await sha256Hex(token);
  if (!!row?.token_hash && row.token_hash === h) return true;
  // Another device of the same player (LINE sign-in) or a merged player's token redirected here.
  return (await extraTokenPlayer(env.DB, h))?.playerId === playerId;
}

/** A merged (tombstoned) player id cannot be registered again. Databases before NEG-40 have no such column. */
async function mergedInto(env: Env, playerId: string): Promise<string | null> {
  try {
    const r = await env.DB.prepare('SELECT merged_into FROM players WHERE playerId=?').bind(playerId).first<{ merged_into: string | null }>();
    return r?.merged_into ?? null;
  } catch { return null; }
}

/** Stir-fry (rhythm minigame): one 60 s round, no seed/difficulty ("normal"). Generous cap above the best possible play. */
const STIRFRY = { difficulties: ['easy', 'normal', 'hard'], maxMs: 65_000, maxScore: 25_000 };
export const BOARD_GAMES: Record<string, string[]> = { cross: DIFFS, jig: DIFFS, slide: DIFFS, stirfry: STIRFRY.difficulties };

/** Empty ruleset (pre-0.6.11 tokens) is the v0.6.10 legacy ruleset. Anything else must be on the allowlist. */
function rulesetFor(r: ChallengeRunPb): string | null {
  return acceptRuleset(r.game, r.ruleset || null);
}

function plausible(r: ChallengeRunPb): string | null {
  const ruleset = rulesetFor(r);
  if (!ruleset) return 'unsupported ruleset';
  const resolved = resolveGame(r.game, ruleset);
  if (!resolved.ok) return 'unsupported ruleset';
  if (r.game === 'stirfry') {
    if (!STIRFRY.difficulties.includes(r.difficulty)) return 'bad game/difficulty';
    // Seeded chart: the seed picks the cue sequence, so it must be a real chart seed.
    if (!Number.isInteger(r.seed) || r.seed < 1 || r.seed >= 2 ** 31) return 'bad seed';
    if (!ID_RE.test(r.sessionId) || !ID_RE.test(r.playerId)) return 'bad ids';
    const engine = rhythmFor(versionIn(resolved, 'rhythm'));
    const minMs = engine?.submit.minMs ?? 3000;
    const maxMs = ((engine?.params.durationSec ?? 60) + (engine?.submit.slackSec ?? 5)) * 1000;
    const maxScore = engine?.submit.maxScore ?? STIRFRY.maxScore;
    if (r.timeMs < minMs || r.timeMs > maxMs) return 'implausible time';
    if (r.score < 0 || r.score > maxScore) return 'implausible score';
    if (r.timestampMs && r.timestampMs > Date.now() + 86_400_000) return 'future timestamp';
    return null;
  }
  const SOLO: Record<string, { diffs: string[]; minMs: number; maxMs: number; maxScore: number }> = {
    typist: { diffs: ['easy', 'normal', 'hard'], minMs: 1000, maxMs: 1_800_000, maxScore: 100_000 },
    typing: { diffs: ['easy', 'normal', 'hard'], minMs: 1000, maxMs: 1_800_000, maxScore: 100_000 },
    piano: { diffs: ['easy', 'normal', 'hard'], minMs: 1000, maxMs: 1_800_000, maxScore: 100_000 },
  };
  if (SOLO[r.game]) {
    const lim = SOLO[r.game];
    if (!lim.diffs.includes(r.difficulty)) return 'bad game/difficulty';
    if (!Number.isInteger(r.seed) || r.seed < 1 || r.seed >= 2 ** 31) return 'bad seed';
    if (!ID_RE.test(r.sessionId) || !ID_RE.test(r.playerId)) return 'bad ids';
    if (r.timeMs < lim.minMs || r.timeMs > lim.maxMs) return 'implausible time';
    if (r.score < 0 || r.score > lim.maxScore) return 'implausible score';
    if (r.timestampMs && r.timestampMs > Date.now() + 86_400_000) return 'future timestamp';
    return null;
  }
  if (!GAMES.includes(r.game) || !DIFFS.includes(r.difficulty)) return 'bad game/difficulty';
  if (!ID_RE.test(r.sessionId) || !ID_RE.test(r.playerId)) return 'bad ids';
  const scoring = scoringFor(versionIn(resolved, 'challenge'));
  const minMs = scoring?.minMs ?? 3000;
  const maxMs = scoring?.maxMs ?? 3_600_000;
  if (r.timeMs < minMs || r.timeMs > maxMs) return 'implausible time';
  const secs = r.timeMs / 1000;
  const par = scoring?.par[r.game as 'cross']?.[r.difficulty as 'easy'] ?? PAR[r.game][r.difficulty];
  const bonus = scoring?.timeBonus ?? 10;
  const base = scoring?.maxBase ?? 3000;
  const mult = scoring?.mult[r.difficulty as 'easy'] ?? MULT[r.difficulty];
  const max = Math.round((base + Math.max(0, par - secs) * bonus) * mult);
  if (r.score < 0 || r.score > max) return 'implausible score';
  if (r.timestampMs && r.timestampMs > Date.now() + 86_400_000) return 'future timestamp';
  return null;
}

async function playerFromToken(env: Env, req: Request): Promise<string | null> {
  const t = bearer(req);
  if (!t) return null;
  const h = await sha256Hex(t);
  const row = await env.DB.prepare('SELECT playerId FROM players WHERE token_hash=?').bind(h).first<{ playerId: string }>();
  if (row?.playerId) return row.playerId;
  return (await extraTokenPlayer(env.DB, h))?.playerId ?? null;
}

/** The redirect URI is derived from the request, never taken from the client: LINE and kido-auth match it exactly. */
const callbackUri = (req: Request, env: Env) => `${new URL(req.url).origin}${normalizeAppBase(env.APP_BASE)}/callback`;

/** LINE login routes (NEG-40). Kido/LINE tokens stay inside this function; only NES results are returned. */
async function lineApi(req: Request, env: Env, path: string): Promise<Response | null> {
  const cfg = authConfig(env);
  if (path === '/auth/config' && req.method === 'GET') {
    return json({ ok: true, enabled: true, clientId: cfg.clientId, channelId: await lineChannel(cfg), redirectUri: callbackUri(req, env) });
  }
  if (path === '/auth/line/session' && req.method === 'POST') {
    const b = await body(req);
    const ticket = String(b.ticket ?? '');
    if (ticket) {
      const nick = acceptedNickname(b.nickname);
      if (!nick) return err(400, 'bad nickname');
      const out = await completeLineSignup(env, ticket, nick, { invite: b.invite, referredBy: b.referredBy });
      if (out.status === 'error') return err(out.httpStatus, out.error);
      return json({ ok: true, ...out });
    }
    const code = String(b.code ?? '');
    if (!code || code.length > 512) return err(400, 'bad code');
    let id: { subject: string; kidoSub: string; displayName: string; picture: string | null };
    try { id = await lineIdentity(code, callbackUri(req, env), cfg); } catch (e) {
      return e instanceof AuthError ? err(e.status, e.code) : err(502, 'auth-unavailable');
    }
    const local = await playerFromToken(env, req);
    if (!local) {
      // A LINE account that is already linked belongs to an existing player: sign this device in as that
      // player (new device token) instead of asking for a display name as if it were a new signup.
      const known = await lineSession(env, id.subject, id.kidoSub, null, Date.now(), id.picture);
      if (known.status !== 'error') return json({ ok: true, ...known });
      if (known.error !== 'need-name') return err(known.httpStatus, known.error);
      const start = await beginLineSignup(env, { subject: id.subject, kidoSub: id.kidoSub, displayName: id.displayName });
      const nick = acceptedNickname(b.nickname);
      if (nick) {
        const out = await completeLineSignup(env, start.ticket, nick, { invite: b.invite, referredBy: b.referredBy });
        if (out.status === 'error') return err(out.httpStatus, out.error);
        return json({ ok: true, ...out });
      }
      return json({ ok: true, status: 'need-name', ticket: start.ticket, suggestedName: start.suggestedName });
    }
    const out = await lineSession(env, id.subject, id.kidoSub, local, Date.now(), id.picture);
    if (out.status === 'error') return err(out.httpStatus, out.error);
    return json({ ok: true, ...out });
  }
  if (path === '/players/me/line' || path === '/players/me/line/merge') {
    const pid = await playerFromToken(env, req);
    if (!pid) return err(401, 'unauthorized');
    if (path === '/players/me/line/merge' && req.method === 'POST') {
      const out = await confirmMerge(env, String((await body(req)).ticket ?? ''), pid);
      return out.ok ? json({ ok: true, status: 'merged', playerId: out.playerId, token: out.token, nickname: out.nickname }) : err(out.status, out.error);
    }
    if (path === '/players/me/line' && req.method === 'GET') return json({ ok: true, ...(await lineStatus(env, pid)) });
    if (path === '/players/me/line' && req.method === 'DELETE') {
      const out = await lineUnlink(env, pid);
      return out.ok ? json({ ok: true, linked: false }) : err(409, out.error ?? 'unlink');
    }
    return err(405, 'method');
  }
  return null;
}

const MAX_JSON = 200_000;

/** GET/PUT a rev-versioned JSON document (player_state / player_home). PUT needs body {rev, data, schema_version?}. */
async function revDoc(req: Request, env: Env, pid: string, table: 'player_state' | 'player_home', col: 'state_json' | 'room_json'): Promise<Response> {
  type Row = { schema_version: number; data: string; rev: number; updated_at: number };
  const read = () => env.DB.prepare(`SELECT schema_version, ${col} AS data, rev, updated_at FROM ${table} WHERE playerId=?`).bind(pid).first<Row>();
  const view = (r: Row | null) => (r ? { schema_version: r.schema_version, data: JSON.parse(r.data), rev: r.rev, updated_at: r.updated_at } : { schema_version: 1, data: null, rev: 0, updated_at: 0 });
  if (req.method === 'GET') {
    // Redis cache (nes-redis-d1-cache), keyed per player; the caller was already authenticated by meApi.
    return cachedGet(env, playerKey(table === 'player_state' ? 'state' : 'home', pid), PLAYER_TTL_S, async () => json({ ok: true, ...view(await read()) }));
  }
  const cur = await read();
  if (req.method !== 'PUT') return err(405, 'method');
  const b = await body(req);
  const text = JSON.stringify(b.data ?? null);
  if (b.data == null || typeof b.data !== 'object' || text.length > MAX_JSON) return err(400, 'bad data');
  if (/token/i.test(Object.keys(b.data as object).join(','))) return err(400, 'token not allowed in state');
  const rev = Number(b.rev ?? 0);
  if ((cur?.rev ?? 0) !== rev) return json({ ok: false, error: 'rev conflict', current: view(cur) }, 409);
  const now = Date.now();
  const sv = Number(b.schema_version ?? 1) || 1;
  const res = await env.DB.prepare(
    `INSERT INTO ${table} (playerId, schema_version, ${col}, rev, updated_at) VALUES (?,?,?,1,?)
     ON CONFLICT(playerId) DO UPDATE SET schema_version=excluded.schema_version, ${col}=excluded.${col}, rev=${table}.rev+1, updated_at=excluded.updated_at
     WHERE ${table}.rev=?`,
  ).bind(pid, sv, text, now, rev).run();
  if ((res.meta?.changes ?? 0) === 0) return err(409, 'rev conflict');
  await env.DB.prepare('UPDATE players SET last_seen=? WHERE playerId=?').bind(now, pid).run();
  await invalidatePlayers(pid);
  return json({ ok: true, rev: rev + 1, updated_at: now });
}

const WIN_GAME_RE = /^[a-z][a-z0-9-]{1,24}$/;
const CLIENT_ID_RE = /^[A-Za-z0-9._-]{8,80}$/;
function parseClientId(raw: unknown): string | null {
  return typeof raw === 'string' && CLIENT_ID_RE.test(raw) ? raw : null;
}


/** Streak replies never break the request they ride on; the token check result is returned, never logged. */
async function safeStreak(work: () => Promise<StreakReply>): Promise<StreakReply | null> {
  try { return await work(); } catch { return null; }
}

async function meApi(req: Request, env: Env, path: string): Promise<Response> {
  const pid = await playerFromToken(env, req);
  if (!pid) return err(401, 'unauthorized');
  // The client compares this with its local playerId: a merged (tombstoned) player follows it to the primary.
  const res = await meRoutes(req, env, path, pid);
  res.headers.set('x-nes-player-id', pid);
  return res;
}

async function meRoutes(req: Request, env: Env, path: string, pid: string): Promise<Response> {
  // End only the caller's own session. The LINE link and other devices stay.
  if (path === '/logout' && req.method === 'POST') {
    const token = bearer(req);
    if (!token || !(await revokeOwnToken(env.DB, token))) return err(401, 'unauthorized');
    return json({ ok: true });
  }
  if (path === '/streak' && req.method === 'GET') {
    const streak = await safeStreak(() => streakRead(env, pid, req.headers.get('x-streak-token')));
    return streak ? json({ ok: true, streak }) : err(503, 'streak unavailable');
  }
  if (path === '/streak/checkin' && req.method === 'POST') {
    // Daily check-in: the registered player's app calls this on entry. Counts today at most once (Bangkok day).
    const b = await body(req);
    const streak = await safeStreak(() => streakWin(env, pid, b.streakToken ?? req.headers.get('x-streak-token'), Date.now(), {}));
    return streak ? json({ ok: true, streak }) : err(503, 'streak unavailable');
  }
  if (path === '/streak/win' && req.method === 'POST') {
    // Wins outside ranked runs (story and practice puzzles). Ranked runs count through POST /runs.
    const b = await body(req);
    if (!WIN_GAME_RE.test(String(b.game ?? ''))) return err(400, 'bad game');
    const clientId = parseClientId(b.clientId);
    const logged = await logWin(env.DB, { playerId: pid, game: String(b.game), difficulty: b.difficulty, score: b.score, tags: tagsFrom(req, b.tags), now: Date.now(), clientId });
    // Same client id already stored: the first request counted. Do not applyWin again.
    if (logged === 'duplicate') {
      const streak = await safeStreak(() => streakRead(env, pid, b.streakToken));
      return streak ? json({ ok: true, streak }) : err(503, 'streak unavailable');
    }
    // nes-streak-daily-checkin: a win is logged as a stat and only raises total wins; the streak day is counted by
    // POST /streak/checkin. The reply stays a normal streak reply (counted: false) so older cached clients finish.
    const streak = await safeStreak(() => streakWinTotal(env, pid, b.streakToken, Date.now()));
    // Reserved the id but the streak write failed: drop the row so a retry can still count.
    if (!streak && logged === 'inserted' && clientId) await unlogWin(env.DB, clientId);
    return streak ? json({ ok: true, streak }) : err(503, 'streak unavailable');
  }
  if (path === '/wallet' && req.method === 'GET') {
    // 0.8.7 gamification: coin balances (Streak Coins) + recent ledger rows. Empty before migration 015a.
    try {
      return json({ ok: true, wallet: await walletOf(env.DB as unknown as GamDb, pid) });
    } catch {
      return json({ ok: true, wallet: { balances: {}, recent: [] } });
    }
  }
  if (path === '/achievements' && req.method === 'GET') {
    // 0.9.3 achievements: active rules (D1 achievement_defs, else the built-in seed) with this player's progress and earn counts.
    const streak = await safeStreak(() => streakRead(env, pid, req.headers.get('x-streak-token')));
    try {
      return json({ ok: true, rows: await playerAchievements(env.DB as unknown as GamDb, pid, { streak_in_a_row: streak?.view.clean ?? 0 }) });
    } catch {
      return json({ ok: true, rows: [] });
    }
  }
  if (path === '/state') return revDoc(req, env, pid, 'player_state', 'state_json');
  if (path === '/home') return revDoc(req, env, pid, 'player_home', 'room_json');
  if (path === '/events' && req.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT eventId,status,progress_json,started_at,completed_at,updated_at FROM player_events WHERE playerId=?').bind(pid).all<Record<string, unknown>>();
    return json({ ok: true, events: results.map((r) => ({ ...r, progress: JSON.parse(String(r.progress_json)), progress_json: undefined })) });
  }
  const m = /^\/events\/([A-Za-z0-9_-]{1,64})$/.exec(path);
  if (m && req.method === 'PUT') {
    const b = await body(req);
    const status = b.status === 'completed' ? 'completed' : 'started';
    const progress = JSON.stringify(b.progress ?? {});
    if (progress.length > MAX_JSON) return err(400, 'too large');
    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO player_events (playerId,eventId,status,progress_json,started_at,completed_at,updated_at) VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(playerId,eventId) DO UPDATE SET status=CASE WHEN player_events.status='completed' THEN 'completed' ELSE excluded.status END,
         progress_json=excluded.progress_json, completed_at=COALESCE(player_events.completed_at, excluded.completed_at), updated_at=excluded.updated_at`,
    ).bind(pid, m[1], status, progress, now, status === 'completed' ? now : null, now).run();
    return json({ ok: true, eventId: m[1], status });
  }
  if (path === '/share-prefs' && req.method === 'GET') {
    return json({ ok: true, ...(await readSharePrefs(env, pid)) });
  }
  if (path === '/share-prefs' && req.method === 'PATCH') {
    const b = await body(req);
    const hide = !!b.hideName;
    await applySharePrefs(env, pid, hide);
    return json({ ok: true, hideName: hide });
  }
  return err(404, 'no such endpoint');
}


/** Cached: picture_url exists only after migration 027_line_picture / ensureLineTables. */
let linePictureCol: boolean | null = null;
async function linePictureJoin(db: { prepare: (q: string) => { first: () => Promise<unknown> } }): Promise<{ select: string; join: string }> {
  if (linePictureCol === null) {
    try {
      await db.prepare('SELECT picture_url FROM player_line_links LIMIT 0').first();
      linePictureCol = true;
    } catch { linePictureCol = false; }
  }
  if (!linePictureCol) return { select: 'NULL', join: '' };
  return {
    select: 'l.picture_url',
    join: 'LEFT JOIN (SELECT playerId, MAX(picture_url) AS picture_url FROM player_line_links GROUP BY playerId) l ON l.playerId=x.playerId',
  };
}

function publicBoardRow(r: {
  playerId: string; nickname: string; score: number; timeMs: number;
  seed?: number; ts?: number; ruleset?: string; version?: string; game?: string; difficulty?: string;
  picture_url?: string | null;
}) {
  const avatarUrl = allowedLinePictureUrl(r.picture_url) ?? undefined;
  return {
    playerId: r.playerId,
    nickname: r.nickname,
    score: r.score,
    timeMs: r.timeMs,
    seed: r.seed ?? undefined,
    ts: r.ts ?? undefined,
    ruleset: r.ruleset ?? undefined,
    version: r.version ?? undefined,
    game: r.game ?? undefined,
    difficulty: r.difficulty ?? undefined,
    ...(avatarUrl ? { avatarUrl } : {}),
  };
}

const HSTS_HEADER = 'max-age=31536000; includeSubDomains';

/** Apply Data-in-Transit security headers (FEATURE-0005 §9.1: HSTS + nosniff). */
function withSecurityHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  if (!headers.has('strict-transport-security')) headers.set('strict-transport-security', HSTS_HEADER);
  if (!headers.has('x-content-type-options')) headers.set('x-content-type-options', 'nosniff');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

function corpEnvOf(env: Env): CorpEnv {
  return {
    DB: env.DB as unknown as CorpD1Database,
    CORP_DB: env.CORP_DB as unknown as CorpD1Database | undefined,
    NES_CORP_KEK_V1: env.NES_CORP_KEK_V1,
    NES_CORP_KEK_V1_STORE: env.NES_CORP_KEK_V1_STORE,
    EMAIL_SEND: env.EMAIL_SEND,
    SEND_EMAIL: env.SEND_EMAIL,
    CORP_EMAIL_FROM: env.CORP_EMAIL_FROM,
  };
}

function shareEnvWithTenantGate(env: Env) {
  const cEnv = corpEnvOf(env);
  return {
    ...env,
    tenantGate: {
      async checkMember(playerId: string | null, tenantId: string): Promise<boolean> {
        const res = await checkActiveTenantMember(cEnv, playerId, tenantId);
        return res.ok;
      },
      async memberNicknames(tenantId: string): Promise<Map<string, string>> {
        return getTenantMemberNicknames(cEnv, tenantId);
      },
      async onTenantShareCreated(tenantId: string, playerId: string, shareCode: string, roomCode: string | null): Promise<void> {
        await recordTenantShareLink(cEnv, tenantId, playerId, shareCode, roomCode);
      },
    },
  };
}

async function hasRunsTenantColumn(db: D1Database): Promise<boolean> {
  try {
    const info = await db.prepare('PRAGMA table_info(runs)').all<{ name: string }>();
    return (info.results ?? []).some((c) => c.name === 'tenant_id');
  } catch {
    return false;
  }
}

async function resolveRunTenantScope(env: Env, shareCodeRaw: unknown, challengerSessionId: string | null): Promise<string | null> {
  const code = typeof shareCodeRaw === 'string' ? shareCodeRaw.trim() : '';
  if (code) {
    try {
      const s = await env.DB
        .prepare("SELECT visibility, tenant_id FROM shares WHERE (code = ? OR room_code = ?) AND visibility = 'tenant' AND tenant_id IS NOT NULL")
        .bind(code, code.toUpperCase())
        .first<{ visibility: string; tenant_id: string }>();
      if (s?.tenant_id) return s.tenant_id;
    } catch {
      /* migration 032 not applied yet */
    }
  }
  if (challengerSessionId) {
    try {
      const s = await env.DB
        .prepare("SELECT visibility, tenant_id FROM shares WHERE session_id = ? AND visibility = 'tenant' AND tenant_id IS NOT NULL LIMIT 1")
        .bind(challengerSessionId)
        .first<{ visibility: string; tenant_id: string }>();
      if (s?.tenant_id) return s.tenant_id;
    } catch {
      /* migration 032 not applied yet */
    }
  }
  return null;
}

async function api(req: Request, env: Env, path: string): Promise<Response> {
  // Liveness probe for the client circuit breaker. No auth, no D1, never cached.
  if (path === '/health' && (req.method === 'GET' || req.method === 'HEAD')) {
    return new Response(req.method === 'HEAD' ? null : JSON.stringify({ ok: true }), {
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
  if (req.method !== 'GET' && !sameOrigin(req)) return err(403, 'cross-origin');
  // Rule overrides God has set (module rules): public read, small, cached 30 s at the edge.
  if (path === '/rules' && req.method === 'GET') return cachedGet(env, publicKey('rules'), PUBLIC_TTL_S, () => publicRules(env.DB as unknown as RulesDb));
  // God-set values of every game's settings (module settings): public rows only, cached 30 s at the edge.
  if (path === '/settings' && req.method === 'GET') return cachedGet(env, publicKey('settings'), PUBLIC_TTL_S, () => publicSettings(env.DB as unknown as RulesDb));
  // Profiles God stored (module profile): public read, cached 30 s at the edge.
  if (path === '/profiles' && req.method === 'GET') return cachedGet(env, publicKey('profiles'), PUBLIC_TTL_S, () => publicProfiles(env.DB as unknown as RulesDb));
  if (path === '/quiz-dash/decks' && req.method === 'GET') return publicQuizDecks(env.DB as unknown as RulesDb);
  if (path === '/rooms' || path.startsWith('/rooms/')) {
    const pid = await playerFromToken(env, req);
    let isGod = false;
    let nickname = '';
    if (pid) {
      const tok = bearer(req);
      const role = tok ? await playerRoleByTokenHash(env.DB, await sha256Hex(tok), parseAGodIds(env.NES_A_GOD_IDS)) : null;
      isGod = role === 'god' || role === 'super_god' || role === 'a_god';
      const pRow = await env.DB.prepare('SELECT nickname FROM players WHERE playerId=?').bind(pid).first<{ nickname: string | null }>().catch(() => null);
      nickname = pRow?.nickname ?? '';
    }
    const out = await roomsApi(req, env, path.slice('/rooms'.length), { playerId: pid, isGod, nickname }, normalizeAppBase(env.APP_BASE));
    if (out) return out;
  }
  // Flow editor data (flow-editor 0.1.0): God-only, admin:access + feature:flow-editor, bundled in the Worker.
  if (path === '/god/editor-data') return flowEditorDataApi(req, env);
  // God-only pictures (flow-editor 0.1.1): unpublished / editor-only files from the private R2 bucket EDITOR_ASSETS.
  if (path.startsWith('/god/asset/')) return flowEditorAssetApi(req, env, path.slice('/god/asset/'.length));
  // Flow editor save (flow-editor 0.1.2): God edits Case 01 -> validates the YAML -> opens a PR on the case file.
  if (path === '/god/editor-pr' || path.startsWith('/god/editor-pr/')) return flowEditorSaveApi(req, env, path.slice('/god/editor-pr'.length));
  // Consumable helper bag (item-bag 0.1.0): God grant of helper items (positive amounts only).
  if (path === '/god/bag/consumables/grant') {
    const t = bearer(req);
    const me = t ? await playerRoleByTokenHash(env.DB, await sha256Hex(t), parseAGodIds(env.NES_A_GOD_IDS)) : null;
    const who = me ? { playerId: me.playerId, isGod: me.role === 'god' || me.role === 'super_god' || me.role === 'a_god' } : null;
    const out = await bagGodApi(req, env.DB as unknown as BagDb, path.slice(4), who);
    if (out) return out;
  }
  if (path.startsWith('/god/')) {
    // Redis cache (nes-redis-d1-cache): any God write (non-GET) to rules, star rules, settings or profiles drops the public copy,
    // even when the handler fails or throws, because settings writes rules before the settings batch and may fail after that.
    // A settings write can change rules too, so it drops both.
    const write = req.method !== 'GET' && req.method !== 'HEAD';
    const pub = write ? (['rules', 'star-rules', 'settings', 'profiles'] as const).find((n) => path === '/god/' + n || path.startsWith('/god/' + n + '/')) : undefined;
    const keys = !pub ? [] : pub === 'settings' ? [publicKey('settings'), publicKey('rules')] : [publicKey(pub === 'profiles' ? 'profiles' : 'rules')];
    // Skip the drop only when the reply is 401/403: godApi answers 401 before any handler, and rules, star-rules, settings
    // and profiles check permission (403) before their first write, so neither can follow a partial write.
    // Player delete (user-admin, DELETE /god/players/<id>, same route regex) drops that player's cached state/home here,
    // so the user-admin module stays unchanged. Always attempted: a failed batch may still have deleted rows.
    const del = req.method === 'DELETE' ? /^\/players\/([^/]+)$/.exec(path.slice(4)) : null;
    let deletedId: string | null = null;
    if (del) { try { deletedId = decodeURIComponent(del[1]); } catch { /* bad escape: user-admin throws before deleting */ } }
    const dropDeleted = async () => { if (deletedId) await invalidatePlayers(deletedId); };
    try {
      const res = await godApi(req, env, path.slice(4));
      if (keys.length && res.status !== 401 && res.status !== 403) await invalidate(...keys);
      await dropDeleted();
      return res;
    } catch (e) {
      if (keys.length) await invalidate(...keys);
      await dropDeleted();
      throw e;
    }
  }
  // God Mode wish: the in-game sheet posts here. godApi enforces can(..., 'wishes:create').
  if (path === '/wishes' && req.method === 'POST') return godApi(req, env, '/wishes');
  // Star Spin (star-spin 0.1.0): prize spins (God-only lab:view), party wheels & share links.
  if (path.startsWith('/wheel/')) {
    const t = bearer(req);
    const me = t ? await playerRoleByTokenHash(env.DB, await sha256Hex(t), parseAGodIds(env.NES_A_GOD_IDS)) : null;
    const canLab = me ? await canFor(env.DB, { role: me.role, via: 'token', playerId: me.playerId }, 'lab:view') : false;
    return starSpinApi(req, env.DB as unknown as GamDb, path.slice('/wheel'.length), { playerId: me?.playerId ?? null, canLab });
  }
  // Consumable helper bag (item-bag 0.1.0): read counts (with the one-time starter grant) and spend helpers. Player token required.
  if (path === '/bag' || path.startsWith('/bag/')) {
    const pid = await playerFromToken(env, req);
    if (!pid) return err(401, 'unauthorized');
    const out = await bagApi(req, env.DB as unknown as BagDb, path.slice(4), pid);
    if (out) return out;
    return err(404, 'not found');
  }
  // Core season (season 0.1.0): GET /api/season/current = current season, reset boundary, registered seasonal-reset items.
  if (path === '/season/current') {
    const out = seasonApi(path, req.method);
    if (out) return out;
  }
  // Season fish collection (season-fish 0.1.0): GET /api/season/fish (public; collection when signed in), POST /api/season/fish/award.
  if (path === '/season/fish' || path.startsWith('/season/fish/')) return seasonFishApi(req, env.DB as unknown as Parameters<typeof seasonFishApi>[1], path, await playerFromToken(env, req));
  // Books library (books 2.0.0): Google Books search proxy, library read and offline-safe ops. Player token required.
  if (path.startsWith('/books/')) return booksApi(req, env as never, path.slice('/books'.length), await playerFromToken(env, req));
  if (path.startsWith('/auth/') || path.startsWith('/players/me/line')) {
    const out = await lineApi(req, env, path);
    if (out) return out;
  }
  const now = Date.now();

  if (path.startsWith('/invite/')) {
    const out = await inviteApi(req, env, path, await playerFromToken(env, req));
    if (out) return out;
  }

  if (path === '/players/register' && req.method === 'POST') {
    const b = await body(req);
    const playerId = String(b.playerId ?? '');
    if (!ID_RE.test(playerId)) return err(400, 'bad playerId');
    const row = await env.DB.prepare('SELECT token_hash FROM players WHERE playerId=?').bind(playerId).first<{ token_hash: string | null }>();
    if (row?.token_hash) return err(409, 'already registered');
    if (row && (await mergedInto(env, playerId))) return err(409, 'merged');
    const nick = acceptedNickname(b.nickname);
    if (!nick) return err(400, 'bad nickname');
    // Waiting-list flag (module invite): a NEW player needs beta_player, granted on invite/challenge (or after God approval).
    const challenge = await findShareReferrer(env, b.referredBy);
    const gate = await registerGate(env, { playerId, invite: b.invite, ticket: b.ticket, challenge }, now);
    if (!gate.allow) return json({ ok: false, error: gate.error, status: gate.status }, 403);
    const token = newToken();
    const h = await sha256Hex(token);
    await env.DB.prepare(
      `INSERT INTO players (playerId,nickname,token_hash,created_at,last_seen) VALUES (?,?,?,?,?)
       ON CONFLICT(playerId) DO UPDATE SET token_hash=excluded.token_hash, nickname=CASE WHEN excluded.nickname<>'' THEN excluded.nickname ELSE players.nickname END, last_seen=excluded.last_seen
       WHERE players.token_hash IS NULL`,
    ).bind(playerId, nick, h, now, now).run();
    if (!(await tokenOk(env, playerId, token))) return err(409, 'already registered');
    if (gate.grantBeta) await grantBetaPlayer(env.DB, playerId, now, 'invite');
    await applyReferrer(env, playerId, gate.referrer, now);
    await setReferredByOnRegister(env, playerId, b.referredBy);
    return json({ ok: true, playerId, token });
  }

  // The caller's own role, so the client can show God mode to god / super_god / a_god players. Read from D1 (+ NES_A_GOD_IDS), never from the client.
  if (path === '/players/me' && req.method === 'GET') {
    const t = bearer(req);
    const me = t ? await playerRoleByTokenHash(env.DB, await sha256Hex(t), parseAGodIds(env.NES_A_GOD_IDS)) : null;
    if (!me) return err(401, 'unauthorized');
    const res = json({ ok: true, playerId: me.playerId, role: me.role });
    res.headers.set('x-nes-player-id', me.playerId);
    return res;
  }

  if (path.startsWith('/players/me/')) return meApi(req, env, path.slice('/players/me'.length));

  let m = /^\/players\/([^/]+)(\/rotate)?$/.exec(path);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (!ID_RE.test(id)) return err(400, 'bad playerId');
    if (req.method === 'GET' && !m[2]) {
      const p = await env.DB.prepare('SELECT playerId,nickname,created_at,last_seen, token_hash IS NOT NULL AS registered FROM players WHERE playerId=?').bind(id).first();
      if (!p) return err(404, 'not found');
      const { results } = await env.DB.prepare(
        `SELECT game,difficulty,MAX(score) AS best,COUNT(*) AS runs FROM runs r WHERE playerId=? AND verified=1${await liveRunFilter(env.DB as unknown as GamDb)} GROUP BY game,difficulty`,
      ).bind(id).all();
      return json({ ok: true, player: p, bests: results });
    }
    if (!(await tokenOk(env, id, bearer(req)))) return err(401, 'unauthorized');
    if (req.method === 'PATCH' && !m[2]) {
      const nick = cleanNick((await body(req)).nickname);
      if (!nick) return err(400, 'bad nickname');
      await env.DB.prepare('UPDATE players SET nickname=?, last_seen=? WHERE playerId=?').bind(nick, now, id).run();
      return json({ ok: true, nickname: nick });
    }
    if (req.method === 'POST' && m[2]) {
      const token = newToken();
      await env.DB.prepare('UPDATE players SET token_hash=?, last_seen=? WHERE playerId=?').bind(await sha256Hex(token), now, id).run();
      return json({ ok: true, token });
    }
    return err(405, 'method');
  }

  if (path === '/runs' && req.method === 'POST') {
    const b = await body(req);
    const tok = String(b.token ?? b.run ?? '');
    const [enc, tag] = tok.split('.');
    if (!enc || !tag || tok.length > 2048) return err(400, 'bad token');
    let run: ChallengeRunPb;
    let bytes: Uint8Array;
    try { bytes = unb64url(enc); run = decodeRun(bytes); } catch { return err(400, 'undecodable'); }
    if ((await tagFor(bytes)) !== tag) return err(400, 'integrity tag mismatch');
    const bad = plausible(run);
    if (bad) return err(400, bad);
    const auth = bearer(req);
    let verified = 0;
    // A device still holding a merged (tombstoned) player's id keeps playing: its token already resolves to the primary,
    // so a verified run for the old id is stored under the primary (admin merge, 0.10.0).
    let pid = run.playerId;
    if (auth) {
      if (!(await tokenOk(env, pid, auth))) {
        const to = await mergedInto(env, pid);
        if (!to || !(await tokenOk(env, to, auth))) return err(401, 'unauthorized');
        pid = to;
      }
      verified = 1;
    }
    const runTenantId = await resolveRunTenantScope(env, b.shareCode ?? b.roomCode, run.challengerSessionId || null);
    if (runTenantId) {
      const memberCheck = await checkActiveTenantMember(corpEnvOf(env), verified ? pid : null, runTenantId);
      if (!memberCheck.ok) return err(404, 'not found');
    }
    const nick = cleanNick(run.nickname);
    const ruleset = rulesetFor(run) ?? legacyRuleset(run.game);
    // A finished verified run with a score is a win (total-wins stat), once per session.
    const prior = verified
      ? await env.DB.prepare('SELECT verified FROM runs WHERE sessionId=?').bind(run.sessionId).first<{ verified: number }>()
      : null;
    const countsForStreak = verified === 1 && run.score > 0 && prior?.verified !== 1;
    // Unverified (challenger) runs only create an unclaimed player row; they never change a claimed one.
    await env.DB.prepare(
      `INSERT INTO players (playerId,nickname,token_hash,created_at,last_seen) VALUES (?,?,NULL,?,?)
       ON CONFLICT(playerId) DO UPDATE SET last_seen=CASE WHEN ?=1 THEN excluded.last_seen ELSE players.last_seen END,
         nickname=CASE WHEN players.nickname='' THEN excluded.nickname ELSE players.nickname END`,
    ).bind(pid, nick, now, now, verified).run();
    // Idempotent by sessionId; a later verified submit upgrades an earlier unverified copy.
    const res = runTenantId
      ? await env.DB.prepare(
          `INSERT INTO runs (sessionId,playerId,nickname,game,difficulty,seed,score,timeMs,version,ruleset,ts,challenger_session,integrity_ok,verified,created_at,tenant_id)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?)
           ON CONFLICT(sessionId) DO UPDATE SET verified=1 WHERE excluded.verified=1 AND runs.playerId=excluded.playerId`,
        ).bind(run.sessionId, pid, nick, run.game, run.difficulty, run.seed, run.score, run.timeMs, run.version, ruleset, run.timestampMs || now,
          run.challengerSessionId || null, verified, now, runTenantId).run()
      : await env.DB.prepare(
          `INSERT INTO runs (sessionId,playerId,nickname,game,difficulty,seed,score,timeMs,version,ruleset,ts,challenger_session,integrity_ok,verified,created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)
           ON CONFLICT(sessionId) DO UPDATE SET verified=1 WHERE excluded.verified=1 AND runs.playerId=excluded.playerId`,
        ).bind(run.sessionId, pid, nick, run.game, run.difficulty, run.seed, run.score, run.timeMs, run.version, ruleset, run.timestampMs || now,
          run.challengerSessionId || null, verified, now).run();
    const stored = (res.meta?.changes ?? 0) > 0;
    if (stored) await tagRun(env.DB, run.sessionId, tagsFrom(req, b.tags));
    // nes-streak-daily-checkin: a finished run is a win stat only; it no longer counts a streak day.
    const streak = countsForStreak && stored ? await safeStreak(() => streakWinTotal(env, pid, b.streakToken, Date.now())) : null;
    return json({ ok: true, sessionId: run.sessionId, verified: !!verified, stored, ...(streak ? { streak } : {}) });
  }

  // Per-board leaderboard (game-agnostic): /api/leaderboard/<game>/<scope>/<id>[/score]. GET is public (me when Bearer).
  if (path.startsWith('/leaderboard/')) {
    const out = await boardLeaderboardApi(req, env, path, await playerFromToken(env, req));
    if (out) return out;
  }

  if (path === '/leaderboard' && req.method === 'GET') {
    const u = new URL(req.url);
    const game = u.searchParams.get('game') ?? 'cross';
    const diff = u.searchParams.get('difficulty') ?? 'easy';
    if (!BOARD_GAMES[game]?.includes(diff)) return err(400, 'bad game/difficulty');
    const requested = u.searchParams.get('ruleset');
    const across = requested === ALL_RULESETS;
    const ruleset = across ? ALL_RULESETS : acceptRuleset(game, requested);
    if (!ruleset) return err(400, 'unsupported ruleset');
    const limit = Math.min(100, Math.max(1, Number(u.searchParams.get('limit')) || 20));
    const live = await liveRunFilter(env.DB as unknown as GamDb);
    const tenantExclude = (await hasRunsTenantColumn(env.DB)) ? ' AND r.tenant_id IS NULL' : '';
    const rulesetClause = across ? '' : ' AND r.ruleset=?';
    const rankOrder = across ? 'x.score DESC' : 'x.score DESC, x.timeMs ASC';
    const listOrder = across ? 'score DESC, playerId ASC' : 'score DESC, timeMs ASC';
    const picJoin = await linePictureJoin(env.DB);
    const rankedSql = `SELECT playerId, nickname, score, timeMs, seed, ts, ruleset, version, game, difficulty, picture_url, rank FROM (
       SELECT x.playerId, COALESCE(NULLIF(p.nickname,''), x.nickname) AS nickname, x.score, x.timeMs, x.seed, x.ts,
         x.ruleset, x.version, x.game, x.difficulty, ${picJoin.select} AS picture_url,
         RANK() OVER (ORDER BY ${rankOrder}) AS rank
       FROM (SELECT r.*, ROW_NUMBER() OVER (PARTITION BY r.playerId ORDER BY r.score DESC, r.timeMs ASC) AS rn
             FROM runs r WHERE r.game=? AND r.difficulty=?${rulesetClause} AND r.verified=1${tenantExclude}${live}) x
       LEFT JOIN players p ON p.playerId=x.playerId
       ${picJoin.join}
       WHERE x.rn=1
     )`;
    const binds = across ? [game, diff] : [game, diff, ruleset];
    const { results } = await env.DB.prepare(`${rankedSql} ORDER BY ${listOrder} LIMIT ?`).bind(...binds, limit).all();
    type BoardHit = {
      playerId: string; nickname: string; score: number; timeMs: number;
      seed?: number; ts?: number; ruleset?: string; version?: string; game?: string; difficulty?: string;
      picture_url?: string | null; rank?: number;
    };
    const rows = (results as BoardHit[]).map((r) => publicBoardRow(r));
    const meId = await playerFromToken(env, req);
    let me: (ReturnType<typeof publicBoardRow> & { rank: number }) | null | undefined;
    if (meId) {
      const hit = await env.DB.prepare(`${rankedSql} WHERE playerId=?`).bind(...binds, meId).first<BoardHit>();
      me = hit ? { ...publicBoardRow(hit), rank: Number(hit.rank) } : null;
    }
    return json({ ok: true, game, difficulty: diff, ruleset, rows, ...(me !== undefined ? { me } : {}) });
  }

  const orgRes = await corporateConnectApi(req, corpEnvOf(env), path);
  if (orgRes) return orgRes;

  // Challenge Room codes (nes-challenge-room-code-6char): POST /api/challenges, GET /api/challenges/:code.
  const challengeRoom = await challengeRoomApi(req, env as unknown as ChallengeRoomEnv, path);
  if (challengeRoom) return challengeRoom;

  const share = await shareApi(req, shareEnvWithTenantGate(env), path);
  if (share) return share;

  return err(404, 'no such endpoint');
}

const hasExt = (key: string) => /\.[a-z0-9]+$/i.test(key);

/** Same cache policy for both stores: hashed /assets/ and ?v= URLs are immutable, HTML and sw.js revalidate. */
function cachePolicy(req: Request, key: string): string {
  const versioned = new URL(req.url).searchParams.has('v');
  const htmlOrSw = key.endsWith('.html') || key.endsWith('sw.js');
  const immutable = !htmlOrSw && (key.startsWith('/assets/') || versioned);
  return immutable ? 'public, max-age=31536000, immutable' : htmlOrSw ? 'no-cache' : 'public, max-age=3600';
}

/** Workers Static Assets lookup. Files are uploaded under the app base, so "/x" lives at "<base>/x". */
async function staticAsset(req: Request, env: Env, base: string, key: string): Promise<Response | null> {
  if (!env.ASSETS) return null;
  const url = new URL(req.url);
  // HTML is rewritten below (base injection), so never forward a conditional request for it.
  const headers0 = key.endsWith('.html') ? undefined : req.headers;
  const res = await env.ASSETS.fetch(new Request(`${url.origin}${base}${key}`, { method: req.method, headers: headers0 }));
  if (res.status !== 200 && res.status !== 304) return null;
  const headers = new Headers(res.headers);
  headers.set('cache-control', cachePolicy(req, key));
  headers.set('x-content-type-options', 'nosniff');
  return new Response(res.status === 304 || req.method === 'HEAD' ? null : res.body, { status: res.status, headers });
}

async function kvAsset(req: Request, env: Env, key: string): Promise<Response | null> {
  const hit = await env.ASSETS_KV.getWithMetadata<{ ct: string; h: string }>(key, 'arrayBuffer');
  if (!hit.value) return null;
  const etag = `"${hit.metadata?.h ?? ''}"`;
  const headers = {
    'content-type': hit.metadata?.ct ?? 'application/octet-stream',
    etag,
    'cache-control': cachePolicy(req, key),
    'x-content-type-options': 'nosniff',
  };
  if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
  return new Response(req.method === 'HEAD' ? null : hit.value, { headers });
}

async function asset(req: Request, env: Env, path: string, base = '/never'): Promise<Response> {
  let key = path === '' || path.endsWith('/') ? `${path}index.html` : path;
  const find = async (k: string) => (await staticAsset(req, env, base, k)) ?? (await kvAsset(req, env, k));
  let res = await find(key);
  if (!res && !hasExt(key)) {
    key = '/index.html';
    res = await find(key);
  }
  return res ?? new Response('Not found', { status: 404 });
}

function injectBase(html: string, base: string): string {
  return html.replace('<head>', `<head><meta name="nes-app-base" content="${base}">`);
}

/** One safe log line for an uncaught Worker error: method, path (no query), error name and message. Long opaque runs (tokens, hashes) are masked. */
export function describeFailure(method: string, path: string, e: unknown): string {
  const name = e instanceof Error ? e.name : typeof e;
  const text = (e instanceof Error ? e.message : String(e)).replace(/[A-Za-z0-9_\-.]{32,}/g, '[masked]').slice(0, 300);
  return `worker-error ${method} ${path.slice(0, 120)} ${name}: ${text}`;
}

export default {
  /** Cron (set the trigger in the dashboard, see USER_STEPS): reconcile the GitHub teams with NES. A no-op while GITHUB_TEAM_SYNC is not "1" or the App is unset. */
  async scheduled(_event: unknown, env: Env): Promise<void> {
    if (env.NES_MAINTENANCE === '1') return;
    if (syncState(env) !== 'ready') return;
    const out = await runTeamSync(env as unknown as GithubSyncEnv);
    console.log(out.ok ? `github-team-sync ${out.state}${out.state === 'ready' ? ` applied=${out.applied} failed=${out.failed}` : ''}` : `github-team-sync failed ${out.error}`);
  },
  async fetch(req: Request, env: Env): Promise<Response> {
    return withSecurityHeaders(await this.handleFetch(req, env));
  },
  async handleFetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    let BASE: string;
    bindRedisEnv(env);
    try { BASE = normalizeAppBase(env.APP_BASE); } catch { return err(500, 'invalid deployment base'); }
    // Write freeze (D1 move): block everything that can read or write D1, including share pages /s/ and /r/ that log visits.
    // Only the health probe answers, so the client sees the server as reachable and keeps its offline queues for later.
    if (env.NES_MAINTENANCE === '1') {
      const probe = url.pathname === `${BASE}/api/health` && (req.method === 'GET' || req.method === 'HEAD');
      if (!probe) {
        const res = err(503, 'maintenance');
        res.headers.set('retry-after', '600');
        return res;
      }
    }
    if (url.pathname === BASE) return Response.redirect(`${url.origin}${BASE}/${url.search}`, 301);
    if (!url.pathname.startsWith(`${BASE}/`)) return new Response('Not found', { status: 404 });
    const path = url.pathname.slice(BASE.length);
    try {
      // A scoped network-only worker prevents the parent production SW owning this partition.
      if (path === '/sw.js' && BASE !== '/never') return new Response(
        `self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));`,
        { headers: { 'content-type': 'application/javascript', 'cache-control': 'no-store' } });
      if (path.startsWith('/api/')) return await api(req, env, path.slice(4));
      if (req.method !== 'GET' && req.method !== 'HEAD') return err(405, 'method');
      // Admin SPA: /never/god and deep links /never/god/<section>/<id>. Relative asset URLs are rewritten to absolute /never/ paths.
      // Flow editor (God-only, read-only case/world viewer): /never/editor, same headers and base rewrite as /god.
      if (path === '/god' || path.startsWith('/god/') || path === '/editor' || path === '/editor/') {
        const res = await asset(req, env, path.startsWith('/editor') || path === '/god/github/editor' ? '/editor.html' : '/god.html', BASE);
        const headers = new Headers(res.headers);
        headers.set('x-robots-tag', 'noindex, nofollow');
        headers.set('x-frame-options', 'DENY');
        headers.set('referrer-policy', 'no-referrer');
        headers.delete('etag');
        if (res.status !== 200) return new Response(res.body, { status: res.status, headers });
        const html = injectBase(await res.text(), BASE).replace(/(src|href)="\.\//g, `$1="${BASE}/`);
        return new Response(req.method === 'HEAD' ? null : html, { status: 200, headers });
      }
      if (path === '/modules.json') return new Response('Not found', { status: 404 }); // admin-only via /api/god/modules
      // Playgrounds (nes-admin-playgrounds-menu): static demo pages under /never/playgrounds/<id>/. Static Assets run with
      // html_handling "none", so map the folder URL (with or without the trailing slash) to its index.html.
      const playground = /^\/playgrounds\/([a-z0-9-]+)\/?$/.exec(path);
      if (playground) {
        if (!path.endsWith('/')) return Response.redirect(`${url.origin}${BASE}${path}/${url.search}`, 301);
        const res = await asset(req, env, `${path}index.html`, BASE);
        const headers = new Headers(res.headers);
        headers.set('x-robots-tag', 'noindex, nofollow');
        return new Response(req.method === 'HEAD' ? null : res.body, { status: res.status, headers });
      }
      // Challenge Room short link /never/c/:code (case-insensitive): serve the app; the client resolves the code
      // into the legacy #/challenge/... route before mounting (share/challengeRoom.ts).
      const challengePage = /^\/c\/([^/]+)\/?$/i.exec(path);
      if (challengePage) {
        const res = await asset(req, env, '/index.html', BASE);
        const headers = new Headers(res.headers);
        headers.set('cache-control', 'no-store');
        headers.set('referrer-policy', 'no-referrer');
        headers.delete('etag');
        if (res.status !== 200) return new Response(res.body, { status: res.status, headers });
        let html = injectBase(await res.text(), BASE).replace('<head>', `<head><base href="${BASE}/">`);
        // nes-challenge-room-all-games: a short link that stands for a /r/ share room keeps that room's OG preview.
        const shareCode = await challengeRoomShareCode(env as unknown as ChallengeRoomEnv, challengePage[1]!);
        if (shareCode) html = await shareLandingHtml(html, shareEnvWithTenantGate(env), req, shareCode, BASE);
        return new Response(req.method === 'HEAD' ? null : html, { status: 200, headers });
      }
      const sharePage = /^\/(?:s|r)\/([A-Za-z0-9]{6,10})(\/og\.png)?$/i.exec(path);
      if (sharePage) {
        const code = sharePage[1]!;
        if (sharePage[2]) return shareOgResponse(shareEnvWithTenantGate(env), code);
        const res = await asset(req, env, '/index.html', BASE);
        const headers = new Headers(res.headers);
        headers.set('cache-control', 'no-store');
        headers.set('referrer-policy', 'no-referrer');
        headers.delete('etag');
        if (res.status !== 200) return new Response(res.body, { status: res.status, headers });
        let html = injectBase(await res.text(), BASE).replace('<head>', `<head><base href="${BASE}/">`);
        html = await shareLandingHtml(html, shareEnvWithTenantGate(env), req, code, BASE);
        return new Response(req.method === 'HEAD' ? null : html, { status: 200, headers });
      }
      const res = await asset(req, env, path, BASE);
      // Playground pages (e.g. /never/playgrounds/kido-ui/index.html) keep their own relative ./assets URLs: no <base href> injection.
      if (path.startsWith('/playgrounds/')) {
        const headers = new Headers(res.headers);
        headers.set('x-robots-tag', 'noindex, nofollow');
        return new Response(req.method === 'HEAD' ? null : res.body, { status: res.status, headers });
      }
      if (res.status === 200 && res.headers.get('content-type')?.includes('text/html')) {
        const headers = new Headers(res.headers); headers.delete('etag');
        if (path === '/callback') {
          // LINE login return (?code=&state=): never cache it, never leak the code in a Referer.
          headers.set('cache-control', 'no-store');
          headers.set('referrer-policy', 'no-referrer');
        }
        return new Response(req.method === 'HEAD' ? null : injectBase(await res.text(), BASE).replace('<head>', `<head><base href="${BASE}/">`), { headers });
      }
      return res;
    } catch (e) {
      console.error(describeFailure(req.method, path, e));
      return err(500, 'internal');
    }
  },
};
