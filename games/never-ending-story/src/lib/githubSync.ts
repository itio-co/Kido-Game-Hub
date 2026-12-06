/**
 * NES -> GitHub team sync (nes-pbac). One way: NES D1 is the source of truth, GitHub teams follow.
 * Teams are `<domain>-read|write|admin` in the org (12 for game/event/feature/infra); each team's repo permission is set once by hand
 * (read=triage, write=push, admin=maintain on the domain repo). A player is put in the team of the HIGHEST group level they hold per domain.
 * Needs an org GitHub App. Names only, never values:
 *   GITHUB_APP_ID               Worker var     the App's id
 *   GITHUB_APP_PRIVATE_KEY      Worker secret  the App's private key PEM (PKCS#1 "RSA PRIVATE KEY" or PKCS#8 both work)
 *   GITHUB_ORG                  Worker var     optional, default itio-co
 *   GITHUB_TEAM_SYNC            Worker var     "1" turns the sync ON. Unset or anything else = OFF (the default)
 *   GITHUB_SYNC_ENFORCE         Worker var     optional "1": also remove team members NES does not know (default: only NES-linked accounts are removed)
 * Unset, partly set or the flag OFF = a safe no-op that reports why. Failures are logged to github_sync_log and never throw to a caller.
 */
import { A_GOD_ONLY_DOMAINS, GITHUB_ORG, GROUP_IDS, LEVELS, domainOf, levelOf, teamSlug, type GroupId } from './groups';
import { ensureGroupTables, type GroupDb } from './groupStore';
import { parseAGodIds, resolveRole } from './roles';

export interface GithubSyncEnv {
  DB: GroupDb;
  GITHUB_APP_ID?: string;
  GITHUB_APP_PRIVATE_KEY?: string;
  GITHUB_ORG?: string;
  GITHUB_TEAM_SYNC?: string;
  GITHUB_SYNC_ENFORCE?: string;
  NES_A_GOD_IDS?: string;
}
export type SyncState = 'off' | 'not-configured' | 'ready';
export function syncState(env: Pick<GithubSyncEnv, 'GITHUB_APP_ID' | 'GITHUB_APP_PRIVATE_KEY' | 'GITHUB_TEAM_SYNC'>): SyncState {
  if (env.GITHUB_TEAM_SYNC?.trim() !== '1') return 'off';
  return env.GITHUB_APP_ID?.trim() && env.GITHUB_APP_PRIVATE_KEY?.trim() ? 'ready' : 'not-configured';
}

// ---- App JWT (RS256 over WebCrypto)
const der = (tag: number, body: Uint8Array): Uint8Array => {
  const n = body.length;
  const len = n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
  return Uint8Array.from([tag, ...len, ...body]);
};
const cat = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((p) => [...p]));
/** PKCS#1 RSAPrivateKey -> PKCS#8 PrivateKeyInfo (WebCrypto only imports PKCS#8). */
export function pkcs1ToPkcs8(pkcs1: Uint8Array): Uint8Array {
  const algo = der(0x30, Uint8Array.from([0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00]));
  return der(0x30, cat(Uint8Array.from([0x02, 0x01, 0x00]), algo, der(0x04, pkcs1)));
}
export function pemToPkcs8(pem: string): Uint8Array | null {
  const text = pem.replace(/\\n/g, '\n');
  const m = /-----BEGIN (RSA PRIVATE KEY|PRIVATE KEY)-----([\s\S]+?)-----END \1-----/.exec(text);
  if (!m) return null;
  try {
    const raw = Uint8Array.from(atob(m[2].replace(/\s+/g, '')), (c) => c.charCodeAt(0));
    return m[1] === 'RSA PRIVATE KEY' ? pkcs1ToPkcs8(raw) : raw;
  } catch { return null; }
}
const b64url = (b: Uint8Array | string) => btoa(typeof b === 'string' ? b : String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function appJwt(appId: string, pem: string, nowMs: number = Date.now()): Promise<string | null> {
  const pkcs8 = pemToPkcs8(pem);
  if (!pkcs8) return null;
  const key = await crypto.subtle.importKey('pkcs8', pkcs8 as unknown as BufferSource, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']).catch(() => null);
  if (!key) return null;
  const iat = Math.floor(nowMs / 1000) - 60;
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iat, exp: iat + 600, iss: appId }));
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

// ---- pure planning
export type Desired = Map<string, Set<string>>; // team slug -> lower-case logins
export type TeamPlan = { add: { team: string; login: string }[]; remove: { team: string; login: string }[]; missingTeams: string[] };

/** Diff desired vs current. `current` null = the team does not exist. Removal: NES-linked accounts always, unknown accounts only when `enforce`. */
export function planTeamSync(desired: Desired, current: Map<string, Set<string> | null>, knownLogins: ReadonlySet<string>, enforce: boolean): TeamPlan {
  const plan: TeamPlan = { add: [], remove: [], missingTeams: [] };
  for (const slug of GROUP_IDS.map(teamSlug)) {
    const cur = current.get(slug);
    if (cur === undefined) continue;
    if (cur === null) { plan.missingTeams.push(slug); continue; }
    const want = desired.get(slug) ?? new Set<string>();
    for (const login of [...want].sort()) if (!cur.has(login)) plan.add.push({ team: slug, login });
    for (const login of [...cur].sort()) if (!want.has(login) && (enforce || knownLogins.has(login))) plan.remove.push({ team: slug, login });
  }
  return plan;
}

/** Desired team membership from D1: the highest level per (player, domain), only for linked, god-or-higher players (infra: a_god only). */
export async function desiredTeams(env: GithubSyncEnv): Promise<{ desired: Desired; known: Set<string> }> {
  await ensureGroupTables(env.DB);
  const links = (await env.DB.prepare('SELECT player_id, login FROM player_github_links').all<{ player_id: string; login: string }>()).results ?? [];
  const loginOf = new Map(links.map((l) => [l.player_id, l.login.toLowerCase()]));
  const rows = (await env.DB.prepare('SELECT DISTINCT player_id, group_id FROM player_groups').all<{ player_id: string; group_id: string }>()).results ?? [];
  const aGods = parseAGodIds(env.NES_A_GOD_IDS);
  const roles = new Map<string, string>();
  try {
    for (const r of (await env.DB.prepare('SELECT playerId, role FROM players').all<{ playerId: string; role: unknown }>()).results ?? []) roles.set(r.playerId, resolveRole(r.role, r.playerId, aGods));
  } catch { /* no role column yet: nobody is a god, nobody is synced */ }
  const best = new Map<string, GroupId>(); // `${player}|${domain}` -> highest group
  for (const r of rows) {
    const g = r.group_id as GroupId;
    if (!GROUP_IDS.includes(g) || !loginOf.has(r.player_id)) continue;
    const role = roles.get(r.player_id) ?? (aGods.has(r.player_id) ? 'a_god' : 'player');
    if (role === 'player') continue;
    if (A_GOD_ONLY_DOMAINS.includes(domainOf(g)) && role !== 'a_god') continue;
    const k = `${r.player_id}|${domainOf(g)}`;
    const cur = best.get(k);
    if (!cur || LEVELS.indexOf(levelOf(g)) > LEVELS.indexOf(levelOf(cur))) best.set(k, g);
  }
  const desired: Desired = new Map();
  for (const [k, g] of best) {
    const slug = teamSlug(g);
    const set = desired.get(slug) ?? new Set<string>();
    set.add(loginOf.get(k.split('|')[0])!);
    desired.set(slug, set);
  }
  return { desired, known: new Set(loginOf.values()) };
}

// ---- GitHub calls
type Fetch = typeof fetch;
const gh = (path: string, token: string, f: Fetch, init: RequestInit = {}) =>
  f(`https://api.github.com${path}`, { ...init, headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}`, 'user-agent': 'nes-game-worker', 'x-github-api-version': '2022-11-28', ...(init.body ? { 'content-type': 'application/json' } : {}) }, signal: AbortSignal.timeout(8000) });

async function installationToken(env: GithubSyncEnv, f: Fetch, org: string): Promise<string | null> {
  const jwt = await appJwt(env.GITHUB_APP_ID!.trim(), env.GITHUB_APP_PRIVATE_KEY!, Date.now());
  if (!jwt) return null;
  const inst = await gh(`/orgs/${org}/installation`, jwt, f);
  if (!inst.ok) return null;
  const id = ((await inst.json().catch(() => null)) as { id?: unknown } | null)?.id;
  if (typeof id !== 'number') return null;
  const tok = await gh(`/app/installations/${id}/access_tokens`, jwt, f, { method: 'POST' });
  const t = tok.ok ? ((await tok.json().catch(() => null)) as { token?: unknown } | null)?.token : null;
  return typeof t === 'string' ? t : null;
}

async function teamMembers(org: string, slug: string, token: string, f: Fetch): Promise<Set<string> | null> {
  const out = new Set<string>();
  for (let page = 1; page <= 5; page++) {
    const r = await gh(`/orgs/${org}/teams/${slug}/members?per_page=100&page=${page}`, token, f);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`github-${r.status}`);
    const list = (await r.json().catch(() => [])) as { login?: unknown }[];
    for (const m of list) if (typeof m.login === 'string') out.add(m.login.toLowerCase());
    if (list.length < 100) break;
  }
  return out;
}

export type SyncResult =
  | { ok: true; state: 'off' | 'not-configured'; plan: null }
  | { ok: true; state: 'ready'; dryRun: boolean; plan: TeamPlan; applied: number; failed: number }
  | { ok: false; error: 'auth-failed' | 'github-failed' };

/** Compare NES with the GitHub teams and (unless dryRun) apply the difference. Safe to call any time: a no-op while the flag is OFF or unconfigured. */
export async function runTeamSync(env: GithubSyncEnv, opts: { dryRun?: boolean; f?: Fetch; nowMs?: number } = {}): Promise<SyncResult> {
  const state = syncState(env);
  if (state !== 'ready') return { ok: true, state, plan: null };
  const f = opts.f ?? fetch;
  const org = env.GITHUB_ORG?.trim() || GITHUB_ORG;
  const at = opts.nowMs ?? Date.now();
  try {
    const token = await installationToken(env, f, org);
    if (!token) return { ok: false, error: 'auth-failed' };
    const { desired, known } = await desiredTeams(env);
    const current = new Map<string, Set<string> | null>();
    for (const g of GROUP_IDS) current.set(teamSlug(g), await teamMembers(org, teamSlug(g), token, f));
    const plan = planTeamSync(desired, current, known, env.GITHUB_SYNC_ENFORCE?.trim() === '1');
    let applied = 0, failed = 0;
    if (!opts.dryRun) {
      const log = (team: string, login: string, action: string, ok: boolean, note: string) =>
        env.DB.prepare('INSERT INTO github_sync_log (at, team, login, action, ok, note) VALUES (?,?,?,?,?,?)').bind(at, team, login, action, ok ? 1 : 0, note).run().catch(() => undefined);
      for (const { team, login } of plan.add) {
        const r = await gh(`/orgs/${org}/teams/${team}/memberships/${encodeURIComponent(login)}`, token, f, { method: 'PUT', body: JSON.stringify({ role: 'member' }) }).catch(() => null);
        if (r?.ok) applied++; else failed++;
        await log(team, login, 'add', !!r?.ok, r ? `http ${r.status}` : 'network');
      }
      for (const { team, login } of plan.remove) {
        const r = await gh(`/orgs/${org}/teams/${team}/memberships/${encodeURIComponent(login)}`, token, f, { method: 'DELETE' }).catch(() => null);
        if (r?.ok || r?.status === 404) applied++; else failed++;
        await log(team, login, 'remove', !!(r?.ok || r?.status === 404), r ? `http ${r.status}` : 'network');
      }
      for (const team of plan.missingTeams) await log(team, '', 'team-missing', false, 'create the team (see USER_STEPS)');
    }
    return { ok: true, state: 'ready', dryRun: !!opts.dryRun, plan, applied, failed };
  } catch {
    return { ok: false, error: 'github-failed' };
  }
}

export async function listSyncLog(db: GroupDb, limit = 50): Promise<Record<string, unknown>[]> {
  await ensureGroupTables(db);
  const { results } = await db.prepare('SELECT at, team, login, action, ok, note FROM github_sync_log ORDER BY at DESC, id DESC LIMIT ?').bind(Math.min(Math.max(limit, 1), 200)).all();
  return (results ?? []).map((r) => ({ at: Number(r.at) || 0, team: r.team, login: r.login, action: r.action, ok: Number(r.ok) === 1, note: r.note }));
}
