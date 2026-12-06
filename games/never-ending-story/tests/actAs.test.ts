// "Act as another role": lower roles only, view-only, never an escalation. Run by `npm test`.
import { ACT_AS_KEY, actAsOptions, effectiveAccess, readActAs, validActAs, writeActAs } from '../src/modules/god-mode/actAs.ts';
import { hasGodPet } from '../src/modules/god-mode/floatState.ts';
import { GOD_SEED_ACTIONS } from '../src/lib/policies.ts';

declare const process: { exitCode?: number };
let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
}
const ok = (cond: unknown, msg: string): void => { if (!cond) throw new Error(msg); };
const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

test('options are only the roles below the real one, from the roles that already exist', () => {
  ok(JSON.stringify(actAsOptions('super_god')) === '["player","god"]', 'super_god acts as player or god');
  ok(JSON.stringify(actAsOptions('a_god')) === '["player","god","super_god"]', 'a_god acts as player, god or super_god');
  ok(JSON.stringify(actAsOptions('god')) === '["player"]', 'god acts as player');
  ok(actAsOptions('player').length === 0 && actAsOptions(null).length === 0 && actAsOptions('wish_grant').length === 0, 'player, none and unknown roles have no options');
});

test('an acting role never goes up or sideways', () => {
  ok(validActAs('player', 'god') === 'player', 'down is fine');
  ok(validActAs('god', 'god') === null, 'same role is not acting');
  ok(validActAs('super_god', 'god') === null, 'up is refused');
  ok(validActAs('god', 'player') === null && validActAs('player', null) === null, 'a player or nobody cannot act');
  ok(validActAs('admin', 'super_god') === null && validActAs(undefined, 'god') === null, 'junk is refused');
});

test('effective access: player has nothing, god is capped by the real actions and the god seed', () => {
  const real = { role: 'super_god' as const, actions: ['god_pet:use', 'admin:access', 'users:set_role', 'rbac:manage', 'gdp:write'] };
  ok(effectiveAccess(real, null).actions.length === real.actions.length, 'not acting: real access');
  const asPlayer = effectiveAccess(real, 'player');
  ok(asPlayer.role === 'player' && asPlayer.actions.length === 0 && !hasGodPet(asPlayer.actions), 'player: no God pet');
  const asGod = effectiveAccess(real, 'god');
  ok(asGod.role === 'god' && hasGodPet(asGod.actions), 'god keeps the pet');
  ok(!asGod.actions.includes('users:set_role') && !asGod.actions.includes('rbac:manage') && !asGod.actions.includes('gdp:write'), 'god does not get super-god-only actions');
  ok(asGod.actions.every((a) => real.actions.includes(a) && (GOD_SEED_ACTIONS as string[]).concat(['gdp:read', 'gdp:comment']).includes(a)), 'never more than the real session');
  const god = effectiveAccess({ role: 'god', actions: ['god_pet:use'] }, 'super_god');
  ok(god.role === 'god' && hasGodPet(god.actions), 'an escalation request is ignored');
});

test('stored in the session store only, and dropped when no longer below the real role', () => {
  const store = mem();
  writeActAs(store, 'player');
  ok(store.getItem(ACT_AS_KEY) === 'player' && readActAs(store, 'god') === 'player', 'round trip');
  ok(readActAs(store, 'player') === null, 'a real player ignores a stored value');
  writeActAs(store, null);
  ok(store.getItem(ACT_AS_KEY) === null, 'cleared');
});

process.exitCode = failed ? 1 : 0;
