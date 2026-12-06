/**
 * GDP API under /never/api/god/gdp*. The God shell (godApi) authenticates and delegates here.
 * Every route checks an RBAC action on the server, per GDP (nes-pbac): the resource is {kind, id, tags}.
 *   gdp:read         list (rows filtered per kind), detail, comments, PR discussion (GitHub, read-only, cached)
 *   gdp:edit         create, edit the text            (gdp:write is the legacy alias of edit + status + moderate)
 *   gdp:status       change the status
 *   gdp:moderate     delete anyone's comment
 *   gdp:comment      post a comment, delete your own
 *   gdp:secret_read  see the <!-- secret:start --> blocks of a body (else "[secret redacted]")
 * A GDP the caller may not read is a 404 (no existence leak); a readable one they may not change is a 403.
 * Super god and the admin password session pass automatically, except INFRA GDPs, which only an a_god token reaches (src/lib/policies.ts).
 */
import type { Principal } from '../../lib/roles';
import type { PolicyResource } from '../../lib/policies';
import { loadPrDiscussion, prLinksFor, gdpNumber, type CacheLike } from './pr';
import { GDP_KINDS, GDP_ID_RE, GDP_LEGACY_ID_RE, canonicalGdpId, gdpKindOf, type GdpKind } from './ids';
import { addGdpComment, createGdp, createTarget, deleteGdpComment, gdpResource, gdpResourceOf, listGdpComments, listGdps, readGdp, redactSecrets, resolveGdpId, setGdpStatus, updateGdp, type Gdp, type GdpDb, type GdpResource, type GdpResult } from './store';

/** Synchronous RBAC check for one caller (policies and groups already loaded). resource null = "could they do this somewhere?". */
export type GdpCheck = (action: string, resource?: PolicyResource) => boolean;

/** GDP_GITHUB_TOKEN: read-only GitHub token (Worker secret, referenced by name only). Only the game repo is public; event/feature/infra PR discussions need it. */
export interface GdpEnv { DB: GdpDb; GDP_GITHUB_TOKEN?: string }

const prDeps = (env: GdpEnv) => ({
  cache: ((globalThis as { caches?: { default?: CacheLike } }).caches?.default ?? null) as CacheLike | null,
  token: env.GDP_GITHUB_TOKEN?.trim() || null,
});

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' } });
const fail = (status: number, error: string) => json({ ok: false, error }, status);
const send = (r: GdpResult) => json(r.body, r.status);

/** Audit actor: role plus player id (stored only; responses expose the role part). */
export const gdpActorOf = (who: Principal) => {
  if (who.via === 'password') return 'password';
  if (who.serviceName) return `service:${who.serviceName}`;
  return `${who.role}:${who.playerId ?? ''}`;
};

async function body(req: Request): Promise<{ ok: true; value: unknown } | { ok: false }> {
  try { return { ok: true, value: await req.json() }; } catch { return { ok: false }; }
}

async function displayName(env: GdpEnv, who: Principal): Promise<string> {
  if (who.serviceName) return who.serviceName.trim() || 'system';
  if (who.via === 'password' || !who.playerId) return 'Super God';
  try {
    const row = await env.DB.prepare('SELECT nickname FROM players WHERE playerId=?').bind(who.playerId).first<{ nickname: string }>();
    return row?.nickname?.trim() || who.role;
  } catch { return who.role; }
}

const kindProbe = (kind: GdpKind): GdpResource => ({ kind, id: null, legacyId: null, tags: [] });
/** What the caller may do per kind (an unscoped probe: scoped GODs show per row instead). */
const kindAccess = (check: GdpCheck, kind: GdpKind) => {
  const r = kindProbe(kind);
  return { read: check('gdp:read', r), create: check('gdp:edit', r), edit: check('gdp:edit', r), status: check('gdp:status', r), moderate: check('gdp:moderate', r), comment: check('gdp:comment', r), secret: check('gdp:secret_read', r) };
};
const rowAccess = (check: GdpCheck, r: GdpResource) => ({ edit: check('gdp:edit', r), status: check('gdp:status', r), moderate: check('gdp:moderate', r), comment: check('gdp:comment', r), secret: check('gdp:secret_read', r) });

/** Returns null when the path is not a GDP route, so the shell can keep routing. */
export async function gdpApi(req: Request, env: GdpEnv, path: string, who: Principal, check: GdpCheck): Promise<Response | null> {
  if (path !== '/gdp' && !path.startsWith('/gdp/')) return null;
  const actor = gdpActorOf(who);
  const withBody = async (run: (value: unknown) => Promise<GdpResult>) => {
    const b = await body(req);
    return b.ok ? send(await run(b.value)) : fail(400, 'bad-json');
  };
  /**
   * Resolve a typed id (GAME-0001 or the legacy GDP-0002) and gate it. Returns the stored id + resource, or a ready Response:
   * 403 when the caller has no gdp:read anywhere, 404 when the GDP is missing or not readable by them, 403 when `action` is denied on it.
   */
  const gate = async (typed: string, action: string | null): Promise<{ id: string; res: GdpResource } | Response> => {
    if (!check('gdp:read', null)) return fail(403, 'forbidden');
    if (!GDP_ID_RE.test(typed) && !GDP_LEGACY_ID_RE.test(typed)) return fail(404, 'not-found');
    const res = await gdpResource(env.DB, typed);
    if (!res || !res.id || !check('gdp:read', res)) return fail(404, 'not-found');
    if (action && !check(action, res)) return fail(403, 'forbidden');
    return { id: res.id, res };
  };

  if (path === '/gdp') {
    if (req.method === 'GET') {
      if (!check('gdp:read', null)) return fail(403, 'forbidden');
      const r = await listGdps(env.DB, new URL(req.url).searchParams, { read: (res) => check('gdp:read', res) });
      if (r.status !== 200) return send(r);
      const rows = (r.body.gdps as Gdp[]).map((g) => ({ ...g, access: rowAccess(check, gdpResourceOf(g)) }));
      const access = Object.fromEntries(GDP_KINDS.map((k) => [k, kindAccess(check, k)]));
      return json({ ...r.body, gdps: rows, access });
    }
    if (req.method === 'POST') {
      const b = await body(req);
      if (!b.ok) return fail(400, 'bad-json');
      const target = createTarget(b.value);
      if (!target) return fail(400, 'bad-kind');
      if (!check('gdp:edit', { kind: target.kind, id: target.id, tags: [] })) return fail(403, 'forbidden');
      const r = await createGdp(env.DB, b.value, actor);
      if (r.status === 201 && !check('gdp:secret_read', kindProbe(target.kind)) && r.body.gdp) {
        const g = r.body.gdp as Gdp;
        g.body = redactSecrets(g.body ?? '');
      }
      return send(r);
    }
    return fail(405, 'method-not-allowed');
  }
  if (path === '/gdp/pr-links') {
    if (req.method !== 'GET') return fail(405, 'method-not-allowed');
    if (!check('gdp:read', null)) return fail(403, 'forbidden');
    const asked = (new URL(req.url).searchParams.get('ids') ?? '').split(',').filter((x) => gdpNumber(x)).slice(0, 100);
    // Only ids the caller can read: one list query, filtered per row.
    const list = await listGdps(env.DB, new URLSearchParams(), { read: (res) => check('gdp:read', res) });
    const seen = new Set<string>();
    for (const g of (list.body.gdps as Gdp[] | undefined) ?? []) { seen.add(g.id); if (g.legacyId) seen.add(g.legacyId); }
    return json({ ok: true, links: await prLinksFor(asked.filter((id) => seen.has(id)), prDeps(env)) });
  }
  const one = /^\/gdp\/([^/]+)$/.exec(path);
  if (one) {
    const typed = decodeURIComponent(one[1]);
    if (req.method === 'GET') {
      const g = await gate(typed, null);
      if (g instanceof Response) return g;
      const r = await readGdp(env.DB, g.id, { secrets: check('gdp:secret_read', g.res) });
      return r.status === 200 ? json({ ...r.body, access: rowAccess(check, g.res) }) : send(r);
    }
    if (req.method === 'PUT') {
      const g = await gate(typed, 'gdp:edit');
      return g instanceof Response ? g : withBody((v) => updateGdp(env.DB, g.id, v, actor, Date.now(), { secrets: check('gdp:secret_read', g.res) }));
    }
    return fail(405, 'method-not-allowed');
  }
  const st = /^\/gdp\/([^/]+)\/status$/.exec(path);
  if (st) {
    if (req.method !== 'POST') return fail(405, 'method-not-allowed');
    const g = await gate(decodeURIComponent(st[1]), 'gdp:status');
    return g instanceof Response ? g : withBody((v) => setGdpStatus(env.DB, g.id, v, actor));
  }
  const comments = /^\/gdp\/([^/]+)\/comments$/.exec(path);
  if (comments) {
    const typed = decodeURIComponent(comments[1]);
    if (req.method === 'GET') {
      const g = await gate(typed, null);
      return g instanceof Response ? g : send(await listGdpComments(env.DB, g.id, actor));
    }
    if (req.method === 'POST') {
      const g = await gate(typed, 'gdp:comment');
      if (g instanceof Response) return g;
      const name = await displayName(env, who);
      return withBody((v) => addGdpComment(env.DB, g.id, v, { actor, name }));
    }
    return fail(405, 'method-not-allowed');
  }
  const prc = /^\/gdp\/([^/]+)\/pr-comments$/.exec(path);
  if (prc) {
    if (req.method !== 'GET') return fail(405, 'method-not-allowed');
    const typed = decodeURIComponent(prc[1]).toUpperCase();
    if (!gdpNumber(typed)) return fail(400, 'bad-id');
    // The PR may exist before the GDP is in D1: gate on the kind then.
    const canonical = canonicalGdpId(typed) ?? typed;
    const known = await resolveGdpId(env.DB, typed);
    if (known) {
      const g = await gate(known, null);
      if (g instanceof Response) return g;
    } else {
      const kind = gdpKindOf(canonical);
      if (!check('gdp:read', null)) return fail(403, 'forbidden');
      if (!kind || !check('gdp:read', { kind, id: canonical, tags: [] })) return fail(404, 'not-found');
    }
    return json(await loadPrDiscussion(known ?? canonical, prDeps(env)));
  }
  const oneComment = /^\/gdp\/([^/]+)\/comments\/(\d{1,12})$/.exec(path);
  if (oneComment && req.method === 'DELETE') {
    const g = await gate(decodeURIComponent(oneComment[1]), null);
    if (g instanceof Response) return g;
    const moderate = check('gdp:moderate', g.res);
    if (!moderate && !check('gdp:comment', g.res)) return fail(403, 'forbidden');
    return send(await deleteGdpComment(env.DB, g.id, Number(oneComment[2]), actor, moderate));
  }
  return fail(404, 'no-such-endpoint');
}
