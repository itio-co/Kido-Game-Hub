// Role policy: one vocabulary (the policy actions of lib/policies.ts), built-in grants in code, and the client can(). Run by `npm test`.
import { can } from '../src/modules/policy/permissions.ts';
import { effectiveAccess } from '../src/modules/god-mode/actAs.ts';
import { BUILTIN_ACTIONS, FEATURE_ACTIONS, GLOBAL_FEATURE_FLAGS, POLICY_ACTIONS, actionsFor, defaultActionsFor, evaluate, type Policy } from '../src/lib/policies.ts';

declare const process: { exitCode?: number };
let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
}
const ok = (cond: unknown, msg: string): void => { if (!cond) throw new Error(msg); };

const GOD_MENU = ['admin:access', 'inspect:use', 'wishes:create', 'wishes:read', 'lab:view'] as const;
const player = { role: 'player', via: 'token' as const, playerId: 'p1' };
const god = { role: 'god', via: 'token' as const, playerId: 'g1' };
const superGod = { role: 'super_god', via: 'token' as const, playerId: 's1' };
const seedGod: Policy = { id: 'pol_seed_god_pet', name: 'seed', effect: 'allow', subjects: [{ type: 'role', id: 'god' }], actions: ['god_pet:use', 'admin:access', 'inspect:use', 'wishes:create', 'wishes:read'], conditions: null, enabled: true, created_at: 0, updated_at: 0, updated_by: 'seed' };
const deny = (action: string): Policy => ({ ...seedGod, id: `deny_${action}`, effect: 'deny', actions: [action as never] });
const allow = (action: string, role: string): Policy => ({ ...seedGod, id: `allow_${action}`, subjects: [{ type: 'role', id: role }], actions: [action as never] });

test('lab:view is a registered policy action', () => {
  ok((POLICY_ACTIONS as readonly string[]).includes('lab:view'), 'in the catalog');
});

test('server: a god has lab:view by built-in grant with no D1 row; a player and a service do not', () => {
  ok(evaluate([], god, 'lab:view'), 'god, empty policy list');
  ok(!evaluate([], player, 'lab:view'), 'player');
  ok(!evaluate([], { ...god, serviceName: 'wish_grant' }, 'lab:view'), 'service account');
  ok(evaluate([], superGod, 'lab:view'), 'super god');
  ok(actionsFor(god, [seedGod]).includes('lab:view'), '/me lists it for a god');
  ok(!actionsFor(player, [seedGod]).includes('lab:view'), '/me never lists it for a player');
});

test('server: policies still narrow and extend the built-in grants', () => {
  ok(!evaluate([deny('lab:view')], god, 'lab:view'), 'a deny policy removes it');
  ok(evaluate([allow('lab:view', 'player')], player, 'lab:view'), 'a policy can grant it to players');
  ok(!evaluate([allow('lab:view', 'player')], god, 'rbac:manage'), 'rbac:manage stays ungrantable');
});

test('a player has none of the God menu actions by default; a god has the seeded ones plus lab:view', () => {
  for (const a of GOD_MENU) {
    ok(!can('player', a), `player ${a}`);
    ok(can('god', a), `god ${a}`);
    ok(can('super_god', a), `super_god ${a}`);
  }
  for (const role of [null, undefined, '', 'wish_grant', 'never_gdp', 'GOD']) ok(!can(role, 'lab:view'), `role ${String(role)} is a player`);
});

test('with the resolved actions, only what is in the list counts (a deny narrows, nothing widens)', () => {
  ok(can('god', 'lab:view', ['god_pet:use', 'lab:view']), 'listed');
  ok(!can('god', 'lab:view', ['god_pet:use']), 'a god whose list lacks it');
  ok(!can('god', 'lab:view', []) && !can('god', 'lab:view', null), 'empty list');
  ok(!can('player', 'lab:view', ['admin:access']), 'unrelated actions');
});

test('built-ins: players get none yet, nes-pbac + rules-admin + settings-admin flags exist, and a god default includes every flag', () => {
  ok(BUILTIN_ACTIONS.player.length === 0, 'nothing is public yet');
  ok(FEATURE_ACTIONS.join() === 'feature:groups,feature:github-link,feature:rules-admin,feature:settings-admin,feature:achievements-page,feature:settings-menu,feature:first-run-login,feature:share-every-game,feature:leaderboard-v2,feature:block-inapp-browser,feature:sticker-album,feature:back-stack,feature:case-02,feature:flow-editor,feature:wish-accepted-actions,feature:profile-admin,feature:kido-ui-screens,feature:corporate-connect', 'feature flags (0.11.0 + sticker album + case-02 + flow-editor + wish-accepted-actions + profile-admin)');
  for (const flag of FEATURE_ACTIONS) ok(!BUILTIN_ACTIONS.player.includes(flag), `${flag} is off for players`);
  ok(!defaultActionsFor('god').includes('rules:configure') && !defaultActionsFor('god').includes('minigame:configure') && !defaultActionsFor('god').includes('settings:configure'), 'configure actions are super_god only by default');
  ok(defaultActionsFor('super_god').includes('settings:configure') && defaultActionsFor('a_god').includes('settings:configure'), 'super_god and a_god configure settings');
  ok(defaultActionsFor('super_god').includes('rules:configure') && defaultActionsFor('a_god').includes('minigame:configure'), 'super_god and a_god have them');
  for (const flag of FEATURE_ACTIONS) ok(BUILTIN_ACTIONS.god.includes(flag) && defaultActionsFor('god').includes(flag), `${flag} on for god`);
});

test('global feature flags: waiting list is first, and is not a per-role FEATURE_ACTION', () => {
  ok(GLOBAL_FEATURE_FLAGS.includes('feature:referral-waiting-list'), 'waiting list flag is registered');
  ok(!(FEATURE_ACTIONS as readonly string[]).includes('feature:referral-waiting-list'), 'not a per-role grant');
});

test('view as player hides everything God-only; viewing as god keeps it; the real role keeps its own', () => {
  const real = { role: 'super_god' as const, actions: [...POLICY_ACTIONS] };
  const asPlayer = effectiveAccess(real, 'player');
  for (const a of GOD_MENU) ok(!can(asPlayer.role, a, asPlayer.actions), `acting as player: ${a}`);
  const asGod = effectiveAccess(real, 'god');
  for (const a of GOD_MENU) ok(can(asGod.role, a, asGod.actions), `acting as god: ${a}`);
  ok(!can(asGod.role, 'rbac:manage', asGod.actions), 'acting as god never has rbac:manage');
  const self = effectiveAccess(real, null);
  ok(can(self.role, 'lab:view', self.actions), 'real role keeps lab:view');
  const godReal = { role: 'god' as const, actions: ['god_pet:use', 'admin:access'] };
  ok(!can('god', 'lab:view', effectiveAccess(godReal, null).actions), 'a real list without lab:view stays without it (server deny)');
});

if (failed) process.exitCode = 1;
