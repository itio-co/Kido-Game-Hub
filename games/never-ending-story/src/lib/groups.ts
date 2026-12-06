/**
 * Domain groups (nes-pbac). Four domains, one per repo; three levels, one per GitHub team permission. game/event/feature are the
 * GDP repos; infra is NOT a GDP repo (no INFRA GDPs): its groups exist only to give a_god accounts GitHub team access to nes-infra.
 *
 *   game    -> itio-co/nes-gdp-game    (public)
 *   event   -> itio-co/nes-gdp-event   (private, may hold secrets)
 *   feature -> itio-co/nes-gdp-feature (private)
 *   infra   -> itio-co/nes-infra       (private infra repo, not GDPs; ONLY a_god may hold or grant infra groups, team sync only)
 *
 *   <domain>:read   triage  gdp:read, gdp:comment
 *   <domain>:write  push    + gdp:edit, gdp:status         (scoped => "GOD of X", unscoped => domain writer)
 *   <domain>:admin  maintain + gdp:moderate, release:run   (= "X GOD"; event also gdp:secret_read)
 *
 * Pure rules shared by the Worker and the God UI. D1 access lives in groupStore.ts. A group never replaces
 * `players.role`: it needs role >= god. write/admin need a linked GitHub account to be effective (pending-link until then).
 */

export const DOMAINS = ['game', 'event', 'feature', 'infra'] as const;
/** Domains only an a_god may hold or grant (no seed policy, no default access for any other tier). */
export const A_GOD_ONLY_DOMAINS: readonly string[] = ['infra'];
export type Domain = (typeof DOMAINS)[number];
export const LEVELS = ['read', 'write', 'admin'] as const;
export type Level = (typeof LEVELS)[number];
export type GroupId = `${Domain}:${Level}`;

export const GROUP_IDS: GroupId[] = DOMAINS.flatMap((d) => LEVELS.map((l) => `${d}:${l}` as GroupId));

export const GITHUB_ORG = 'itio-co';
export const DOMAIN_REPO: Record<Domain, { repo: string; private: boolean }> = {
  game: { repo: `${GITHUB_ORG}/nes-gdp-game`, private: false },
  event: { repo: `${GITHUB_ORG}/nes-gdp-event`, private: true },
  feature: { repo: `${GITHUB_ORG}/nes-gdp-feature`, private: true },
  infra: { repo: `${GITHUB_ORG}/nes-infra`, private: true },
};
/** GitHub repo permission each team gets on its repo (admin level is `maintain`: repo `admin` stays with org owners). */
export const LEVEL_PERMISSION: Record<Level, 'triage' | 'push' | 'maintain'> = { read: 'triage', write: 'push', admin: 'maintain' };

export const isDomain = (v: unknown): v is Domain => typeof v === 'string' && (DOMAINS as readonly string[]).includes(v);
export const isGroupId = (v: unknown): v is GroupId => typeof v === 'string' && (GROUP_IDS as readonly string[]).includes(v);
export const domainOf = (g: GroupId): Domain => g.split(':')[0] as Domain;
export const levelOf = (g: GroupId): Level => g.split(':')[1] as Level;
/** `game:write` -> team slug `game-write` in the org. */
export const teamSlug = (g: GroupId) => g.replace(':', '-');
export const groupOfTeam = (slug: string): GroupId | null => { const g = slug.replace('-', ':'); return isGroupId(g) ? g : null; };

/** Actions per level (cumulative). Event admins also read secrets. gdp:write is the legacy alias (edit + status + moderate). */
const LEVEL_ACTIONS: Record<Level, string[]> = {
  read: ['gdp:read', 'gdp:comment'],
  write: ['gdp:read', 'gdp:comment', 'gdp:edit', 'gdp:status'],
  admin: ['gdp:read', 'gdp:comment', 'gdp:edit', 'gdp:status', 'gdp:moderate', 'release:run'],
};
export function groupActions(g: GroupId): string[] {
  const out = [...LEVEL_ACTIONS[levelOf(g)]];
  if (g === 'event:admin') out.push('gdp:secret_read');
  return out;
}

/** Scope of a grant: '' = the whole domain, `tag:<id>` (a module id or GDP type from the GDP's tags) or `gdp:<ID>`. Only write may be scoped. */
export const SCOPE_RE = /^(?:tag:[a-z0-9][a-z0-9-]{0,39}|gdp:(?:GAME|EVENT|FEATURE)-\d{4})$/;
export function parseScope(raw: unknown, group: GroupId): { ok: true; scope: string } | { ok: false; error: string } {
  const s = raw == null ? '' : typeof raw === 'string' ? raw.trim() : null;
  if (s === null) return { ok: false, error: 'bad-scope' };
  if (!s) return { ok: true, scope: '' };
  if (!SCOPE_RE.test(s)) return { ok: false, error: 'bad-scope' };
  if (levelOf(group) !== 'write') return { ok: false, error: 'scope-write-only' };
  if (s.startsWith('gdp:') && !s.slice(4).startsWith(domainOf(group).toUpperCase())) return { ok: false, error: 'scope-wrong-domain' };
  return { ok: true, scope: s };
}

export type PrincipalGroup = { id: GroupId; scope: string };
export type GroupResource = { kind?: string | null; id?: string | null; tags?: readonly string[] | null; legacyId?: string | null } | null | undefined;

/** True when a grant's scope covers the resource. No resource = a capability probe ("could they do this somewhere?"). */
export function scopeCovers(scope: string, resource: GroupResource): boolean {
  if (!resource) return true;
  if (!scope) return true;
  if (scope.startsWith('tag:')) return !!resource.tags?.includes(scope.slice(4));
  if (scope.startsWith('gdp:')) { const id = scope.slice(4); return resource.id === id || resource.legacyId === id; }
  return false;
}

/** The title a principal shows: "Game GOD" for an unscoped admin, "GOD of case-02" for a scoped write, else null. */
export type GodTitle = { kind: 'x-god'; domain: Domain } | { kind: 'god-of'; domain: Domain; scope: string };
export function godTitles(groups: readonly PrincipalGroup[]): GodTitle[] {
  const out: GodTitle[] = [];
  for (const g of groups) {
    if (levelOf(g.id) === 'admin' && !g.scope) out.push({ kind: 'x-god', domain: domainOf(g.id) });
    else if (levelOf(g.id) === 'write' && g.scope) out.push({ kind: 'god-of', domain: domainOf(g.id), scope: g.scope });
  }
  return out;
}

/** Principal-like input for the grant rule (kept structural so this file has no imports). */
export type GrantActor = { role: string; via: string; groups?: readonly PrincipalGroup[]; githubLinked?: boolean; playerId?: string | null };

export type GrantCheck = { ok: true } | { ok: false; error: 'forbidden' | 'admin-needs-super' | 'bad-group' | 'bad-scope' | 'scope-write-only' | 'scope-wrong-domain' | 'target-not-god' | 'target-not-a-god' };

/**
 * Who may grant or revoke `group`:
 *  - infra groups: a_god only (not super_god, not the password session, not an infra admin).
 *  - a_god, super_god and the God admin password session: every other group.
 *  - X GOD (unscoped `<d>:admin`, effective = GitHub linked): `<d>:read` and `<d>:write` (any scope) in its own domain. Never `<d>:admin`.
 *  - everyone else: nothing.
 */
export function canManageGroup(actor: GrantActor, group: GroupId): GrantCheck {
  if (!isGroupId(group)) return { ok: false, error: 'bad-group' };
  if (A_GOD_ONLY_DOMAINS.includes(domainOf(group))) return actor.role === 'a_god' && actor.via === 'token' ? { ok: true } : { ok: false, error: 'forbidden' };
  if (actor.role === 'a_god' || actor.role === 'super_god' || actor.via === 'password') return { ok: true };
  const d = domainOf(group);
  const isXGod = !!actor.groups?.some((g) => g.id === `${d}:admin` && !g.scope);
  if (!isXGod) return { ok: false, error: 'forbidden' };
  return levelOf(group) === 'admin' ? { ok: false, error: 'admin-needs-super' } : { ok: true };
}

/**
 * write/admin need a linked GitHub account to be effective. Until then they degrade to READ of the same domain (and scope): unlinked means
 * read-only, never no access. Infra groups only ever count for an a_god (a stray row for anyone else is ignored).
 */
export function effectiveGroups(rows: readonly PrincipalGroup[], githubLinked: boolean, role?: string): PrincipalGroup[] {
  const out: PrincipalGroup[] = [];
  const seen = new Set<string>();
  for (const g of rows) {
    if (A_GOD_ONLY_DOMAINS.includes(domainOf(g.id)) && role !== 'a_god') continue;
    const eff: PrincipalGroup = levelOf(g.id) === 'read' || githubLinked ? g : { id: `${domainOf(g.id)}:read` as GroupId, scope: g.scope };
    const k = `${eff.id}|${eff.scope}`;
    if (!seen.has(k)) { seen.add(k); out.push(eff); }
  }
  return out;
}

/** Group as shown: pending-link when write/admin is granted but no GitHub account is linked. */
export const groupState = (g: PrincipalGroup, githubLinked: boolean): 'active' | 'pending-link' =>
  levelOf(g.id) === 'read' || githubLinked ? 'active' : 'pending-link';

export const GITHUB_LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
