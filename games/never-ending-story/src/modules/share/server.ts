/**
 * Worker handlers for share links, visit/play/finish conversions, the session board,
 * OG images, and the god-admin tree list.
 */
import { newShareCode, newRoomCode, normalizeShareCode, normalizeRoomCode, normalizeAnyCode, ROOM_RE } from './codes';
import { isCrawlerUa } from './crawlers';
import { displayShareName, parseShareSetting, type ShareSettingV1, type ShareStats } from './contract';
import { shareBoard } from './board';
import { OG_HEIGHT, OG_WIDTH, ogDescription, ogTitle, renderOgPng, type OgInput } from './og';

type ShareStmt = {
  bind(...a: unknown[]): ShareStmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
};
type ShareDb = { prepare(q: string): ShareStmt };

export type TenantShareGate = {
  checkMember(playerId: string | null, tenantId: string): Promise<boolean>;
  memberNicknames(tenantId: string): Promise<Map<string, string>>;
  onTenantShareCreated?(tenantId: string, playerId: string, shareCode: string, roomCode: string | null): Promise<void>;
};

export type ShareEnv = {
  DB: ShareDb;
  ASSETS_KV?: unknown;
  APP_BASE?: string;
  GOD_ADMIN_PASSWORD?: string;
  STREAK_TOKEN_KEY?: string;
  tenantGate?: TenantShareGate;
};

const json = (data: unknown, status = 200, extra?: HeadersInit) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });
const err = (status: number, error: string) => json({ ok: false, error }, status);

const ID_RE = /^[A-Za-z0-9-]{8,64}$/;
const NONCE_MS = 10 * 60_000;
const CREATE_PER_HOUR = 10;
const DEPTH_CAP = 32;

async function sha256Hex(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function bearer(req: Request): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '');
  return m ? m[1] : null;
}

async function playerFromToken(env: ShareEnv, req: Request): Promise<string | null> {
  const token = bearer(req);
  if (!token) return null;
  const h = await sha256Hex(token);
  const row = await env.DB.prepare('SELECT playerId FROM players WHERE token_hash=?').bind(h).first<{ playerId: string }>();
  if (row?.playerId) return row.playerId;
  const extra = await env.DB.prepare('SELECT playerId FROM player_tokens WHERE token_hash=?').bind(h).first<{ playerId: string }>().catch(() => null);
  return extra?.playerId ?? null;
}

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const t = await req.text();
    if (!t) return {};
    return JSON.parse(t) as Record<string, unknown>;
  } catch { return {}; }
}

type ShareRow = {
  code: string;
  player_id: string;
  session_id: string;
  parent_share_code: string | null;
  root_share_code: string;
  depth: number;
  module: string;
  module_version: string;
  setting_json: string;
  stats_json: string;
  created_at: number;
  room_code: string | null;
  visibility?: string | null;
  tenant_id?: string | null;
};

async function requireTenantShareAccess(env: ShareEnv, req: Request, row: ShareRow): Promise<{ ok: true; pid: string | null } | { ok: false }> {
  if (row.visibility !== 'tenant' || !row.tenant_id) {
    return { ok: true, pid: await playerFromToken(env, req) };
  }
  if (!env.tenantGate) return { ok: false };
  const pid = await playerFromToken(env, req);
  if (!pid) return { ok: false };
  const allowed = await env.tenantGate.checkMember(pid, row.tenant_id);
  return allowed ? { ok: true, pid } : { ok: false };
}

async function loadShare(env: ShareEnv, raw: string): Promise<ShareRow | null> {
  const room = normalizeRoomCode(raw);
  if (room) {
    const byRoom = await env.DB.prepare('SELECT * FROM shares WHERE room_code=?').bind(room).first<ShareRow>();
    if (byRoom) return byRoom;
  }
  const share = normalizeShareCode(raw);
  if (share) return env.DB.prepare('SELECT * FROM shares WHERE code=?').bind(share).first<ShareRow>();
  return null;
}

async function allocRoomCode(env: ShareEnv): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const room = newRoomCode();
    const clash = await env.DB.prepare('SELECT 1 FROM shares WHERE room_code=?').bind(room).first();
    if (!clash) return room;
  }
  return newRoomCode();
}

async function ensureRoomCode(env: ShareEnv, row: ShareRow): Promise<string> {
  if (row.room_code && ROOM_RE.test(row.room_code)) return row.room_code;
  const room = await allocRoomCode(env);
  await env.DB.prepare("UPDATE shares SET room_code=? WHERE code=? AND (room_code IS NULL OR room_code='')").bind(room, row.code).run();
  const fresh = await env.DB.prepare('SELECT room_code FROM shares WHERE code=?').bind(row.code).first<{ room_code: string | null }>();
  row.room_code = fresh?.room_code ?? room;
  return row.room_code;
}

function statsOf(row: ShareRow): ShareStats {
  try { return JSON.parse(row.stats_json) as ShareStats; } catch { return { score: 0, timeMs: 0 }; }
}

function settingOf(row: ShareRow): ShareSettingV1 | null {
  try { return parseShareSetting(JSON.parse(row.setting_json)); } catch { return null; }
}

async function publicShare(env: ShareEnv, row: ShareRow, visitNonce?: string) {
  const player = await env.DB.prepare('SELECT nickname, share_hide_name FROM players WHERE playerId=?').bind(row.player_id).first<{ nickname: string | null; share_hide_name: number | null }>();
  const setting = settingOf(row);
  const roomCode = await ensureRoomCode(env, row);
  return {
    ok: true,
    code: row.code,
    roomCode,
    root: row.root_share_code,
    depth: row.depth,
    name: displayShareName(player?.nickname, player?.share_hide_name),
    setting,
    stats: statsOf(row),
    createdAt: row.created_at,
    ...(visitNonce ? { visitNonce } : {}),
  };
}

async function issueNonce(env: ShareEnv, code: string, now: number): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const nonce = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare('INSERT INTO share_nonces (nonce, code, exp) VALUES (?,?,?)').bind(nonce, code, now + NONCE_MS).run();
  return nonce;
}

async function consumeNonce(env: ShareEnv, nonce: string, code: string, now: number): Promise<boolean> {
  const row = await env.DB.prepare('SELECT code, exp FROM share_nonces WHERE nonce=?').bind(nonce).first<{ code: string; exp: number }>();
  if (!row || row.code !== code || row.exp < now) return false;
  await env.DB.prepare('DELETE FROM share_nonces WHERE nonce=?').bind(nonce).run();
  return true;
}

async function createShare(req: Request, env: ShareEnv): Promise<Response> {
  const pid = await playerFromToken(env, req);
  if (!pid) return err(401, 'unauthorized');
  const b = await body(req);
  const sessionId = String(b.sessionId ?? '');
  if (!ID_RE.test(sessionId)) return err(400, 'bad sessionId');
  const setting = parseShareSetting(b.setting);
  if (!setting) return err(400, 'bad setting');

  const now = Date.now();
  const hourAgo = now - 3_600_000;
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM shares WHERE player_id=? AND created_at>?').bind(pid, hourAgo).first<{ n: number }>();
  if ((n?.n ?? 0) >= CREATE_PER_HOUR) return err(429, 'rate limit');

  const run = await env.DB.prepare(
    'SELECT sessionId, playerId, score, timeMs, game, difficulty, seed, verified FROM runs WHERE sessionId=? AND verified=1',
  ).bind(sessionId).first<{ sessionId: string; playerId: string; score: number; timeMs: number; game: string; difficulty: string; seed: number; verified: number }>();
  if (!run) return err(404, 'run not found');
  if (run.playerId !== pid) return err(403, 'not your run');

  let parent: ShareRow | null = null;
  const parentCode = typeof b.parentCode === 'string' ? normalizeAnyCode(b.parentCode) : null;
  if (parentCode) {
    parent = await loadShare(env, parentCode);
    if (!parent) return err(400, 'bad parent');
    if (parent.depth >= DEPTH_CAP) return err(400, 'depth cap');
  }

  let visibility: 'link' | 'public' | 'tenant' = b.visibility === 'public' ? 'public' : b.visibility === 'tenant' ? 'tenant' : 'link';
  let tenantId: string | null = typeof b.tenantId === 'string' && b.tenantId.trim() ? b.tenantId.trim() : null;
  if (parent?.visibility === 'tenant' && parent.tenant_id) {
    visibility = 'tenant';
    tenantId = parent.tenant_id;
  }
  if (visibility === 'tenant') {
    if (!tenantId || !env.tenantGate || !(await env.tenantGate.checkMember(pid, tenantId))) {
      return err(404, 'not found');
    }
  } else {
    tenantId = null;
  }

  const stats: ShareStats = { score: run.score, timeMs: run.timeMs };
  if (b.stats && typeof b.stats === 'object') {
    const s = b.stats as Record<string, unknown>;
    if (typeof s.wpm === 'number') stats.wpm = s.wpm;
    if (typeof s.accuracy === 'number') stats.accuracy = s.accuracy;
    if (typeof s.combo === 'number') stats.combo = s.combo;
    if (typeof s.mistakes === 'number') stats.mistakes = s.mistakes;
  }

  let code = newShareCode();
  for (let i = 0; i < 5; i++) {
    const clash = await env.DB.prepare('SELECT 1 FROM shares WHERE code=?').bind(code).first();
    if (!clash) break;
    code = newShareCode();
  }
  const roomCode = await allocRoomCode(env);
  const root = parent ? parent.root_share_code : code;
  const depth = parent ? parent.depth + 1 : 0;
  try {
    if (visibility === 'tenant' && tenantId) {
      await env.DB.prepare(
        `INSERT INTO shares (code, player_id, session_id, parent_share_code, root_share_code, depth, module, module_version, setting_json, stats_json, created_at, room_code, visibility, tenant_id)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).bind(code, pid, sessionId, parent?.code ?? null, root, depth, setting.module, setting.moduleVersion, JSON.stringify(setting), JSON.stringify(stats), now, roomCode, visibility, tenantId).run();
      await env.tenantGate?.onTenantShareCreated?.(tenantId, pid, code, roomCode);
    } else {
      await env.DB.prepare(
        `INSERT INTO shares (code, player_id, session_id, parent_share_code, root_share_code, depth, module, module_version, setting_json, stats_json, created_at, room_code)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).bind(code, pid, sessionId, parent?.code ?? null, root, depth, setting.module, setting.moduleVersion, JSON.stringify(setting), JSON.stringify(stats), now, roomCode).run();
    }
  } catch {
    return err(409, 'code clash');
  }
  return json({ ok: true, code, roomCode, urlPath: `/r/${roomCode}`, sharePath: `/s/${code}`, root, depth, visibility, ...(tenantId ? { tenantId } : {}) });
}

async function getShare(req: Request, env: ShareEnv, code: string): Promise<Response> {
  const row = await loadShare(env, code);
  if (!row) return err(404, 'not found');
  const gate = await requireTenantShareAccess(env, req, row);
  if (!gate.ok) return err(404, 'not found');
  const nonce = isCrawlerUa(req.headers.get('user-agent')) ? undefined : await issueNonce(env, code, Date.now());
  return json(await publicShare(env, row, nonce));
}

async function visitShare(req: Request, env: ShareEnv, code: string): Promise<Response> {
  if (isCrawlerUa(req.headers.get('user-agent'))) return json({ ok: true, counted: false, reason: 'crawler' });
  const row = await loadShare(env, code);
  if (!row) return err(404, 'not found');
  const gate = await requireTenantShareAccess(env, req, row);
  if (!gate.ok) return err(404, 'not found');
  const b = await body(req);
  const now = Date.now();
  if (!(await consumeNonce(env, String(b.nonce ?? ''), code, now))) return err(400, 'bad nonce');
  const pid = await playerFromToken(env, req);
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || '';
  const ipHash = ip ? await sha256Hex(ip) : null;
  const shareCode = row.code;
  await env.DB.prepare(
    'INSERT INTO share_visits (share_code, player_id, ip_hash, user_agent, created_at) VALUES (?,?,?,?,?)',
  ).bind(shareCode, pid, ipHash, String(req.headers.get('user-agent') ?? '').slice(0, 200), now).run();
  await env.DB.prepare(
    'INSERT INTO share_conversions (share_code, player_id, kind, session_id, created_at) VALUES (?,?,?,?,?)',
  ).bind(shareCode, pid, 'visit', null, now).run();
  if (pid) await maybeFirstTouch(env, pid, shareCode);
  return json({ ok: true, counted: true });
}

async function maybeFirstTouch(env: ShareEnv, playerId: string, code: string): Promise<void> {
  await env.DB.prepare(
    "UPDATE players SET referred_by_share_code=? WHERE playerId=? AND (referred_by_share_code IS NULL OR referred_by_share_code='')",
  ).bind(code, playerId).run();
}

async function playShare(req: Request, env: ShareEnv, code: string): Promise<Response> {
  const row = await loadShare(env, code);
  if (!row) return err(404, 'not found');
  const gate = await requireTenantShareAccess(env, req, row);
  if (!gate.ok) return err(404, 'not found');
  const pid = gate.pid;
  const now = Date.now();
  const shareCode = row.code;
  await env.DB.prepare(
    'INSERT INTO share_conversions (share_code, player_id, kind, session_id, created_at) VALUES (?,?,?,?,?)',
  ).bind(shareCode, pid, 'play', null, now).run();
  if (pid) {
    await maybeFirstTouch(env, pid, shareCode);
    const p = await env.DB.prepare('SELECT created_at FROM players WHERE playerId=?').bind(pid).first<{ created_at: number }>();
    if (p && now - p.created_at < 10 * 60_000) {
      await env.DB.prepare(
        'INSERT INTO share_conversions (share_code, player_id, kind, session_id, created_at) VALUES (?,?,?,?,?)',
      ).bind(shareCode, pid, 'new_player', null, now).run();
    }
  }
  return json({ ok: true });
}

async function finishShare(req: Request, env: ShareEnv, code: string): Promise<Response> {
  const row = await loadShare(env, code);
  if (!row) return err(404, 'not found');
  const gate = await requireTenantShareAccess(env, req, row);
  if (!gate.ok) return err(404, 'not found');
  const pid = gate.pid;
  if (!pid) return err(401, 'unauthorized');
  const b = await body(req);
  const sessionId = String(b.sessionId ?? '');
  if (!ID_RE.test(sessionId)) return err(400, 'bad sessionId');
  const run = await env.DB.prepare('SELECT playerId, verified FROM runs WHERE sessionId=? AND verified=1').bind(sessionId).first<{ playerId: string; verified: number }>();
  if (!run || run.playerId !== pid) return err(404, 'run not found');
  await env.DB.prepare(
    'INSERT INTO share_conversions (share_code, player_id, kind, session_id, created_at) VALUES (?,?,?,?,?)',
  ).bind(row.code, pid, 'finish', sessionId, Date.now()).run();
  return json({ ok: true });
}

async function getBoard(req: Request, env: ShareEnv, code: string): Promise<Response> {
  const row = await loadShare(env, code);
  if (!row) return err(404, 'not found');
  const gate = await requireTenantShareAccess(env, req, row);
  if (!gate.ok) return err(404, 'not found');
  const memberNicks = row.visibility === 'tenant' && row.tenant_id && env.tenantGate
    ? await env.tenantGate.memberNicknames(row.tenant_id)
    : undefined;
  const board = await shareBoard(env.DB, row.code, gate.pid, memberNicks);
  if (!board) return err(404, 'not found');
  return json({ ok: true, ...board });
}

export function ogInputFrom(name: string, hide: boolean, stats: ShareStats, setting: ShareSettingV1): OgInput {
  return { name, hideName: hide, stats, setting };
}

export async function shareOgResponse(env: ShareEnv, code: string): Promise<Response> {
  const row = await loadShare(env, code);
  if (!row) return new Response('Not found', { status: 404 });
  if (row.visibility === 'tenant') return new Response('Not found', { status: 404 });
  const setting = settingOf(row);
  if (!setting) return new Response('Not found', { status: 404 });
  const player = await env.DB.prepare('SELECT nickname, share_hide_name FROM players WHERE playerId=?').bind(row.player_id).first<{ nickname: string | null; share_hide_name: number | null }>();
  const png = await renderOgPng({
    name: player?.nickname ?? '',
    hideName: !!player?.share_hide_name,
    stats: statsOf(row),
    setting,
  });
  const body = new Uint8Array(png);
  return new Response(body, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=3600', 'x-content-type-options': 'nosniff' } });
}

export async function shareLandingHtml(baseHtml: string, env: ShareEnv, req: Request, code: string, base: string): Promise<string> {
  const row = await loadShare(env, code);
  if (!row) return baseHtml;
  // Tenant-scoped rooms never leak org name, player name, or stats in landing HTML (FEATURE-0005 §6.2).
  if (row.visibility === 'tenant') return baseHtml;
  const setting = settingOf(row);
  if (!setting) return baseHtml;
  const player = await env.DB.prepare('SELECT nickname, share_hide_name FROM players WHERE playerId=?').bind(row.player_id).first<{ nickname: string | null; share_hide_name: number | null }>();
  const input = { name: player?.nickname ?? '', hideName: !!player?.share_hide_name, stats: statsOf(row), setting };
  const origin = new URL(req.url).origin;
  const room = await ensureRoomCode(env, row);
  const img = `${origin}${base}/r/${room}/og.png`;
  const page = `${origin}${base}/r/${room}`;
  const title = ogTitle(input);
  const desc = ogDescription(input);
  const tags = [
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:image" content="${esc(img)}">`,
    `<meta property="og:image:width" content="${OG_WIDTH}">`,
    `<meta property="og:image:height" content="${OG_HEIGHT}">`,
    `<meta property="og:image:type" content="image/png">`,
    `<meta property="og:image:alt" content="${esc(desc)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:url" content="${esc(page)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(desc)}">`,
    `<meta name="twitter:image" content="${esc(img)}">`,
    `<title>${esc(title)}</title>`,
  ].join('');
  const stripped = baseHtml.replace(/<meta[^>]*(?:property|name)=["'](?:og|twitter):[^"']+["'][^>]*>\s*/gi, '');
  return stripped.replace('<head>', `<head>${tags}`);
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

/** Public + authenticated share API under /api/share/* and /api/shares. */
export async function shareApi(req: Request, env: ShareEnv, path: string): Promise<Response | null> {
  if (path === '/shares' && req.method === 'POST') return createShare(req, env);

  let m = /^\/share\/([A-Za-z0-9]{6,10})(?:\/(visit|play|finish|board|og\.png))?$/.exec(path)
    ?? /^\/shares\/([A-Za-z0-9]{6,10})(?:\/(visit|play|finish|board|og\.png))?$/.exec(path)
    ?? /^\/room\/([A-Za-z0-9]{6})(?:\/(visit|play|finish|board|og\.png))?$/.exec(path);
  if (!m) return null;
  const code = normalizeAnyCode(m[1]);
  if (!code) return err(400, 'bad code');
  const rest = m[2] ?? '';
  if (!rest && req.method === 'GET') return getShare(req, env, code);
  if (rest === 'board' && req.method === 'GET') return getBoard(req, env, code);
  if (rest === 'visit' && req.method === 'POST') return visitShare(req, env, code);
  if (rest === 'play' && req.method === 'POST') return playShare(req, env, code);
  if (rest === 'finish' && req.method === 'POST') return finishShare(req, env, code);
  if (rest === 'og.png' && req.method === 'GET') return shareOgResponse(env, code);
  return err(405, 'method');
}

export async function applySharePrefs(env: ShareEnv, playerId: string, hideName: boolean): Promise<void> {
  await env.DB.prepare('UPDATE players SET share_hide_name=? WHERE playerId=?').bind(hideName ? 1 : 0, playerId).run();
}

export async function readSharePrefs(env: ShareEnv, playerId: string): Promise<{ hideName: boolean; referredBy: string | null }> {
  const row = await env.DB.prepare('SELECT share_hide_name, referred_by_share_code FROM players WHERE playerId=?')
    .bind(playerId).first<{ share_hide_name: number | null; referred_by_share_code: string | null }>();
  return { hideName: !!row?.share_hide_name, referredBy: row?.referred_by_share_code ?? null };
}

/** Resolve a challenge / share link to its canonical code and owner, or null if it is not a real share. */
export async function findShareReferrer(env: ShareEnv, raw: unknown): Promise<{ code: string; ownerPlayerId: string } | null> {
  const code = typeof raw === 'string' ? normalizeAnyCode(raw) : null;
  if (!code) return null;
  const share = await loadShare(env, code);
  if (!share) return null;
  return { code: share.code, ownerPlayerId: share.player_id };
}

export async function setReferredByOnRegister(env: ShareEnv, playerId: string, raw: unknown): Promise<void> {
  const code = typeof raw === 'string' ? normalizeAnyCode(raw) : null;
  if (!code) return;
  const share = await loadShare(env, code);
  if (!share) return;
  await maybeFirstTouch(env, playerId, share.code);
}

/** Indented referral tree for god admin (super_god). */
export async function shareGodApi(req: Request, env: ShareEnv, path: string): Promise<Response | null> {
  if (path === '/shares' && req.method === 'GET') {
    const u = new URL(req.url);
    const q = (u.searchParams.get('q') ?? '').trim();
    const root = u.searchParams.get('root');
    if (root) {
      const code = normalizeAnyCode(root);
      if (!code) return err(400, 'bad code');
      return json({ ok: true, ...(await treeList(env, code)) });
    }
    const like = q ? `%${q.replace(/[%_]/g, '')}%` : null;
    const { results } = like
      ? await env.DB.prepare(
          `SELECT s.code, s.room_code, s.player_id, s.module, s.depth, s.root_share_code, s.created_at, p.nickname, p.share_hide_name
           FROM shares s LEFT JOIN players p ON p.playerId=s.player_id
           WHERE s.code LIKE ? OR IFNULL(s.room_code,'') LIKE ? OR s.player_id LIKE ? OR IFNULL(p.nickname,'') LIKE ?
           ORDER BY s.created_at DESC LIMIT 100`,
        ).bind(like, like, like, like).all()
      : await env.DB.prepare(
          `SELECT s.code, s.room_code, s.player_id, s.module, s.depth, s.root_share_code, s.created_at, p.nickname, p.share_hide_name
           FROM shares s LEFT JOIN players p ON p.playerId=s.player_id
           WHERE s.depth=0 ORDER BY s.created_at DESC LIMIT 50`,
        ).all();
    const rows = (results ?? []).map((r: Record<string, unknown>) => ({
      ...r,
      roomCode: r.room_code ?? null,
      name: displayShareName(r.nickname as string, r.share_hide_name as number),
    }));
    return json({ ok: true, rows });
  }
  const m = /^\/shares\/([A-Za-z0-9]{6,10})$/.exec(path);
  if (m && req.method === 'GET') {
    const code = normalizeAnyCode(m[1]);
    if (!code) return err(400, 'bad code');
    const tree = await treeList(env, code);
    if (!tree) return err(404, 'not found');
    return json({ ok: true, ...tree });
  }
  return null;
}

async function treeList(env: ShareEnv, code: string) {
  const rootRow = await loadShare(env, code);
  if (!rootRow) return null;
  const root = rootRow.root_share_code;
  const { results } = await env.DB.prepare(
    `SELECT s.code, s.room_code, s.player_id, s.module, s.depth, s.parent_share_code, s.root_share_code, s.created_at, s.stats_json,
            p.nickname, p.share_hide_name
     FROM shares s LEFT JOIN players p ON p.playerId=s.player_id
     WHERE s.root_share_code=? ORDER BY s.depth ASC, s.created_at ASC`,
  ).bind(root).all<Record<string, unknown>>();
  const counts = await env.DB.prepare(
    `SELECT c.share_code AS code, c.kind AS kind, COUNT(*) AS n
     FROM share_conversions c JOIN shares s ON s.code=c.share_code
     WHERE s.root_share_code=? GROUP BY c.share_code, c.kind`,
  ).bind(root).all<{ code: string; kind: string; n: number }>();
  const tally = new Map<string, Record<string, number>>();
  for (const r of counts.results ?? []) {
    const cur = tally.get(r.code) ?? {};
    cur[r.kind] = r.n;
    tally.set(r.code, cur);
  }
  const nodes = (results ?? []).map((r: Record<string, unknown>) => {
    const stats = (() => { try { return JSON.parse(String(r.stats_json)); } catch { return {}; } })();
    const t = tally.get(String(r.code)) ?? {};
    return {
      code: r.code,
      roomCode: r.room_code ?? null,
      parent: r.parent_share_code,
      depth: r.depth,
      module: r.module,
      name: displayShareName(r.nickname as string, r.share_hide_name as number),
      score: (stats as { score?: number }).score ?? 0,
      visits: t.visit ?? 0,
      plays: t.play ?? 0,
      finishes: t.finish ?? 0,
      newPlayers: t.new_player ?? 0,
      createdAt: r.created_at,
    };
  });
  const totals = nodes.reduce((a: { shares: number; visits: number; plays: number; newPlayers: number }, n: { visits: number; plays: number; newPlayers: number }) => ({
    shares: a.shares + 1, visits: a.visits + n.visits, plays: a.plays + n.plays, newPlayers: a.newPlayers + n.newPlayers,
  }), { shares: 0, visits: 0, plays: 0, newPlayers: 0 });
  return { root, nodes, totals };
}
