import { atLeast, checkRoleChange, isPlayerLike, normalizeStoredRole, parseAGodIds, resolveRole, superGodExists, withRoleColumns, type Principal, type Role, type RoleChangeError } from '../../lib/roles';
import { groupsApi, type GroupsEnv } from './groupsApi';
import { ensureLineTables, godLineOverview, godLinePlayer, type LineDb } from '../../lib/lineLink';
import { ensureInviteTables, type InviteEnv } from '../invite/server';
import { adminMerge, listDuplicates, previewMerge } from '../../lib/playerMerge';
import { ACTION_GROUPS, POLICY_ACTIONS, actionsFor as actionsFromPolicies, effectiveMatrix } from '../../lib/policies';
import {
  PLAYER_RANK_ROLES,
  canFor,
  createPolicy,
  createPolicyRole,
  deletePolicy,
  listPolicies,
  listPolicyAudit,
  listPolicyRoles,
  publicPolicy,
  setPolicyEnabled,
  updatePolicy,
  type PolicyInput,
} from '../../lib/policyStore';
import { playerFilterBinds, playerFilterSql, playerOrderSql, playerPageParams } from './playerQuery';
import { eraseStatements, type GamDb } from '../gamification/server';
import { invalidatePlayers } from '../../../worker/redisCache';
import { SERVICE_SCOPES, createServiceAccount, isServiceToken, listServiceAccounts, revokeServiceAccount, rotateServiceAccount, serviceByToken, servicePrincipal, setServiceAccountRole, type ServiceScope } from './serviceAccount';
export { SERVICE_SCOPES, isServiceToken, serviceByToken, servicePrincipal, type ServiceScope };

/**
 * User Management API under /never/api/god/{players,line,roles/audit,service-accounts,bootstrap-super}.
 * The God shell (godApi) authenticates first and delegates matching paths here. Same URLs as before the extract.
 * Token hashes are never selected or returned.
 */
interface Stmt {
  bind(...args: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes?: number } }>;
}
interface UserDb {
  prepare(query: string): Stmt;
  batch(statements: Stmt[]): Promise<{ meta: { changes?: number } }[]>;
}
export interface UserAdminEnv extends Omit<GroupsEnv, 'DB'> { DB: UserDb; NES_A_GOD_IDS?: string }

const ID_RE = /^[A-Za-z0-9-]{8,64}$/;
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (status: number, error: string) => json({ ok: false, error }, status);

const TAG_COLS = ['device_type', 'platform', 'display_mode', 'user_agent', 'autocomplete_used', 'assisted_inputs'];
async function withTags(q: (tags: string) => Promise<{ results: unknown[] }>, alias = ''): Promise<unknown[]> {
  try {
    return (await q(TAG_COLS.map((c) => `, ${alias}${c}`).join(''))).results;
  } catch (e) {
    if (!/no such column/i.test(String((e as Error)?.message ?? e))) throw e;
    return (await q('')).results;
  }
}
async function optionalRows(q: () => Promise<{ results: unknown[] }>): Promise<unknown[]> {
  try {
    return (await q()).results;
  } catch (e) {
    if (!/no such table/i.test(String((e as Error)?.message ?? e))) throw e;
    return [];
  }
}
const safeJson = (s: unknown) => { try { return JSON.parse(String(s ?? 'null')); } catch { return null; } };
const actorOf = (who: Principal) => (who.via === 'password' ? 'password' : (who.playerId ?? 'token'));

async function writeRoleAudit(env: UserAdminEnv, row: { at: number; playerId: string; from: Role; to: Role; actorId: string; via: string; reason: string }): Promise<void> {
  await env.DB.prepare('INSERT INTO god_role_audit (at, player_id, from_role, to_role, actor_id, via, reason) VALUES (?,?,?,?,?,?,?)')
    .bind(row.at, row.playerId, row.from, row.to, row.actorId, row.via, row.reason).run();
}

async function listRoleAudit(env: UserAdminEnv, url: URL): Promise<Response> {
  const { page } = playerPageParams(url);
  const rawLimit = Number(url.searchParams.get('limit') ?? url.searchParams.get('pageSize'));
  const pageSize = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(100, Math.floor(rawLimit)) : 20;
  const total = Number((await env.DB.prepare('SELECT count(*) AS n FROM god_role_audit').first<{ n: number }>())?.n ?? 0);
  const offset = (page - 1) * pageSize;
  const { results } = await env.DB.prepare('SELECT id, at, player_id, from_role, to_role, actor_id, via, reason FROM god_role_audit ORDER BY at DESC, id DESC LIMIT ? OFFSET ?').bind(pageSize, offset).all();
  return json({ ok: true, grants: results, total, page, pageSize });
}

async function ensureOriginColumns(env: UserAdminEnv): Promise<void> {
  await ensureInviteTables(env.DB as InviteEnv['DB']);
  await ensureLineTables(env.DB as unknown as LineDb);
}

async function playerList(env: UserAdminEnv, url: URL): Promise<Response> {
  await ensureOriginColumns(env);

  const { q, page, pageSize, filter, sort } = playerPageParams(url);
  const like = `%${q.replace(/[%_]/g, '')}%`;
  const where = `(?='' OR p.nickname LIKE ? OR p.playerId LIKE ?)${playerFilterSql(filter)}`;
  const extra = playerFilterBinds(filter);
  const totalRow = await env.DB.prepare(`SELECT count(*) AS n FROM players p WHERE ${where}`).bind(q, like, like, ...extra).first<{ n: number }>();
  const total = Number(totalRow?.n ?? 0);
  const offset = (page - 1) * pageSize;
  const { results } = await withRoleColumns(env.DB, () => env.DB.prepare(
    `SELECT p.playerId, p.nickname, p.created_at, p.last_seen, (p.token_hash IS NOT NULL) AS registered, p.role, p.role_updated_at,
       p.referred_by_player_id, p.referred_by_invite_code, p.referred_by_share_code, p.referred_at,
       inv.nickname AS invited_by_nickname,
       EXISTS(SELECT 1 FROM player_line_links l WHERE l.playerId=p.playerId) AS line_linked,
       (SELECT count(*) FROM runs r WHERE r.playerId=p.playerId) AS runs,
       (SELECT max(score) FROM runs r WHERE r.playerId=p.playerId) AS best,
       (SELECT group_concat(e.eventId || ':' || e.status) FROM player_events e WHERE e.playerId=p.playerId) AS events,
       EXISTS(SELECT 1 FROM player_state s WHERE s.playerId=p.playerId) AS hasState,
       EXISTS(SELECT 1 FROM player_home h WHERE h.playerId=p.playerId) AS hasHome,
       EXISTS(SELECT 1 FROM player_line_links l WHERE l.playerId=p.playerId) AS line_linked
     FROM players p LEFT JOIN players inv ON inv.playerId = p.referred_by_player_id
     WHERE ${where} ORDER BY ${playerOrderSql(sort)} LIMIT ? OFFSET ?`,
  ).bind(q, like, like, ...extra, pageSize, offset).all());
  const aGods = parseAGodIds(env.NES_A_GOD_IDS);
  return json({ ok: true, players: results.map((p) => ({ ...p, role: resolveRole(p.role, String(p.playerId), aGods) })), total, page, pageSize, filter, sort });
}

const ROLE_STATUS: Record<RoleChangeError, number> = {
  'bad-role': 400,
  'not-allowed': 403,
  'password-required': 403,
  'self-change': 403,
  'not-registered': 409,
  'confirm-required': 409,
  'last-super-god': 409,
  'a-god-only': 403,
  'a-god-locked': 403,
};

async function superGodCount(env: UserAdminEnv): Promise<number> {
  const row = await withRoleColumns(env.DB, () => env.DB.prepare("SELECT count(*) AS n FROM players WHERE role='super_god'").first<{ n: number }>());
  return Number(row?.n ?? 0);
}

/** POST /players/:id/role {role, confirmSuperGod?}. Policy lives in src/lib/roles.ts. */
async function setRole(req: Request, env: UserAdminEnv, who: Principal, id: string, body?: { role?: unknown; confirmSuperGod?: unknown }): Promise<Response> {
  if (!body) {
    try { body = (await req.json()) as { role?: unknown; confirmSuperGod?: unknown }; } catch { return fail(400, 'bad-json'); }
  }
  const row = await withRoleColumns(env.DB, () => env.DB.prepare('SELECT role, (token_hash IS NOT NULL) AS registered FROM players WHERE playerId=?').bind(id).first<{ role: unknown; registered: number }>());
  if (!row) return fail(404, 'not-found');
  const current = normalizeStoredRole(row.role);
  const aGods = parseAGodIds(env.NES_A_GOD_IDS);
  const exists = await superGodExists(env.DB);
  const count = await superGodCount(env);
  const verdict = checkRoleChange({
    actor: who,
    target: { playerId: id, role: resolveRole(row.role, id, aGods), registered: !!row.registered },
    next: body.role,
    confirmSuperGod: body.confirmSuperGod === true,
    superGodExists: exists,
    superGodCount: count,
    aGodConfigured: aGods.size > 0,
  });
  if (!verdict.ok) return fail(ROLE_STATUS[verdict.error], verdict.error);
  if (!verdict.changed) return json({ ok: true, playerId: id, role: current, changed: false });
  const now = Date.now();
  const actorId = actorOf(who);
  const reason = verdict.bootstrap ? 'bootstrap' : (current === 'player' && verdict.next === 'beta_player') ? 'promote' : (current === 'beta_player' && verdict.next === 'player') ? 'demote' : (atLeast(verdict.next, current) && verdict.next !== current && current !== 'super_god' ? 'promote' : 'demote');
  const res = verdict.bootstrap
    ? await env.DB.prepare('UPDATE players SET role=?, role_updated_at=?, role_updated_by=? WHERE playerId=? AND role=? AND NOT EXISTS (SELECT 1 FROM players WHERE role=?)')
      .bind(verdict.next, now, actorId, id, current, 'super_god').run()
    : await env.DB.prepare('UPDATE players SET role=?, role_updated_at=?, role_updated_by=? WHERE playerId=? AND role=?')
      .bind(verdict.next, now, actorId, id, current).run();
  if (!res.meta.changes) return fail(409, 'conflict');
  await writeRoleAudit(env, { at: now, playerId: id, from: current, to: verdict.next, actorId, via: who.via, reason });
  return json({ ok: true, playerId: id, role: verdict.next, previous: current, changed: true, role_updated_at: now, bootstrap: !!verdict.bootstrap });
}

function summarizeState(doc: unknown): Record<string, unknown> | null {
  const data = (doc as { data?: unknown })?.data ?? doc;
  const save = (data as Record<string, unknown>)?.['nesg.player.v1'] as Record<string, Record<string, unknown>> | undefined;
  if (!save) return null;
  const flow = save.flow ?? {};
  return {
    onboardingComplete: save.player?.onboardingComplete === true,
    prologueSeen: save.player?.prologueSeen === true,
    textSize: save.player?.textSize ?? null,
    difficulty: flow.difficulty ?? null,
    evidence: Array.isArray(flow.evidence) ? flow.evidence.length : 0,
    solved: flow.solved === true,
    caseDone: flow.caseDone === true,
    levels: flow.levels ?? null,
    solvedCaseIds: (save.knowledge as Record<string, unknown> | undefined)?.solvedCaseIds ?? [],
    keys: Object.keys(data as object).length,
  };
}

async function playerDetail(env: UserAdminEnv, id: string): Promise<Response> {
  await ensureOriginColumns(env);

  const found = await withRoleColumns(env.DB, () => env.DB.prepare(
    `SELECT p.playerId, p.nickname, p.created_at, p.last_seen, (p.token_hash IS NOT NULL) AS registered, p.role, p.role_updated_at, p.role_updated_by,
            p.referred_by_player_id, p.referred_by_invite_code, p.referred_by_share_code, p.referred_at,
            inv.nickname AS invited_by_nickname,
            EXISTS(SELECT 1 FROM player_line_links l WHERE l.playerId=p.playerId) AS line_linked
       FROM players p LEFT JOIN players inv ON inv.playerId = p.referred_by_player_id
      WHERE p.playerId=?`,
  ).bind(id).first());
  if (!found) return fail(404, 'not-found');
  const player = { ...found, role: resolveRole(found.role, id, parseAGodIds(env.NES_A_GOD_IDS)) };
  const runs = await withTags((tags) => env.DB.prepare(`SELECT sessionId, game, difficulty, score, timeMs, verified, integrity_ok, version, ts${tags} FROM runs WHERE playerId=? ORDER BY ts DESC LIMIT 100`).bind(id).all());
  const wins = await optionalRows(() => env.DB.prepare(
    `SELECT id, game, difficulty, score, created_at ts, device_type, platform, display_mode, user_agent, autocomplete_used, assisted_inputs
     FROM win_reports WHERE playerId=? ORDER BY created_at DESC, id DESC LIMIT 100`).bind(id).all());
  const events = (await env.DB.prepare('SELECT eventId, status, progress_json, started_at, completed_at, updated_at FROM player_events WHERE playerId=?').bind(id).all<Record<string, unknown>>()).results
    .map((e) => ({ ...e, progress: safeJson(e.progress_json), progress_json: undefined }));
  const st = await env.DB.prepare('SELECT schema_version, state_json, rev, updated_at FROM player_state WHERE playerId=?').bind(id).first<Record<string, unknown>>();
  const home = await env.DB.prepare('SELECT schema_version, room_json, rev, updated_at FROM player_home WHERE playerId=?').bind(id).first<Record<string, unknown>>();
  const line = await godLinePlayer({ DB: env.DB as unknown as LineDb }, id);
  return json({
    ok: true, player, runs, wins, events, line,
    state: st ? { rev: st.rev, updated_at: st.updated_at, bytes: String(st.state_json).length, summary: summarizeState(safeJson(st.state_json)) } : null,
    home: home ? { rev: home.rev, updated_at: home.updated_at, bytes: String(home.room_json).length, data: safeJson(home.room_json) } : null,
  });
}

async function serviceAccountsApi(req: Request, env: UserAdminEnv, path: string, who: Principal): Promise<Response | null> {
  const send = (r: { status: number; body: Record<string, unknown> }) => json(r.body, r.status);
  if (path === '/service-accounts' && req.method === 'GET') {
    const accounts = await listServiceAccounts(env.DB);
    const policies = await listPolicies(env.DB);
    const roles = (await listPolicyRoles(env.DB)).filter((r) => !(PLAYER_RANK_ROLES as readonly string[]).includes(r.id));
    const decorated = accounts.map((a) => ({
      ...a,
      actions: actionsFromPolicies(servicePrincipal({ name: String(a.name), role: a.role == null ? null : String(a.role) }), policies),
    }));
    return json({ ok: true, accounts: decorated, roles });
  }
  if (path === '/service-accounts' && req.method === 'POST') {
    let input: unknown = null;
    try { input = await req.json(); } catch { return fail(400, 'bad-json'); }
    return send(await createServiceAccount(env.DB, input, actorOf(who)));
  }
  const m = /^\/service-accounts\/(sa_[A-Za-z0-9_-]{6,40})\/(rotate|revoke|role)$/.exec(path);
  if (m && req.method === 'POST') {
    if (m[2] === 'rotate') return send(await rotateServiceAccount(env.DB, m[1]));
    if (m[2] === 'revoke') return send(await revokeServiceAccount(env.DB, m[1]));
    let input: unknown = null;
    try { input = await req.json(); } catch { return fail(400, 'bad-json'); }
    return send(await setServiceAccountRole(env.DB, m[1], input));
  }
  return null;
}


async function unlessCan(env: UserAdminEnv, who: Principal, action: string): Promise<Response | null> {
  return (await canFor(env.DB, who, action)) ? null : fail(403, 'forbidden');
}

const POLICY_ID_RE = /^pol_[A-Za-z0-9_-]{2,40}$/;

async function policiesApi(req: Request, env: UserAdminEnv, path: string, who: Principal): Promise<Response | null> {
  if (!(path === '/policies' || path.startsWith('/policies/') || path === '/policy-roles')) return null;
  const blocked = await unlessCan(env, who, 'rbac:manage');
  if (blocked) return blocked;
  const actorId = actorOf(who);
  if (path === '/policies' && req.method === 'GET') {
    const policies = await listPolicies(env.DB);
    const roles = await listPolicyRoles(env.DB);
    return json({
      ok: true,
      policies: policies.map(publicPolicy),
      catalog: POLICY_ACTIONS,
      groups: ACTION_GROUPS,
      roles,
      matrix: effectiveMatrix(policies, roles.map((r) => r.id)),
    });
  }
  if (path === '/policies' && req.method === 'POST') {
    let input: PolicyInput = {};
    try { input = (await req.json()) as PolicyInput; } catch { return fail(400, 'bad-json'); }
    const out = await createPolicy(env.DB, input, actorId, who.via);
    if (!out.ok) return fail(400, out.error);
    return json({ ok: true, policy: publicPolicy(out.policy) }, 201);
  }
  if (path === '/policy-roles' && req.method === 'POST') {
    let input: { id?: unknown; name?: unknown } = {};
    try { input = (await req.json()) as { id?: unknown; name?: unknown }; } catch { return fail(400, 'bad-json'); }
    const out = await createPolicyRole(env.DB, input);
    if (!out.ok) return fail(out.status ?? 400, out.error);
    return json({ ok: true, role: out.role }, 201);
  }
  if (path === '/policies/audit' && req.method === 'GET') {
    const url = new URL(req.url);
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? 50) || 50));
    const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1);
    const { rows, total } = await listPolicyAudit(env.DB, limit, (page - 1) * limit);
    return json({ ok: true, audit: rows, total, page, pageSize: limit });
  }
  const one = /^\/policies\/(pol_[A-Za-z0-9_-]{2,40})$/.exec(path);
  const verb = /^\/policies\/(pol_[A-Za-z0-9_-]{2,40})\/(disable|enable)$/.exec(path);
  if (verb && req.method === 'POST') {
    if (!POLICY_ID_RE.test(verb[1])) return fail(400, 'bad-id');
    const out = await setPolicyEnabled(env.DB, verb[1], verb[2] === 'enable', actorId, who.via);
    if (!out.ok) return fail(out.status ?? 400, out.error);
    return json({ ok: true, policy: publicPolicy(out.policy) });
  }
  if (one && req.method === 'PUT') {
    if (!POLICY_ID_RE.test(one[1])) return fail(400, 'bad-id');
    let input: PolicyInput = {};
    try { input = (await req.json()) as PolicyInput; } catch { return fail(400, 'bad-json'); }
    const out = await updatePolicy(env.DB, one[1], input, actorId, who.via);
    if (!out.ok) return fail(out.status ?? 400, out.error);
    return json({ ok: true, policy: publicPolicy(out.policy) });
  }
  if (one && req.method === 'DELETE') {
    if (!POLICY_ID_RE.test(one[1])) return fail(400, 'bad-id');
    const out = await deletePolicy(env.DB, one[1], actorId, who.via);
    if (!out.ok) return fail(out.status ?? 400, out.error);
    return json({ ok: true });
  }
  return path.startsWith('/policies') || path === '/policy-roles' ? fail(404, 'no-such-endpoint') : null;
}

/** Returns a Response for User Management routes, or null so the God shell can try the next handler. */
export async function userAdminApi(req: Request, env: UserAdminEnv, path: string, who: Principal): Promise<Response | null> {
  const policies = await policiesApi(req, env, path, who);
  if (policies) return policies;
  const groups = await groupsApi(req, env as unknown as GroupsEnv, path, who);
  if (groups) return groups;
  let rolePath = /^\/players\/([^/]+)\/role$/.exec(path);
  if (rolePath && req.method === 'POST') {
    const id = decodeURIComponent(rolePath[1]);
    if (!ID_RE.test(id)) return fail(400, 'bad-id');
    let body: { role?: unknown; confirmSuperGod?: unknown };
    try { body = (await req.json()) as { role?: unknown; confirmSuperGod?: unknown }; } catch { return fail(400, 'bad-json'); }
    const row = await withRoleColumns(env.DB, () => env.DB.prepare('SELECT role FROM players WHERE playerId=?').bind(id).first<{ role: unknown }>());
    if (!row) return fail(404, 'not-found');
    const current = resolveRole(row.role, id, parseAGodIds(env.NES_A_GOD_IDS));
    const betaToggle = isPlayerLike(current) && (body.role === 'player' || body.role === 'beta_player');
    if (betaToggle) {
      if (!atLeast(who.role, 'god')) return fail(403, 'not-allowed');
    } else {
      const blocked = await unlessCan(env, who, 'users:set_role');
      if (blocked) return blocked;
    }
    return setRole(req, env, who, id, body);
  }
  if (path === '/bootstrap-super' && req.method === 'POST') {
    if (!who.playerId) return fail(403, 'not-allowed');
    return setRole(req, env, who, who.playerId, { role: 'super_god' });
  }
  if (path === '/roles/audit' && req.method === 'GET') {
    const blocked = await unlessCan(env, who, 'audit:read');
    if (blocked) return blocked;
    return listRoleAudit(env, new URL(req.url));
  }
  if (path === '/service-accounts' || path.startsWith('/service-accounts/')) {
    const blocked = await unlessCan(env, who, 'accounts:manage');
    if (blocked) return blocked;
    const sa = await serviceAccountsApi(req, env, path, who);
    if (sa) return sa;
  }
  if (path === '/players' && req.method === 'GET') {
    const blocked = await unlessCan(env, who, 'users:read');
    if (blocked) return blocked;
    return playerList(env, new URL(req.url));
  }
  if (path === '/player-merge/duplicates' && req.method === 'GET') {
    const blocked = await unlessCan(env, who, 'users:merge');
    if (blocked) return blocked;
    return json({ ok: true, ...(await listDuplicates({ DB: env.DB as unknown as LineDb })) });
  }
  if (path === '/player-merge/preview' && req.method === 'GET') {
    const blocked = await unlessCan(env, who, 'users:merge');
    if (blocked) return blocked;
    const q = new URL(req.url).searchParams;
    const r = await previewMerge({ DB: env.DB as unknown as LineDb }, q.get('primary') ?? '', q.get('source') ?? '');
    return r.ok ? json({ ok: true, ...r.preview }) : fail(r.status, r.error);
  }
  if (path === '/player-merge' && req.method === 'POST') {
    const blocked = await unlessCan(env, who, 'users:merge');
    if (blocked) return blocked;
    let body: Record<string, unknown> = {};
    try { body = (await req.json()) as Record<string, unknown>; } catch { return fail(400, 'bad-json'); }
    const r = await adminMerge({ DB: env.DB as unknown as LineDb }, { role: who.role, via: who.via, playerId: who.playerId }, {
      primary: String(body.primary ?? ''), source: String(body.source ?? ''), confirm: body.confirm === true, nickname: String(body.nickname ?? ''), reason: String(body.reason ?? ''),
    });
    return r.ok ? json({ ok: true, mergeId: r.mergeId, noop: r.noop, primaryId: r.primaryId, sourceId: r.sourceId }) : fail(r.status, r.error);
  }
  if (path === '/line' && req.method === 'GET') {
    const blocked = await unlessCan(env, who, 'users:read');
    if (blocked) return blocked;
    return json({ ok: true, ...(await godLineOverview({ DB: env.DB as unknown as LineDb })) });
  }
  const m = /^\/players\/([^/]+)$/.exec(path);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (!ID_RE.test(id)) return fail(400, 'bad-id');
    if (req.method === 'GET') {
      const blocked = await unlessCan(env, who, 'users:read');
      if (blocked) return blocked;
      return playerDetail(env, id);
    }
    if (req.method === 'PATCH') {
      const blocked = await unlessCan(env, who, 'users:rename');
      if (blocked) return blocked;
      let nick = '';
      try { nick = String(((await req.json()) as { nickname?: unknown }).nickname ?? ''); } catch { /* empty */ }
      nick = nick.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 24);
      if (!nick) return fail(400, 'bad-nickname');
      const r = await env.DB.prepare('UPDATE players SET nickname=? WHERE playerId=?').bind(nick, id).run();
      if (!r.meta.changes) return fail(404, 'not-found');
      return json({ ok: true, nickname: nick });
    }
    if (req.method === 'DELETE') {
      const blocked = await unlessCan(env, who, 'users:delete');
      if (blocked) return blocked;
      // 1.1.1: gamification evidence goes first under an 'erase-player' gam_audit row (the append-only triggers
      // allow deletes only then; the audit row stays). Empty before migration 015a.
      const gam = (await eraseStatements(env.DB as unknown as GamDb, id, who, Date.now())) as unknown as Stmt[];
      const legacy = ['runs', 'player_state', 'player_events', 'player_home', 'players'].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE playerId=?`).bind(id));
      const res = await env.DB.batch([...gam, ...legacy]);
      // Redis cache (nes-redis-d1-cache): the deleted player's cached state/home must not be served any more.
      await invalidatePlayers(id);
      return json({ ok: true, deleted: res.slice(gam.length).map((r) => r.meta.changes) });
    }
  }
  return null;
}
