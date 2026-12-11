// Policy evaluator (src/lib/policies.ts): deny wins, super-god bypass, conditions, seed actions. Run by `npm test`.
import {
  GOD_SEED_ACTIONS,
  POLICY_ACTIONS,
  actionsFor,
  can,
  conditionsMatch,
  evaluate,
  parseActions,
  parseSubjects,
  subjectMatches,
  validateCondition,
  type Policy,
  type PolicyAction,
} from '../src/lib/policies.ts';
import type { Principal } from '../src/lib/roles.ts';

declare const process: { exitCode?: number };
let failed = 0;
async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    console.log(`ok ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}: ${(e as Error).message}`);
  }
}
function eq(a: unknown, b: unknown, msg: string): void {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`);
}

const god: Principal = { role: 'god', via: 'token', playerId: 'god-player-0001' };
const player: Principal = { role: 'player', via: 'token', playerId: 'plain-player-01' };
const superTok: Principal = { role: 'super_god', via: 'token', playerId: 'super-player-01' };
const password: Principal = { role: 'super_god', via: 'password', playerId: null };

function pol(partial: Partial<Policy> & Pick<Policy, 'effect' | 'subjects' | 'actions'>): Policy {
  return {
    id: partial.id ?? 'pol_test',
    name: partial.name ?? 't',
    effect: partial.effect,
    subjects: partial.subjects,
    actions: partial.actions,
    conditions: partial.conditions ?? null,
    enabled: partial.enabled ?? true,
    created_at: 1,
    updated_at: 1,
    updated_by: 'test',
  };
}

const allowGodPet = pol({
  id: 'pol_seed_god_pet',
  name: 'GOD Pet',
  effect: 'allow',
  subjects: [{ type: 'role', id: 'god' }, { type: 'role', id: 'super_god' }],
  actions: ['god_pet:use'],
});
const allowGodAdmin = pol({
  id: 'pol_seed_god_admin',
  name: 'God admin',
  effect: 'allow',
  subjects: [{ type: 'role', id: 'god' }],
  actions: GOD_SEED_ACTIONS,
});
const seed = [allowGodPet, allowGodAdmin];

await test('deny wins over a matching allow', () => {
  const policies = [
    allowGodPet,
    pol({ effect: 'deny', subjects: [{ type: 'role', id: 'god' }], actions: ['god_pet:use'] }),
  ];
  eq(can(god, 'god_pet:use', null, policies), false, 'deny wins');
  eq(can(superTok, 'god_pet:use', null, policies), true, 'super still allowed');
});

await test('super_god bypasses a deny-all policy', () => {
  const denyAll = pol({
    effect: 'deny',
    subjects: [{ type: 'role', id: 'god' }, { type: 'role', id: 'super_god' }, { type: 'role', id: 'player' }],
    actions: POLICY_ACTIONS.filter((a) => a !== 'rbac:manage') as PolicyAction[],
  });
  eq(can(superTok, 'dashboard:read', null, [denyAll]), true, 'token super');
  eq(can(password, 'dashboard:read', null, [denyAll]), true, 'password');
  eq(can(god, 'dashboard:read', null, [denyAll]), false, 'god denied');
});

await test('password session bypasses even if role were player', () => {
  const weird: Principal = { role: 'player', via: 'password', playerId: null };
  eq(can(weird, 'rbac:manage', null, []), true, 'via password');
});

await test('empty conditions always match when subject and action match', () => {
  eq(can(god, 'god_pet:use', null, seed), true, 'pet');
  eq(can(player, 'god_pet:use', null, seed), false, 'player default deny');
});

await test('resource.owner eq principal.id', () => {
  const own = pol({
    effect: 'allow',
    subjects: [{ type: 'role', id: 'god' }],
    actions: ['wishes:read'],
    conditions: { all: [{ attr: 'resource.owner', op: 'eq', value: 'principal.id' }] },
  });
  eq(can(god, 'wishes:read', { owner: 'god-player-0001' }, [own]), true, 'own');
  eq(can(god, 'wishes:read', { owner: 'other-player-0001' }, [own]), false, 'other');
  eq(can(god, 'wishes:read', null, [own]), false, 'missing resource is not a match');
});

await test('unknown attr does not match (fail closed for that policy)', () => {
  const bad = { all: [{ attr: 'resource.unknown', op: 'eq', value: 'x' }] };
  eq(validateCondition(bad).ok, false, 'rejected at validate');
  eq(conditionsMatch(bad as never, god, { owner: 'x' }), false, 'not matched');
});

await test('default deny when nothing matches', () => {
  eq(can(god, 'users:set_role', null, seed), false, 'god cannot set_role');
  eq(can(player, 'admin:access', null, seed), false, 'player');
  eq(evaluate([], god, 'dashboard:read'), false, 'empty list');
});

await test('rbac:manage is false for god even if an allow policy exists', () => {
  const sneak = pol({
    effect: 'allow',
    subjects: [{ type: 'role', id: 'god' }],
    actions: ['rbac:manage'] as unknown as PolicyAction[],
  });
  eq(can(god, 'rbac:manage', null, [sneak]), false, 'not grantable');
  eq(can(superTok, 'rbac:manage', null, [sneak]), true, 'super bypass');
  eq(parseActions(['rbac:manage']), null, 'rejected on save');
});

await test('seed actions match the 0.8.2 god access matrix', () => {
  const allowed = [
    'god_pet:use', 'admin:access', 'inspect:use', 'dashboard:read',
    'users:read', 'users:rename', 'users:delete',
    'wishes:create', 'wishes:read', 'wishes:moderate', 'wishes:mark_read',
    'games:read', 'events:read', 'modules:read', 'runs:delete',
    'snapshots:read', 'snapshots:write', 'shares:read',
  ];
  const denied = ['users:set_role', 'users:merge', 'audit:read', 'accounts:manage', 'wishes:set_progress', 'wishes:set_released', 'rbac:manage'];
  // `lab:view` is a built-in grant in code (BUILTIN_ACTIONS), not part of the seeded policies; it is checked in policy.test.ts.
  // `feature:*` flags are built-ins too (a god has them by default; nes-pbac: feature:groups, feature:github-link).
  const got = actionsFor(god, seed).filter((a) => a !== 'lab:view' && !a.startsWith('feature:'));
  eq(got.slice().sort(), allowed.slice().sort(), 'god actions');
  for (const a of denied) eq(can(god, a, null, seed), false, `deny ${a}`);
  for (const a of POLICY_ACTIONS) eq(can(superTok, a, null, seed), true, `super ${a}`);
  eq(actionsFor(player, seed), [], 'player none');
});

await test('user subject matches only that player', () => {
  const one = pol({
    effect: 'allow',
    subjects: [{ type: 'user', id: 'god-player-0001' }],
    actions: ['inspect:use'],
  });
  eq(subjectMatches(one.subjects, god), true, 'same id');
  eq(can({ role: 'player', via: 'token', playerId: 'god-player-0001' }, 'inspect:use', null, [one]), true, 'player id');
  eq(can({ role: 'god', via: 'token', playerId: 'someone-else-0001' }, 'inspect:use', null, [one]), false, 'other');
});

await test('disabled policies are ignored', () => {
  const off = pol({ effect: 'allow', subjects: [{ type: 'role', id: 'player' }], actions: ['inspect:use'], enabled: false });
  eq(can(player, 'inspect:use', null, [off]), false, 'disabled');
});

await test('time.hour UTC gte/lte window', () => {
  const window = pol({
    effect: 'allow',
    subjects: [{ type: 'role', id: 'god' }],
    actions: ['games:read'],
    conditions: { all: [{ attr: 'time.hour', op: 'gte', value: 9 }, { attr: 'time.hour', op: 'lte', value: 17 }] },
  });
  const nine = Date.UTC(2026, 0, 15, 9, 0, 0);
  const eight = Date.UTC(2026, 0, 15, 8, 0, 0);
  eq(can(god, 'games:read', null, [window], nine), true, '09:00 UTC');
  eq(can(god, 'games:read', null, [window], eight), false, '08:00 UTC');
});

await test('any vs all combinator and in/not_in/neq', () => {
  const any = { any: [{ attr: 'principal.role' as const, op: 'eq' as const, value: 'player' }, { attr: 'principal.id' as const, op: 'eq' as const, value: 'god-player-0001' }] };
  eq(conditionsMatch(any, god, null), true, 'any id');
  const notIn = { all: [{ attr: 'principal.role' as const, op: 'not_in' as const, value: ['player', 'visitor'] }] };
  eq(conditionsMatch(notIn, god, null), true, 'not_in');
  const neq = { all: [{ attr: 'principal.role' as const, op: 'neq' as const, value: 'player' }] };
  eq(conditionsMatch(neq, god, null), true, 'neq');
  eq(conditionsMatch(neq, player, null), false, 'neq player');
});

await test('parseSubjects and parseActions reject junk', () => {
  eq(parseSubjects('[]'), null, 'empty');
  eq(parseSubjects([{ type: 'role', id: 'god' }])?.length, 1, 'ok');
  eq(parseSubjects([{ type: 'service', id: 'never-gdp' }])?.length, 1, 'service subject');
  eq(parseSubjects([{ type: 'group', id: 'bots' }]), null, 'unknown type');
  eq(parseActions(['dashboard:read', 'nope']), null, 'unknown action');
  eq(parseActions(['dashboard:read'])?.[0], 'dashboard:read', 'ok action');
  eq(parseActions(['wishes:read_accepted'])?.[0], 'wishes:read_accepted', 'accepted-only action');
});

await test('service subject matches by account name and is not a super-god bypass', () => {
  const bot: Principal = { role: 'never_gdp', via: 'token', playerId: null, serviceName: 'never-gdp' };
  const gdp = pol({
    effect: 'allow',
    subjects: [{ type: 'role', id: 'never_gdp' }],
    actions: ['gdp:read', 'gdp:comment', 'gdp:write'],
  });
  const named = pol({
    effect: 'allow',
    subjects: [{ type: 'service', id: 'never-gdp' }],
    actions: ['gdp:comment'],
  });
  const wish = pol({
    effect: 'allow',
    subjects: [{ type: 'role', id: 'wish_grant' }],
    actions: ['wishes:read_accepted'],
  });
  eq(can(bot, 'gdp:write', null, [gdp]), true, 'role never_gdp');
  eq(can(bot, 'gdp:comment', null, [named]), true, 'service name');
  eq(can(bot, 'gdp:comment', null, [pol({ effect: 'allow', subjects: [{ type: 'service', id: 'service:never-gdp' }], actions: ['gdp:comment'] })]), true, 'service: prefix');
  eq(can(bot, 'wishes:read_accepted', null, [wish]), false, 'other role');
  eq(can({ role: 'god', via: 'token', playerId: 'god-player-0001' }, 'gdp:write', null, [gdp]), false, 'player is not a service role');
  const sneak: Principal = { role: 'super_god', via: 'token', playerId: null, serviceName: 'never-gdp' };
  eq(can(sneak, 'rbac:manage', null, []), false, 'service name blocks super bypass');
  eq(can(sneak, 'dashboard:read', null, []), false, 'deny by default');
});


await test('a policy subject role=player also matches beta_player, and not God roles', () => {
  const allow = [pol({ effect: 'allow', subjects: [{ type: 'role', id: 'player' }], actions: ['inspect:use'] })];
  const beta: Principal = { role: 'beta_player', via: 'token', playerId: 'beta-player-01' };
  eq(can(beta, 'inspect:use', null, allow), true, 'beta matches player subject');
  eq(can(player, 'inspect:use', null, allow), true, 'player still matches');
  eq(can(god, 'inspect:use', null, allow), false, 'god does not match a player subject');
});

if (failed) process.exitCode = 1;
else console.log('policies unit: deny-wins, bypass, conditions, seed matrix passed');
