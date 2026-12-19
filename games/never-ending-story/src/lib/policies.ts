/**
 * Policy-based access: a static action catalog, allow/deny policies, and a small in-code evaluator.
 * `can(principal, action, resource, policies)` is the only feature gate. Super god (and a password
 * admin session, which acts as super_god) always allows and cannot be denied. `rbac:manage` is not
 * grantable. No eval, no expression language, no nested condition trees.
 */

import { isPlayerLike, type Principal } from './roles.ts';
import { isGroupId, scopeCovers, type GroupResource } from './groups.ts';

/**
 * Feature flags for trunk-based work: an action named `feature:<name>`. List a flag here and it is a registered policy
 * action like any other (God admin can grant or deny it), and a God has it by default (BUILTIN_ACTIONS.god). To open it
 * to every player move it to BUILTIN_ACTIONS.player; to retire it delete the line and its checks. Add `god.action.feature:<name>`
 * and `god.actionGroup.features` to the God locales. nes-pbac (policy 1.1.0): `feature:groups` shows Groups in User Management and
 * `feature:github-link` the GitHub connect card; star rules (rules 0.1.0): `feature:rules-admin` opens the Rules and Star rules God pages and API; settings 0.1.0: `feature:settings-admin` opens the generic settings page and API; gamification 1.3.0: `feature:achievements-page` shows the Achievement page and its My Room button; ui-controls 0.1.0: `feature:settings-menu` shows the master-detail player Settings (God only for now); `feature:first-run-login` shows the first-run / logged-out LINE sign-in landing (God only for now); `feature:share-every-game` (share 1.3.0, minigame-core 1.13.0) adds a standard share button on result screens that did not already have one; challenge 1.3.7: `feature:leaderboard-v2` shows the redesigned leaderboard (one board per game, scores combined across ruleset versions; the old split UI is the fallback); `feature:block-inapp-browser` (nes-line-ios-swipe-dismiss): the game does not run in LINE/Facebook/... in-app browsers (LINE is redirected to the default browser, others see an open-in-browser screen; God first, then move it to BUILTIN_ACTIONS.player); `feature:sticker-album` (item-box 1.3.0, list-view 0.1.0) puts stickers into one album slot grouped by collection with a grid/list view; `feature:back-stack` (nes-back-navigation-stack): Back and the device back gesture step back one level along the screens and windows the player opened (God first); players never have them; `feature:case-02` (event-02 0.1.0): Case 02 opens from the event picker (God first); `feature:flow-editor` (flow-editor 0.1.0): the read-only case/world flow editor at /never/editor (God only). See src/modules/policy/GDD.md.
 */
export const FEATURE_ACTIONS = ['feature:groups', 'feature:github-link', 'feature:rules-admin', 'feature:settings-admin', 'feature:achievements-page', 'feature:settings-menu', 'feature:first-run-login', 'feature:share-every-game', 'feature:leaderboard-v2', 'feature:block-inapp-browser', 'feature:sticker-album', 'feature:back-stack', 'feature:case-02', 'feature:flow-editor', 'feature:wish-accepted-actions', 'feature:profile-admin', 'feature:kido-ui-screens', 'feature:corporate-connect'] as const;

/**
 * Global on/off flags stored in `god_meta` under the flag name. Unlike FEATURE_ACTIONS (per-role grants
 * for unfinished work), these change behaviour for every player. Super_god / a_god toggle them in God admin.
 * When no row exists the flag defaults to ON, so a deploy does not loosen a gate. The first flag is
 * `feature:referral-waiting-list` (invite 1.0.1): ON = new players need a code and wait for approval;
 * OFF = anyone joins, and a link still records the referrer. Legacy `god_meta.invite_mode` and the Worker
 * var INVITE_MODE (`beta` = on, `public` = off) are still read if the new key is unset.
 */
export const GLOBAL_FEATURE_FLAGS = ['feature:referral-waiting-list'] as const;

export const POLICY_ACTIONS = [
  'god_pet:use',
  'lab:view',
  'admin:access',
  'inspect:use',
  'dashboard:read',
  'users:read',
  'users:rename',
  'users:delete',
  'users:set_role',
  'users:merge',
  'audit:read',
  'accounts:manage',
  'rbac:manage',
  'wishes:create',
  'wishes:read',
  'wishes:read_accepted',
  'wishes:moderate',
  'wishes:mark_read',
  'wishes:set_progress',
  'wishes:set_released',
  'games:read',
  'events:read',
  'modules:read',
  'runs:delete',
  'snapshots:read',
  'snapshots:write',
  'shares:read',
  'gdp:read',
  'gdp:write',
  'gdp:comment',
  'gdp:edit',
  'gdp:status',
  'gdp:moderate',
  'gdp:secret_read',
  'release:run',
  'achievements:read',
  'achievements:write',
  'invites:read',
  'invites:moderate',
  'invites:manage',
  'rules:configure',
  'minigame:configure',
  'settings:configure',
  'profile:configure',
  'tenant:manage',
  'tenant:audit',
  ...FEATURE_ACTIONS,
] as const;

export type PolicyAction = (typeof POLICY_ACTIONS)[number];

export const ACTION_GROUPS: { id: string; actions: PolicyAction[] }[] = [
  { id: 'pet', actions: ['god_pet:use', 'lab:view'] },
  { id: 'admin', actions: ['admin:access', 'inspect:use', 'dashboard:read'] },
  { id: 'users', actions: ['users:read', 'users:rename', 'users:delete', 'users:set_role', 'users:merge'] },
  { id: 'wishes', actions: ['wishes:create', 'wishes:read', 'wishes:read_accepted', 'wishes:moderate', 'wishes:mark_read', 'wishes:set_progress', 'wishes:set_released'] },
  { id: 'content', actions: ['games:read', 'events:read', 'modules:read', 'runs:delete'] },
  { id: 'sharing', actions: ['snapshots:read', 'snapshots:write', 'shares:read'] },
  { id: 'design', actions: ['gdp:read', 'gdp:comment', 'gdp:edit', 'gdp:status', 'gdp:moderate', 'gdp:secret_read', 'gdp:write', 'release:run'] },
  { id: 'rewards', actions: ['achievements:read', 'achievements:write'] },
  { id: 'invites', actions: ['invites:read', 'invites:moderate', 'invites:manage'] },
  { id: 'config', actions: ['rules:configure', 'minigame:configure', 'settings:configure', 'profile:configure'] },
  { id: 'system', actions: ['audit:read', 'accounts:manage', 'rbac:manage', 'tenant:manage', 'tenant:audit'] },
  ...(FEATURE_ACTIONS.length ? [{ id: 'features', actions: [...FEATURE_ACTIONS] as PolicyAction[] }] : []),
];

/**
 * Actions a 0.8.2 god could perform (seed must match code, not the stale GDD). Later actions get their own seed policy.
 * `achievements:*` (gamification 1.2.0) are in no seed: only super_god and the password session have them until a policy grants them.
 */
export const GOD_SEED_ACTIONS: PolicyAction[] = POLICY_ACTIONS.filter((a) =>
  !['users:set_role', 'users:merge', 'audit:read', 'accounts:manage', 'wishes:read_accepted', 'wishes:set_progress', 'wishes:set_released', 'rbac:manage', 'gdp:read', 'gdp:write', 'gdp:comment', 'gdp:edit', 'gdp:status', 'gdp:moderate', 'gdp:secret_read', 'release:run', 'achievements:read', 'achievements:write', 'invites:read', 'invites:moderate', 'invites:manage', 'lab:view', 'rules:configure', 'minigame:configure', 'settings:configure', 'profile:configure', 'tenant:manage', 'tenant:audit', ...FEATURE_ACTIONS].includes(a),
);

/**
 * Built-in grants written in code, not in D1 (no migration, no seed row): the simple role→permission layer.
 * `player` entries apply to everyone (including players who never sign in to God); `god` entries to a god on top of the D1 policies.
 * A matching deny policy still wins, and a policy can grant these to other roles. Super god always has everything.
 * `lab:view` is the only built-in so far: God sees the Lab games on the practice list.
 */
export const BUILTIN_ACTIONS: { player: readonly PolicyAction[]; god: readonly PolicyAction[] } = {
  player: [],
  god: ['lab:view', ...FEATURE_ACTIONS],
};

/** 0.9.0 seed policy `pol_seed_god_gdp`: a god can read and comment on Game Design Proposals. Writing stays super_god unless a policy grants it. */
export const GOD_GDP_SEED_ACTIONS: PolicyAction[] = ['gdp:read', 'gdp:comment'];
/** nes-pbac: kinds of GDP a plain god reads by default. `event` is deliberately absent; only event-group members read event GDPs. */
export const GOD_GDP_SEED_KINDS = ['game', 'feature'] as const;

/** 0.10.0 seed policy `pol_seed_god_invites`: a god reviews the invite waiting list. Creating special codes and toggling `feature:referral-waiting-list` (`invites:manage`) stays super_god unless a policy grants it. */
export const GOD_INVITES_SEED_ACTIONS: PolicyAction[] = ['invites:read', 'invites:moderate'];

/** Service role `wish_grant`: accepted wishes only, plus the grant-a-wish status moves. Not `wishes:read`. */
export const WISH_GRANT_SEED_ACTIONS: PolicyAction[] = ['wishes:read_accepted', 'wishes:set_progress', 'wishes:set_released'];

/** Service role `never_gdp`: full GDP access for the NEVER GDP bot. */
export const NEVER_GDP_SEED_ACTIONS: PolicyAction[] = ['gdp:read', 'gdp:comment', 'gdp:write'];

/** What a role has by default, as the page can know it without asking the server: seeded policies plus BUILTIN_ACTIONS. */
export function defaultActionsFor(role: string | null | undefined): PolicyAction[] {
  if (role === 'super_god' || role === 'a_god') return [...POLICY_ACTIONS];
  const out = new Set<PolicyAction>(BUILTIN_ACTIONS.player);
  if (role === 'god') for (const a of [...GOD_SEED_ACTIONS, ...GOD_GDP_SEED_ACTIONS, ...GOD_INVITES_SEED_ACTIONS, ...BUILTIN_ACTIONS.god]) out.add(a);
  return POLICY_ACTIONS.filter((a) => out.has(a));
}

export const UNGRANTABLE_ACTIONS: PolicyAction[] = ['rbac:manage'];

const ACTION_SET = new Set<string>(POLICY_ACTIONS);

export function isPolicyAction(value: unknown): value is PolicyAction {
  return typeof value === 'string' && ACTION_SET.has(value);
}

export type PolicyEffect = 'allow' | 'deny';
/** `group` ids are `<domain>:<level>` (src/lib/groups.ts); a scoped grant only matches resources its scope covers. */
export type PolicySubject = { type: 'role' | 'user' | 'service' | 'group'; id: string };
export type PolicyAttr = 'principal.id' | 'principal.role' | 'resource.owner' | 'resource.room' | 'resource.kind' | 'resource.id' | 'resource.tag' | 'time.hour';
export type PolicyOp = 'eq' | 'neq' | 'in' | 'not_in' | 'gte' | 'lte';
export type PolicyValue = string | number | Array<string | number>;
export type PolicyClause = { attr: PolicyAttr; op: PolicyOp; value: PolicyValue };
export type PolicyCondition = { all: PolicyClause[] } | { any: PolicyClause[] };

export type Policy = {
  id: string;
  name: string;
  effect: PolicyEffect;
  subjects: PolicySubject[];
  actions: PolicyAction[];
  conditions: PolicyCondition | null;
  enabled: boolean;
  created_at: number;
  updated_at: number;
  updated_by: string;
};

/** `kind`/`id`/`tags` describe a GDP (nes-pbac); owner/room the older per-player resources. */
export type PolicyResource = { owner?: string | null; room?: string | null; kind?: string | null; id?: string | null; legacyId?: string | null; tags?: readonly string[] | null } | null;

const ATTRS: readonly PolicyAttr[] = ['principal.id', 'principal.role', 'resource.owner', 'resource.room', 'resource.kind', 'resource.id', 'resource.tag', 'time.hour'];
const OPS: readonly PolicyOp[] = ['eq', 'neq', 'in', 'not_in', 'gte', 'lte'];
const ATTR_SET = new Set<string>(ATTRS);
const OP_SET = new Set<string>(OPS);

export function isSuperGodPrincipal(principal: Principal): boolean {
  if (principal.serviceName) return false;
  return principal.role === 'super_god' || principal.role === 'a_god' || principal.via === 'password';
}

/** Player id, or `service:<name>` for a system account. */
export function principalId(principal: Principal): string | undefined {
  if (principal.serviceName) return `service:${principal.serviceName}`;
  return principal.playerId ?? undefined;
}

export function subjectMatches(subjects: PolicySubject[], principal: Principal, resource: PolicyResource = null): boolean {
  for (const s of subjects) {
    if (s.type === 'group' && principal.groups?.some((g) => g.id === s.id && scopeCovers(g.scope, resource as GroupResource))) return true;
    if (s.type === 'role' && (s.id === principal.role || (s.id === 'player' && isPlayerLike(principal.role)))) return true;
    if (s.type === 'user' && principal.playerId && s.id === principal.playerId) return true;
    if (s.type === 'service' && principal.serviceName && (s.id === principal.serviceName || s.id === `service:${principal.serviceName}`)) return true;
  }
  return false;
}

function isScalar(v: unknown): v is string | number {
  return typeof v === 'string' || typeof v === 'number';
}

function resolveValue(value: PolicyValue, principal: Principal): PolicyValue {
  if (value === 'principal.id') return principalId(principal) ?? '';
  if (value === 'principal.role') return principal.role;
  if (Array.isArray(value)) {
    return value.map((item) => (item === 'principal.id' ? (principalId(principal) ?? '') : item === 'principal.role' ? principal.role : item));
  }
  return value;
}

function attrValue(attr: PolicyAttr, principal: Principal, resource: PolicyResource, nowMs: number): string | number | undefined {
  if (attr === 'principal.id') return principalId(principal);
  if (attr === 'principal.role') return principal.role;
  if (attr === 'resource.owner') return resource?.owner ?? undefined;
  if (attr === 'resource.room') return resource?.room ?? undefined;
  if (attr === 'resource.kind') return resource?.kind ?? undefined;
  if (attr === 'resource.id') return resource?.id ?? undefined;
  if (attr === 'time.hour') return new Date(nowMs).getUTCHours();
  return undefined;
}

function compare(op: PolicyOp, left: string | number, right: PolicyValue): boolean {
  if (op === 'in' || op === 'not_in') {
    if (!Array.isArray(right)) return false;
    const hit = right.some((item) => item === left || String(item) === String(left));
    return op === 'in' ? hit : !hit;
  }
  if (Array.isArray(right)) return false;
  if (op === 'eq') return left === right || String(left) === String(right);
  if (op === 'neq') return left !== right && String(left) !== String(right);
  const a = Number(left);
  const b = Number(right);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  if (op === 'gte') return a >= b;
  if (op === 'lte') return a <= b;
  return false;
}

/** True when the condition matches. Unknown attr/op, bad values, or a missing resource attr → false (policy not matched). */
export function conditionsMatch(
  conditions: PolicyCondition | null,
  principal: Principal,
  resource: PolicyResource,
  nowMs: number = Date.now(),
): boolean {
  if (!conditions) return true;
  const parsed = validateCondition(conditions);
  if (!parsed.ok) {
    console.debug('[policies] condition skipped', parsed.error);
    return false;
  }
  if (!parsed.condition) return true;
  const clauses = 'all' in parsed.condition ? parsed.condition.all : parsed.condition.any;
  const requireAll = 'all' in parsed.condition;
  const results = clauses.map((clause) => {
    // Capability probe (resource null): a kind/id/tag clause holds, so "can they do this on some GDP?" is answerable without a row.
    if (resource === null && (clause.attr === 'resource.kind' || clause.attr === 'resource.id' || clause.attr === 'resource.tag')) return true;
    if (clause.attr === 'resource.tag') {
      const tags = resource?.tags ?? [];
      const want = Array.isArray(clause.value) ? clause.value : [clause.value];
      const hit = want.some((w) => tags.includes(String(w)));
      return clause.op === 'neq' || clause.op === 'not_in' ? !hit : hit;
    }
    const left = attrValue(clause.attr, principal, resource, nowMs);
    if (left === undefined) return false;
    return compare(clause.op, left, resolveValue(clause.value, principal));
  });
  return requireAll ? results.every(Boolean) : results.some(Boolean);
}

function isClause(value: unknown): value is PolicyClause {
  if (!value || typeof value !== 'object') return false;
  const c = value as Record<string, unknown>;
  if (!ATTR_SET.has(String(c.attr)) || !OP_SET.has(String(c.op))) return false;
  const v = c.value;
  if (isScalar(v)) return true;
  return Array.isArray(v) && v.length > 0 && v.every(isScalar);
}

export function validateCondition(raw: unknown): { ok: true; condition: PolicyCondition | null } | { ok: false; error: string } {
  if (raw == null) return { ok: true, condition: null };
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch { return { ok: false, error: 'bad-json' }; }
    if (raw == null) return { ok: true, condition: null };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'bad-condition' };
  const keys = Object.keys(raw as object);
  if (keys.length === 1 && keys[0] === 'all' && Array.isArray((raw as { all: unknown }).all)) {
    const all = (raw as { all: unknown[] }).all;
    if (all.length < 1 || all.length > 16 || !all.every(isClause)) return { ok: false, error: 'bad-clause' };
    return { ok: true, condition: { all: all as PolicyClause[] } };
  }
  if (keys.length === 1 && keys[0] === 'any' && Array.isArray((raw as { any: unknown }).any)) {
    const any = (raw as { any: unknown[] }).any;
    if (any.length < 1 || any.length > 16 || !any.every(isClause)) return { ok: false, error: 'bad-clause' };
    return { ok: true, condition: { any: any as PolicyClause[] } };
  }
  return { ok: false, error: 'bad-condition' };
}

export function parseSubjects(raw: unknown): PolicySubject[] | null {
  let value = raw;
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return null; }
  }
  if (!Array.isArray(value) || value.length < 1 || value.length > 64) return null;
  const out: PolicySubject[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') return null;
    const type = (item as { type?: unknown }).type;
    const id = (item as { id?: unknown }).id;
    if ((type !== 'role' && type !== 'user' && type !== 'service' && type !== 'group') || typeof id !== 'string') return null;
    const trimmed = id.trim();
    if (!trimmed || trimmed.length > 64) return null;
    if (type === 'group' && !isGroupId(trimmed)) return null;
    out.push({ type, id: trimmed });
  }
  return out;
}

export function parseActions(raw: unknown): PolicyAction[] | null {
  let value = raw;
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return null; }
  }
  if (!Array.isArray(value) || value.length < 1 || value.length > POLICY_ACTIONS.length) return null;
  const out: PolicyAction[] = [];
  for (const item of value) {
    if (!isPolicyAction(item) || UNGRANTABLE_ACTIONS.includes(item)) return null;
    if (!out.includes(item)) out.push(item);
  }
  return out.length ? out : null;
}

/** `gdp:write` (0.9.0) stays grantable and means edit + status + moderate, so existing policies and the never_gdp account keep working. */
const GDP_WRITE_ALIAS: readonly string[] = ['gdp:edit', 'gdp:status', 'gdp:moderate'];

export function evaluate(
  policies: readonly Policy[],
  principal: Principal,
  action: string,
  resource: PolicyResource = null,
  nowMs: number = Date.now(),
): boolean {
  if (isSuperGodPrincipal(principal)) return true;
  if (action === 'rbac:manage') return false;
  let allow = false;
  for (const p of policies) {
    if (!p.enabled) continue;
    if (!p.actions.includes(action as PolicyAction) && !p.actions.includes(action as never) && !(GDP_WRITE_ALIAS.includes(action) && p.actions.includes('gdp:write'))) continue;
    if (!subjectMatches(p.subjects, principal, resource)) continue;
    if (!conditionsMatch(p.conditions, principal, resource, nowMs)) continue;
    if (p.effect === 'deny') return false;
    if (p.effect === 'allow') allow = true;
  }
  if (allow) return true;
  if (principal.serviceName) return false;
  return (BUILTIN_ACTIONS.player as readonly string[]).includes(action) || (principal.role === 'god' && (BUILTIN_ACTIONS.god as readonly string[]).includes(action));
}

/** Feature gate. Pass the loaded policy list; the store layer adds D1 + cache. */
export function can(
  principal: Principal,
  action: string,
  resource: PolicyResource,
  policies: readonly Policy[],
  nowMs: number = Date.now(),
): boolean {
  return evaluate(policies, principal, action, resource, nowMs);
}

export function actionsFor(
  principal: Principal,
  policies: readonly Policy[],
  nowMs: number = Date.now(),
): PolicyAction[] {
  return POLICY_ACTIONS.filter((action) => can(principal, action, null, policies, nowMs));
}

/** Effective allow/deny for a role from enabled policies whose subjects include that role (resource=null). Super god is all-allow. */
export function effectiveMatrix(policies: readonly Policy[], roles: readonly string[], nowMs: number = Date.now()): Record<string, Record<string, 'allow' | 'deny' | 'none'>> {
  const out: Record<string, Record<string, 'allow' | 'deny' | 'none'>> = {};
  for (const role of roles) {
    const row: Record<string, 'allow' | 'deny' | 'none'> = {};
    const principal = { role, via: 'token' as const, playerId: null };
    for (const action of POLICY_ACTIONS) {
      if (role === 'super_god' || role === 'a_god') { row[action] = 'allow'; continue; }
      row[action] = can(principal, action, null, policies, nowMs) ? 'allow' : 'none';
    }
    out[role] = row;
  }
  return out;
}
