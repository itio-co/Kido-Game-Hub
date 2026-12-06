/**
 * PBAC groups and the GitHub account link (nes-pbac), under /never/api/god/{groups,github}*. Delegated from userAdminApi.
 *   feature:groups       groups panel: catalog, members, my groups, audit, grant, revoke (who may grant what: canManageGroup)
 *   feature:github-link  link / unlink my GitHub account (OAuth, read:user); no token is ever stored
 * Team sync status and "sync now" are for super_god and the password session only. Infra groups are visible to a_god only.
 * Tokens, secrets and full player ids of strangers never appear in a response (audit and member rows carry the id the caller already passes).
 */
import { normalizeAppBase } from '../../lib/deployment';
import { A_GOD_ONLY_DOMAINS, DOMAINS, DOMAIN_REPO, GROUP_IDS, domainOf, godTitles, groupActions, canManageGroup, levelOf, teamSlug, LEVEL_PERMISSION } from '../../lib/groups';
import {
  consumeLinkPending, createLinkPending, getGithubLink, grantGroup, listGroupAudit, listGroupMembers, loadPlayerGroups, removeGithubLink, revokeGroup, setGithubLink, type GroupDb,
} from '../../lib/groupStore';
import { authorizeUrl, exchangeCode, githubLinkConfigured, type GithubLinkEnv } from '../../lib/githubLink';
import { listSyncLog, runTeamSync, syncState, type GithubSyncEnv } from '../../lib/githubSync';
import { canFor, withGroups } from '../../lib/policyStore';
import { atLeast, parseAGodIds, resolveRole, type Principal } from '../../lib/roles';

export interface GroupsEnv extends GithubLinkEnv, Omit<GithubSyncEnv, 'DB'> { DB: GroupDb & { prepare(q: string): { bind(...a: unknown[]): unknown } }; APP_BASE?: string }

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' } });
const fail = (status: number, error: string) => json({ ok: false, error }, status);
const actorLabel = (who: Principal) => (who.via === 'password' ? 'password' : `${who.role}:${who.playerId ?? ''}`);
const STATUS: Record<string, number> = { forbidden: 403, 'admin-needs-super': 403, 'not-registered': 404, 'self-admin': 403 };

async function bodyOf(req: Request): Promise<Record<string, unknown> | null> {
  try { const v = await req.json(); return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null; } catch { return null; }
}

/** Fire the team sync after a grant/link change. A no-op (and no D1 or network) while the flag is OFF or unconfigured. */
async function syncAfterChange(env: GroupsEnv): Promise<void> {
  if (syncState(env) !== 'ready') return;
  try { await runTeamSync(env as unknown as GithubSyncEnv); } catch { /* logged by the sync itself; a grant never fails because GitHub is down */ }
}

export const redirectUriFor = (env: Pick<GroupsEnv, 'APP_BASE'>, reqUrl: string) => new URL(`${normalizeAppBase(env.APP_BASE)}/god/github`, reqUrl).href;

export async function groupsApi(req: Request, env: GroupsEnv, path: string, who0: Principal): Promise<Response | null> {
  const isGroups = path === '/groups' || path.startsWith('/groups/');
  const isGithub = path === '/github' || path.startsWith('/github/');
  if (!isGroups && !isGithub) return null;
  const db = env.DB as unknown as GroupDb;
  const who = await withGroups(env.DB as never, who0);
  const aGods = parseAGodIds(env.NES_A_GOD_IDS);
  const isA = who.role === 'a_god' && who.via === 'token';
  const superish = atLeast(who.role, 'super_god') || who.via === 'password';

  if (isGroups) {
    if (!(await canFor(env.DB as never, who, 'feature:groups'))) return fail(403, 'forbidden');
    if (path === '/groups' && req.method === 'GET') {
      const visible = (group: string) => !A_GOD_ONLY_DOMAINS.includes(group.split(':')[0]) || isA;
      const members = (await listGroupMembers(db)).filter((m) => visible(m.group));
      const audit = (await listGroupAudit(db, 100)).filter((a) => visible(String(a.group)));
      const mine = who.playerId ? await loadPlayerGroups(db, who.playerId, who.role) : { groups: [], githubLinked: false, raw: [] };
      const link = who.playerId ? await getGithubLink(db, who.playerId) : null;
      const catalog = GROUP_IDS.filter(visible).map((id) => ({
        id, domain: domainOf(id), level: levelOf(id), repo: DOMAIN_REPO[domainOf(id)].repo, private: DOMAIN_REPO[domainOf(id)].private,
        team: teamSlug(id), permission: LEVEL_PERMISSION[levelOf(id)], aGodOnly: A_GOD_ONLY_DOMAINS.includes(domainOf(id)),
        actions: groupActions(id), canManage: canManageGroup(who, id).ok,
      }));
      const effective = new Set(mine.groups.map((g) => `${g.id}|${g.scope}`));
      return json({
        ok: true, domains: DOMAINS.filter((d) => !A_GOD_ONLY_DOMAINS.includes(d) || isA), catalog, members, audit,
        mine: mine.raw.filter((g) => visible(g.id)).map((g) => ({ ...g, state: effective.has(`${g.id}|${g.scope}`) ? 'active' : 'pending-link' })),
        titles: godTitles(mine.groups), githubLinked: !!link, githubLogin: link?.login ?? null,
      });
    }
    if ((path === '/groups/grant' || path === '/groups/revoke') && req.method === 'POST') {
      const b = await bodyOf(req);
      if (!b) return fail(400, 'bad-json');
      const input = { playerId: b.playerId, group: b.group, scope: b.scope, reason: b.reason };
      const r = path === '/groups/grant'
        ? await grantGroup(db, who, actorLabel(who), input, async (pid) => {
          try {
            const row = await db.prepare('SELECT playerId, role FROM players WHERE playerId=?').bind(pid).first<{ playerId: string; role: unknown }>();
            return row ? { registered: true, role: resolveRole(row.role, pid, aGods) } : { registered: false, role: 'player' };
          } catch { return { registered: false, role: 'player' }; }
        })
        : await revokeGroup(db, who, actorLabel(who), input);
      if (!r.ok) return fail(STATUS[r.error] ?? 400, r.error);
      if (r.changed) await syncAfterChange(env);
      return json({ ok: true, changed: r.changed, ...('state' in r ? { state: r.state } : {}) });
    }
    return fail(404, 'no-such-endpoint');
  }

  // ---- /github*
  if (path === '/github/sync' && (req.method === 'GET' || req.method === 'POST')) {
    if (!superish) return fail(403, 'forbidden');
    const state = syncState(env);
    if (req.method === 'GET') {
      const dry = state === 'ready' ? await runTeamSync(env as unknown as GithubSyncEnv, { dryRun: true }) : null;
      return json({ ok: true, state, plan: dry && dry.ok ? dry.plan : null, error: dry && !dry.ok ? dry.error : null, log: await listSyncLog(db, 50) });
    }
    const out = await runTeamSync(env as unknown as GithubSyncEnv);
    return json(out.ok ? { ok: true, state: out.state, applied: out.state === 'ready' ? out.applied : 0, failed: out.state === 'ready' ? out.failed : 0 } : { ok: false, error: out.error }, out.ok ? 200 : 502);
  }
  if (!(await canFor(env.DB as never, who, 'feature:github-link'))) return fail(403, 'forbidden');
  if (path === '/github/me' && req.method === 'GET') {
    const link = who.playerId ? await getGithubLink(db, who.playerId) : null;
    return json({ ok: true, configured: githubLinkConfigured(env), linked: !!link, login: link?.login ?? null, linkedAt: link?.linkedAt ?? null, sync: syncState(env), canLink: !!who.playerId });
  }
  if (!who.playerId) return fail(403, 'no-player');
  if (path === '/github/start' && req.method === 'POST') {
    if (!githubLinkConfigured(env)) return fail(503, 'github-not-configured');
    const p = await createLinkPending(db, who.playerId);
    return json({ ok: true, url: await authorizeUrl(env, redirectUriFor(env, req.url), p.state, p.verifier) });
  }
  if (path === '/github/link' && req.method === 'POST') {
    if (!githubLinkConfigured(env)) return fail(503, 'github-not-configured');
    const b = await bodyOf(req);
    if (!b || typeof b.code !== 'string' || typeof b.state !== 'string') return fail(400, 'bad-request');
    const verifier = await consumeLinkPending(db, who.playerId, b.state);
    if (!verifier) return fail(400, 'bad-state');
    const ex = await exchangeCode(env, b.code, redirectUriFor(env, req.url), verifier);
    if (!ex.ok) return fail(ex.error === 'github-failed' ? 502 : 400, ex.error);
    const set = await setGithubLink(db, who.playerId, ex.user.id, ex.user.login);
    if (!set.ok) return fail(set.error === 'github-taken' ? 409 : 400, set.error);
    await syncAfterChange(env);
    return json({ ok: true, login: set.login });
  }
  if (path === '/github/unlink' && req.method === 'POST') {
    const changed = await removeGithubLink(db, who.playerId);
    if (changed) await syncAfterChange(env);
    return json({ ok: true, changed });
  }
  return fail(404, 'no-such-endpoint');
}
