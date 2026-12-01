import { isAccessDenied, parseGodAccess } from '../src/modules/god-mode/accessParse.ts';
import { godFloatVisible, hasGodPet } from '../src/modules/god-mode/floatState.ts';
import { GOD_STAY_OUT_KEY, readStayOut, writeStayOut } from '../src/lib/godStayOut.ts';
import { GOD_PASSWORD_SESSION_KEY, godRequestHeaders, usingPasswordSession } from '../src/modules/god/authHeaders.ts';

declare const process: { exitCode?: number };
let failed = 0;
function test(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}: ${(e as Error).message}`);
  }
}
function ok(c: boolean, msg: string): void {
  if (!c) throw new Error(msg);
}

test('the bubble shows for god_pet:use unless the toggle is off or the tab stayed out', () => {
  ok(hasGodPet(['god_pet:use', 'inspect:use']) === true, 'pet');
  ok(hasGodPet(['admin:access']) === false, 'admin is not the pet');
  ok(godFloatVisible(true, true, false) === true, 'shown');
  ok(godFloatVisible(true, false, false) === false, 'explicit off');
  ok(godFloatVisible(false, true, false) === false, 'player without pet');
  ok(godFloatVisible(true, true, true) === false, 'stay-out after logout');
});

test('401 and 403 hide the bubble; other statuses do not', () => {
  ok(isAccessDenied(401) === true, '401');
  ok(isAccessDenied(403) === true, '403');
  ok(isAccessDenied(0) === false, 'network');
  ok(isAccessDenied(500) === false, 'server');
  ok(isAccessDenied(200) === false, 'ok');
});

test('parseGodAccess reads role and actions and never invents a super_god role', () => {
  const empty = parseGodAccess({});
  ok(empty.role === 'player' && empty.actions.length === 0, JSON.stringify(empty));
  const pet = parseGodAccess({ role: 'god', actions: ['god_pet:use', 1, 'admin:access'] });
  ok(pet.role === 'god' && pet.actions.join() === 'god_pet:use,admin:access', JSON.stringify(pet));
  const weird = parseGodAccess({ role: 'root', actions: 'all' });
  ok(weird.role === 'player' && weird.actions.length === 0, 'unknown role is player');
});

test('the stay-out flag lives in session storage under a fixed key', () => {
  const mem = new Map<string, string>();
  const read = (key: string) => mem.get(key) ?? null;
  const write = (key: string, value: string) => { mem.set(key, value); };
  const remove = (key: string) => { mem.delete(key); };
  ok(readStayOut(read) === false, 'default off');
  writeStayOut(write, remove, true);
  ok(mem.get(GOD_STAY_OUT_KEY) === '1', 'stored');
  ok(readStayOut(read) === true, 'on');
  writeStayOut(write, remove, false);
  ok(mem.has(GOD_STAY_OUT_KEY) === false, 'cleared');
  ok(readStayOut(read) === false, 'off again');
});

test('after a password login the God client omits the player bearer so the cookie can act as break-glass', () => {
  const player = { authorization: 'Bearer fake-test-token-not-real' };
  const withToken = godRequestHeaders(player, false);
  ok(withToken.authorization === 'Bearer fake-test-token-not-real', 'token sent by default');
  const cookieOnly = godRequestHeaders(player, true);
  ok(cookieOnly.authorization === undefined, 'bearer omitted after password login');
  ok(cookieOnly['content-type'] === 'application/json', 'json');
  const mem = new Map<string, string>([[GOD_PASSWORD_SESSION_KEY, '1']]);
  ok(usingPasswordSession((key) => mem.get(key) ?? null) === true, 'flag on');
  ok(usingPasswordSession(() => null) === false, 'flag off');
});

if (failed) process.exitCode = 1;
