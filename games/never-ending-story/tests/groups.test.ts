// PBAC groups (nes-pbac): the pure rules in lib/groups.ts and how they combine with policies in lib/policies.ts.
// Domains game/event/feature/infra, levels read/write/admin, X GOD / GOD of X, GitHub-link gating, infra = a_god only. Run by `npm test`.
import {
  A_GOD_ONLY_DOMAINS, DOMAINS, GROUP_IDS, LEVELS, canManageGroup, effectiveGroups, godTitles, groupActions, groupOfTeam, groupState, parseScope, scopeCovers, teamSlug, type GroupId, type PrincipalGroup,
} from '../src/lib/groups.ts';
import { groupSeedPolicies } from '../src/lib/groupStore.ts';
import { GOD_GDP_SEED_ACTIONS, GOD_GDP_SEED_KINDS, evaluate, type Policy } from '../src/lib/policies.ts';
import type { Principal } from '../src/lib/roles.ts';

declare const process: { exitCode?: number };
let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
}
const ok = (cond: unknown, msg: string): void => { if (!cond) throw new Error(msg); };
const eq = (a: unknown, b: unknown, msg: string): void => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };

const godPolicy: Policy = {
  id: 'pol_seed_god_gdp', name: 'god gdp', effect: 'allow', subjects: [{ type: 'role', id: 'god' }], actions: GOD_GDP_SEED_ACTIONS,
  conditions: { all: [{ attr: 'resource.kind', op: 'in', value: [...GOD_GDP_SEED_KINDS] }] }, enabled: true, created_at: 0, updated_at: 0, updated_by: 'seed',
};
const neverGdp: Policy = { id: 'pol_seed_never_gdp', name: 'never_gdp', effect: 'allow', subjects: [{ type: 'role', id: 'never_gdp' }], actions: ['gdp:read', 'gdp:comment', 'gdp:write'], conditions: null, enabled: true, created_at: 0, updated_at: 0, updated_by: 'seed' };
const policies: Policy[] = [godPolicy, neverGdp, ...groupSeedPolicies(0)];
const who = (role: string, groups: PrincipalGroup[] = [], extra: Partial<Principal> = {}): Principal => ({ role, via: 'token', playerId: `${role}-1`, groups, githubLinked: true, ...extra } as Principal);
const g = (id: GroupId, scope = ''): PrincipalGroup => ({ id, scope });
const res = (kind: string, tags: string[] = [], id: string | null = `${kind.toUpperCase()}-0001`, legacyId: string | null = null) => ({ kind, id, tags, legacyId });
const can = (p: Principal, action: string, r: ReturnType<typeof res> | null = res('game')) => evaluate(policies, p, action, r, 0);

test('catalog: four domains x three levels, one team slug each', () => {
  eq([...DOMAINS], ['game', 'event', 'feature', 'infra'], 'domains');
  eq([...LEVELS], ['read', 'write', 'admin'], 'levels');
  ok(GROUP_IDS.length === 12, '12 groups');
  eq(GROUP_IDS.map(teamSlug).slice(0, 4), ['game-read', 'game-write', 'game-admin', 'event-read'], 'slugs');
  ok(groupOfTeam('infra-admin') === 'infra:admin' && groupOfTeam('nope') === null, 'team -> group');
  eq([...A_GOD_ONLY_DOMAINS], ['infra'], 'infra is the a_god-only domain');
});

test('actions are cumulative; event admin also reads secrets', () => {
  eq(groupActions('game:read'), ['gdp:read', 'gdp:comment'], 'read');
  ok(groupActions('game:write').includes('gdp:edit') && groupActions('game:write').includes('gdp:status') && !groupActions('game:write').includes('gdp:moderate'), 'write');
  ok(groupActions('game:admin').includes('gdp:moderate') && groupActions('game:admin').includes('release:run'), 'admin');
  ok(groupActions('event:admin').includes('gdp:secret_read') && !groupActions('game:admin').includes('gdp:secret_read') && !groupActions('event:write').includes('gdp:secret_read'), 'secret_read only on event:admin');
});

test('scope: write only, tag or gdp id of its own domain', () => {
  eq(parseScope('', 'game:write'), { ok: true, scope: '' }, 'empty');
  eq(parseScope('tag:case-02', 'event:write'), { ok: true, scope: 'tag:case-02' }, 'tag');
  eq(parseScope('gdp:EVENT-0003', 'event:write'), { ok: true, scope: 'gdp:EVENT-0003' }, 'gdp id');
  eq(parseScope('gdp:GAME-0003', 'event:write'), { ok: false, error: 'scope-wrong-domain' }, 'wrong domain');
  eq(parseScope('tag:x', 'game:read'), { ok: false, error: 'scope-write-only' }, 'read cannot be scoped');
  eq(parseScope('tag:x', 'game:admin'), { ok: false, error: 'scope-write-only' }, 'admin cannot be scoped');
  eq(parseScope('nope', 'game:write'), { ok: false, error: 'bad-scope' }, 'garbage');
  eq(parseScope('gdp:INFRA-0001', 'infra:write'), { ok: true, scope: 'gdp:INFRA-0001' }, 'infra gdp id is a valid scope');
  ok(scopeCovers('', res('game')) && scopeCovers('tag:a', res('game', ['a', 'b'])) && !scopeCovers('tag:c', res('game', ['a'])), 'tag cover');
  ok(scopeCovers('gdp:GAME-0001', res('game')) && !scopeCovers('gdp:GAME-0002', res('game')), 'id cover');
  ok(scopeCovers('tag:zzz', null), 'a null resource is a capability probe');
});

test('GitHub link gates write/admin, never read; infra only counts for an a_god', () => {
  const rows = [g('game:read'), g('game:write'), g('event:admin')];
  eq(effectiveGroups(rows, false, 'god').map((x) => x.id), ['game:read', 'event:read'], 'unlinked: write/admin degrade to read of the same domain');
  eq(effectiveGroups([g('event:write', 'tag:x')], false, 'god'), [{ id: 'event:read', scope: 'tag:x' }], 'a scoped write degrades to a scoped read');
  eq(effectiveGroups(rows, true, 'god').map((x) => x.id), ['game:read', 'game:write', 'event:admin'], 'linked: all');
  eq(effectiveGroups([g('infra:read'), g('infra:write')], true, 'super_god'), [], 'a stray infra row of a super_god is ignored');
  eq(effectiveGroups([g('infra:read'), g('infra:write')], false, 'a_god').map((x) => x.id), ['infra:read'], 'a_god unlinked: infra read only (the write row degrades to the same read)');
  eq(effectiveGroups([g('infra:write')], true, 'a_god').map((x) => x.id), ['infra:write'], 'a_god linked');
  ok(groupState(g('game:write'), false) === 'pending-link' && groupState(g('game:write'), true) === 'active' && groupState(g('game:read'), false) === 'active', 'state');
});

test('titles: X GOD for an unscoped admin, GOD of X for a scoped write', () => {
  eq(godTitles([g('game:admin'), g('event:write', 'tag:case-02'), g('feature:read'), g('event:write')]), [{ kind: 'x-god', domain: 'game' }, { kind: 'god-of', domain: 'event', scope: 'tag:case-02' }], 'titles');
});

test('who may grant: super_god/a_god/password any non-infra; X GOD read+write in its domain only; infra a_god only', () => {
  const a = who('a_god'); const sg = who('super_god'); const pw: Principal = { role: 'super_god', via: 'password', playerId: null };
  const xGame = who('god', [g('game:admin')]);
  const goOf = who('god', [g('game:write', 'tag:x')]);
  for (const grp of GROUP_IDS.filter((x) => !x.startsWith('infra'))) ok(canManageGroup(a, grp).ok && canManageGroup(sg, grp).ok && canManageGroup(pw, grp).ok, `top tiers manage ${grp}`);
  ok(canManageGroup(xGame, 'game:read').ok && canManageGroup(xGame, 'game:write').ok, 'X GOD grants read/write in its domain');
  ok(!canManageGroup(xGame, 'game:admin').ok, 'X GOD cannot mint another X GOD');
  ok(!canManageGroup(xGame, 'event:read').ok && !canManageGroup(xGame, 'feature:write').ok, 'X GOD cannot grant in another domain');
  ok(!canManageGroup(goOf, 'game:read').ok, 'GOD of X (scoped write) cannot grant');
  ok(!canManageGroup(who('god'), 'game:read').ok, 'a plain god cannot grant');
  for (const grp of ['infra:read', 'infra:write', 'infra:admin'] as GroupId[]) {
    ok(canManageGroup(a, grp).ok, `a_god manages ${grp}`);
    ok(!canManageGroup(sg, grp).ok, `super_god cannot manage ${grp}`);
    ok(!canManageGroup(pw, grp).ok, `the password session cannot manage ${grp}`);
    ok(!canManageGroup(who('god', [g('infra:admin')]), grp).ok, `an infra admin cannot manage ${grp}`);
    ok(!canManageGroup({ role: 'a_god', via: 'password' }, grp).ok, `only a token a_god manages ${grp}`);
  }
});

test('plain god: reads game + feature GDPs, never event (no default event:read), no infra', () => {
  const god = who('god');
  ok(can(god, 'gdp:read', res('game')) && can(god, 'gdp:comment', res('game')), 'game read+comment');
  ok(can(god, 'gdp:read', res('feature')), 'feature read');
  ok(!can(god, 'gdp:read', res('event')), 'event hidden from a plain god');
  ok(!can(god, 'gdp:read', res('infra')), 'infra hidden');
  ok(!can(god, 'gdp:edit', res('game')) && !can(god, 'gdp:status', res('game')), 'no write by default');
  ok(can(god, 'gdp:read', null), 'capability probe: a god can read GDPs somewhere');
});

test('event:read member reads event, nothing more; event:admin also secrets', () => {
  const m = who('god', [g('event:read')]);
  ok(can(m, 'gdp:read', res('event')) && can(m, 'gdp:comment', res('event')), 'event read+comment');
  ok(!can(m, 'gdp:edit', res('event')) && !can(m, 'gdp:secret_read', res('event')), 'no edit, no secrets');
  ok(!can(m, 'gdp:edit', res('game')), 'event group does not open game');
  const adm = who('god', [g('event:admin')]);
  ok(can(adm, 'gdp:edit', res('event')) && can(adm, 'gdp:status', res('event')) && can(adm, 'gdp:moderate', res('event')) && can(adm, 'gdp:secret_read', res('event')), 'X GOD of event');
  ok(!can(adm, 'gdp:edit', res('game')) && !can(adm, 'gdp:edit', res('feature')), 'X GOD of event is scoped to its domain');
  ok(!can(who('god', [g('game:admin')]), 'gdp:secret_read', res('event')), 'a game X GOD does not read event secrets');
  ok(!can(who('god', [g('event:write')]), 'gdp:secret_read', res('event')), 'event:write has no secret_read');
});

test('GOD of X: scoped write, tag or gdp id', () => {
  const byTag = who('god', [g('game:write', 'tag:river')]);
  ok(can(byTag, 'gdp:edit', res('game', ['river'])) && can(byTag, 'gdp:status', res('game', ['river', 'x'])), 'tagged GDP editable');
  ok(!can(byTag, 'gdp:edit', res('game', ['lantern'])), 'other tag not editable');
  ok(can(byTag, 'gdp:read', res('game', ['lantern'])), 'still reads the rest of game (default god read)');
  ok(!can(byTag, 'gdp:edit', { kind: 'game', id: null, tags: [], legacyId: null }), 'creating needs an unscoped write');
  const byId = who('god', [g('event:write', 'gdp:EVENT-0003')]);
  ok(can(byId, 'gdp:edit', res('event', [], 'EVENT-0003')) && !can(byId, 'gdp:edit', res('event', [], 'EVENT-0001')), 'by id');
  const legacy = who('god', [g('event:write', 'gdp:EVENT-0003')]);
  ok(can(legacy, 'gdp:edit', res('event', [], 'EVENT-0003', 'GDP-0010')), 'the row id still matches with a legacy id attached');
});

test('write/admin without a linked account are read-only (the groups arrive already degraded)', () => {
  const unlinked = who('god', effectiveGroups([g('event:admin')], false, 'god'));
  ok(can(unlinked, 'gdp:read', res('event')) && can(unlinked, 'gdp:comment', res('event')), 'an unlinked event admin still reads event');
  ok(!can(unlinked, 'gdp:edit', res('event')) && !can(unlinked, 'gdp:status', res('event')) && !can(unlinked, 'gdp:moderate', res('event')) && !can(unlinked, 'gdp:secret_read', res('event')), 'no write, no moderate, no secrets until linked');
  ok(!can(unlinked, 'release:run', res('event')), 'no release:run either');
  const scopedUnlinked = who('god', effectiveGroups([g('event:write', 'tag:river')], false, 'god'));
  ok(can(scopedUnlinked, 'gdp:read', res('event', ['river'])) && !can(scopedUnlinked, 'gdp:read', res('event', ['lantern'])), 'a scoped write degrades to a scoped read');
});

test('INFRA: a_god token only. super_god, password, service, god with any group: denied for every action', () => {
  const actions = ['gdp:read', 'gdp:comment', 'gdp:edit', 'gdp:status', 'gdp:moderate', 'gdp:secret_read', 'gdp:write', 'release:run'];
  const pw: Principal = { role: 'super_god', via: 'password', playerId: null };
  const svc = { role: 'never_gdp', via: 'token', playerId: null, serviceName: 'never' } as Principal;
  const denied = [who('player'), who('god'), who('super_god'), pw, svc, who('god', [g('infra:admin'), g('infra:write'), g('infra:read'), g('event:admin'), g('game:admin')])];
  for (const p of denied) for (const a of actions) ok(!can(p, a, res('infra')), `${p.role}/${p.via}/${(p.groups ?? []).length} must not ${a} on infra`);
  for (const a of actions) ok(can(who('a_god'), a, res('infra')), `a_god may ${a} on infra`);
  ok(!can({ role: 'a_god', via: 'password', playerId: null } as Principal, 'gdp:read', res('infra')), 'a password session is never an a_god');
  ok(can(who('super_god'), 'gdp:edit', res('game')) && can(pw, 'gdp:edit', res('event')), 'super_god and password keep every non-infra GDP');
  ok(!policies.some((p) => p.id.includes('infra')), 'no seed policy mentions infra');
});

test('never_gdp keeps game/feature/event access through the gdp:write alias, but not infra and not secrets', () => {
  const svc = { role: 'never_gdp', via: 'token', playerId: null, serviceName: 'never' } as Principal;
  for (const a of ['gdp:read', 'gdp:comment', 'gdp:edit', 'gdp:status', 'gdp:moderate']) ok(can(svc, a, res('game')) && can(svc, a, res('event')), `${a} via the alias`);
  ok(!can(svc, 'gdp:secret_read', res('event')) && !can(svc, 'gdp:read', res('infra')), 'no secrets, no infra');
});

if (failed) { console.error(`${failed} groups test(s) failed`); process.exitCode = 1; } else console.log('ok groups');
