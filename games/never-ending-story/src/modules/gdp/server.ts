/**
 * GDP API under /never/api/god/gdp*. The God shell (godApi) authenticates and delegates here.
 * Every route checks an RBAC action on the server:
 *   gdp:read     list, detail, comments, PR discussion (GitHub, read-only, cached)
 *   gdp:write    create, edit, status, delete anyone's comment
 *   gdp:comment  post a comment, delete your own
 * Super god and the admin password session pass automatically (src/lib/policies.ts).
 */
import type { Principal } from '../../lib/roles';
import { loadPrDiscussion, prLinksFor, gdpNumber, type CacheLike } from './pr';
import { addGdpComment, createGdp, deleteGdpComment, listGdpComments, listGdps, readGdp, setGdpStatus, updateGdp, type GdpDb, type GdpResult } from './store';

/** GDP_GITHUB_TOKEN: optional read-only GitHub token (Worker secret, referenced by name only). The repo is public, so it is not required. */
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

/** Returns null when the path is not a GDP route, so the shell can keep routing. */
export async function gdpApi(req: Request, env: GdpEnv, path: string, who: Principal, can: (action: string) => Promise<boolean>): Promise<Response | null> {
  if (path !== '/gdp' && !path.startsWith('/gdp/')) return null;
  const need = async (action: string) => ((await can(action)) ? null : fail(403, 'forbidden'));
  const actor = gdpActorOf(who);
  const withBody = async (run: (value: unknown) => Promise<GdpResult>) => {
    const b = await body(req);
    return b.ok ? send(await run(b.value)) : fail(400, 'bad-json');
  };

  if (path === '/gdp') {
    if (req.method === 'GET') return (await need('gdp:read')) ?? send(await listGdps(env.DB, new URL(req.url).searchParams));
    if (req.method === 'POST') return (await need('gdp:write')) ?? withBody((v) => createGdp(env.DB, v, actor));
    return fail(405, 'method-not-allowed');
  }
  if (path === '/gdp/pr-links') {
    if (req.method !== 'GET') return fail(405, 'method-not-allowed');
    const blocked = await need('gdp:read');
    if (blocked) return blocked;
    const ids = (new URL(req.url).searchParams.get('ids') ?? '').split(',').filter((x) => gdpNumber(x)).slice(0, 100);
    return json({ ok: true, links: await prLinksFor(ids, prDeps(env)) });
  }
  const one = /^\/gdp\/([^/]+)$/.exec(path);
  if (one) {
    const id = decodeURIComponent(one[1]);
    if (req.method === 'GET') return (await need('gdp:read')) ?? send(await readGdp(env.DB, id));
    if (req.method === 'PUT') return (await need('gdp:write')) ?? withBody((v) => updateGdp(env.DB, id, v, actor));
    return fail(405, 'method-not-allowed');
  }
  const st = /^\/gdp\/([^/]+)\/status$/.exec(path);
  if (st) {
    if (req.method !== 'POST') return fail(405, 'method-not-allowed');
    return (await need('gdp:write')) ?? withBody((v) => setGdpStatus(env.DB, decodeURIComponent(st[1]), v, actor));
  }
  const comments = /^\/gdp\/([^/]+)\/comments$/.exec(path);
  if (comments) {
    const id = decodeURIComponent(comments[1]);
    if (req.method === 'GET') return (await need('gdp:read')) ?? send(await listGdpComments(env.DB, id, actor));
    if (req.method === 'POST') {
      const blocked = (await need('gdp:read')) ?? (await need('gdp:comment'));
      if (blocked) return blocked;
      const name = await displayName(env, who);
      return withBody((v) => addGdpComment(env.DB, id, v, { actor, name }));
    }
    return fail(405, 'method-not-allowed');
  }
  const prc = /^\/gdp\/([^/]+)\/pr-comments$/.exec(path);
  if (prc) {
    if (req.method !== 'GET') return fail(405, 'method-not-allowed');
    const blocked = await need('gdp:read');
    if (blocked) return blocked;
    const id = decodeURIComponent(prc[1]).toUpperCase();
    if (!gdpNumber(id)) return fail(400, 'bad-id');
    return json(await loadPrDiscussion(id, prDeps(env)));
  }
  const oneComment = /^\/gdp\/([^/]+)\/comments\/(\d{1,12})$/.exec(path);
  if (oneComment && req.method === 'DELETE') {
    const moderate = await can('gdp:write');
    if (!moderate) {
      const blocked = await need('gdp:comment');
      if (blocked) return blocked;
    }
    return send(await deleteGdpComment(env.DB, decodeURIComponent(oneComment[1]), Number(oneComment[2]), actor, moderate));
  }
  return fail(404, 'no-such-endpoint');
}
