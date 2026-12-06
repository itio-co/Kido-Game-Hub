// Role policy (src/lib/roles.ts): ordering, normalizing, who may change whom, and the lazy column heal. Run by `npm test`.
import { hasBetaAccess, isPlayerLike,  atLeast, checkRoleChange, ensureRoleColumns, isRole, normalizeRole, normalizeStoredRole, parseAGodIds, resolveRole, planSeedSuperGod, playerRoleByTokenHash, SEED_SUPER_GOD_PREFIX, withRoleColumns, type Principal, type RoleDb } from '../src/lib/roles.ts';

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

const password: Principal = { role: 'super_god', via: 'password', playerId: null };
const superToken: Principal = { role: 'super_god', via: 'token', playerId: 'super-player-01' };
const godToken: Principal = { role: 'god', via: 'token', playerId: 'god-player-0001' };
const playerToken: Principal = { role: 'player', via: 'token', playerId: 'plain-player-01' };
const target = (role: 'player' | 'beta_player' | 'god' | 'super_god' | 'a_god', registered = true) => ({ playerId: 'target-player-01', role, registered });

await test('roles are ordered player < god < super_god', () => {
  eq(atLeast('player', 'god'), false, 'player>=god');
  eq(atLeast('god', 'god'), true, 'god>=god');
  eq(atLeast('god', 'super_god'), false, 'god>=super');
  eq(atLeast('super_god', 'god'), true, 'super>=god');
});

await test('unknown stored values fall back to player', () => {
  eq(normalizeRole(undefined), 'player', 'undefined');
  eq(normalizeRole(null), 'player', 'null');
  eq(normalizeRole('admin'), 'player', 'admin');
  eq(normalizeRole('GOD'), 'player', 'case');
  eq(normalizeRole('super_god'), 'super_god', 'super');
  eq(isRole('god'), true, 'isRole');
  eq(isRole('root'), false, 'isRole root');
});

await test('password session promotes player to god and demotes back', () => {
  eq(checkRoleChange({ actor: password, target: target('player'), next: 'god' }), { ok: true, next: 'god', changed: true }, 'promote');
  eq(checkRoleChange({ actor: password, target: target('god'), next: 'player' }), { ok: true, next: 'player', changed: true }, 'demote');
});

await test('same role is a no-op', () => {
  eq(checkRoleChange({ actor: password, target: target('god'), next: 'god' }), { ok: true, next: 'god', changed: false }, 'noop');
});

await test('players and gods cannot change roles', () => {
  eq(checkRoleChange({ actor: playerToken, target: target('player'), next: 'god' }), { ok: false, error: 'not-allowed' }, 'player');
  eq(checkRoleChange({ actor: godToken, target: target('player'), next: 'god' }), { ok: false, error: 'not-allowed' }, 'god promotes');
  eq(checkRoleChange({ actor: godToken, target: target('god'), next: 'player' }), { ok: false, error: 'not-allowed' }, 'god demotes');
});

await test('a player token cannot change its own role', () => {
  const self = { playerId: superToken.playerId!, role: 'super_god' as const, registered: true };
  eq(checkRoleChange({ actor: superToken, target: self, next: 'player', confirmSuperGod: true }), { ok: false, error: 'self-change' }, 'self');
  const selfGod = { playerId: godToken.playerId!, role: 'god' as const, registered: true };
  eq(checkRoleChange({ actor: godToken, target: selfGod, next: 'super_god' }), { ok: false, error: 'not-allowed' }, 'god to super');
});

await test('a super god token or password session may grant and remove super_god', () => {
  eq(checkRoleChange({ actor: superToken, target: target('god'), next: 'super_god' }), { ok: true, next: 'super_god', changed: true }, 'token grants');
  eq(checkRoleChange({ actor: superToken, target: target('super_god'), next: 'god', confirmSuperGod: true, superGodCount: 2 }), { ok: true, next: 'god', changed: true }, 'token removes');
  eq(checkRoleChange({ actor: password, target: target('god'), next: 'super_god' }), { ok: true, next: 'super_god', changed: true }, 'password grants');
});

await test('bootstrap: a god may promote themself only when no super god exists', () => {
  const selfGod = { playerId: godToken.playerId!, role: 'god' as const, registered: true };
  eq(checkRoleChange({ actor: godToken, target: selfGod, next: 'super_god', superGodExists: false }), { ok: true, next: 'super_god', changed: true, bootstrap: true }, 'open');
  eq(checkRoleChange({ actor: godToken, target: selfGod, next: 'super_god', superGodExists: true }), { ok: false, error: 'not-allowed' }, 'closed by existing super');
  eq(checkRoleChange({ actor: godToken, target: selfGod, next: 'super_god' }), { ok: false, error: 'not-allowed' }, 'default closed');
  eq(checkRoleChange({ actor: godToken, target: target('player'), next: 'super_god', superGodExists: false }), { ok: false, error: 'not-allowed' }, 'cannot bootstrap someone else');
  eq(checkRoleChange({ actor: playerToken, target: { playerId: playerToken.playerId!, role: 'player', registered: true }, next: 'super_god', superGodExists: false }), { ok: false, error: 'not-allowed' }, 'plain player cannot');
});

await test('seed plan appoints a single matching player and skips otherwise', () => {
  eq(planSeedSuperGod([]), { action: 'skip-missing' }, 'none');
  const id = `${SEED_SUPER_GOD_PREFIX}-player-0001`;
  eq(planSeedSuperGod([{ playerId: id, role: 'player' }]), { action: 'appoint', playerId: id, from: 'player' }, 'appoint');
  eq(planSeedSuperGod([{ playerId: id, role: 'super_god' }]), { action: 'already', playerId: id }, 'already');
  eq(planSeedSuperGod([{ playerId: id, role: 'god' }, { playerId: `${SEED_SUPER_GOD_PREFIX}-other-0002`, role: 'player' }]).action, 'skip-ambiguous', 'two matches');
});

await test('a super god token can promote and demote ordinary players', () => {
  eq(checkRoleChange({ actor: superToken, target: target('player'), next: 'god' }).ok, true, 'promote');
  eq(checkRoleChange({ actor: superToken, target: target('god'), next: 'player' }).ok, true, 'demote');
});

await test('demoting a super god needs explicit confirmation', () => {
  eq(checkRoleChange({ actor: password, target: target('super_god'), next: 'god' }), { ok: false, error: 'confirm-required' }, 'no flag');
  eq(checkRoleChange({ actor: password, target: target('super_god'), next: 'god', confirmSuperGod: true, superGodCount: 2 }).ok, true, 'flag');
});

await test('the last super god cannot be demoted', () => {
  eq(checkRoleChange({ actor: password, target: target('super_god'), next: 'god', confirmSuperGod: true, superGodCount: 1 }), { ok: false, error: 'last-super-god' }, 'only one');
  eq(checkRoleChange({ actor: password, target: target('super_god'), next: 'god', confirmSuperGod: true }), { ok: false, error: 'last-super-god' }, 'count omitted fails closed');
  eq(checkRoleChange({ actor: password, target: target('super_god'), next: 'god', confirmSuperGod: true, superGodCount: 2 }).ok, true, 'two remain');
});


await test('unknown roles are rejected and unclaimed players cannot be promoted', () => {
  eq(checkRoleChange({ actor: password, target: target('player'), next: 'root' }), { ok: false, error: 'bad-role' }, 'root');
  eq(checkRoleChange({ actor: password, target: target('player'), next: undefined }), { ok: false, error: 'bad-role' }, 'undefined');
  eq(checkRoleChange({ actor: password, target: target('player', false), next: 'god' }), { ok: false, error: 'not-registered' }, 'unclaimed god');
  eq(checkRoleChange({ actor: password, target: target('player', false), next: 'super_god' }), { ok: false, error: 'not-registered' }, 'unclaimed super');
});

/** A D1 stand-in that starts without the role columns, like a database from before 0.6.40. */
function oldDb(): { db: RoleDb; log: string[]; hasColumns: () => boolean } {
  let cols = false;
  const log: string[] = [];
  const db: RoleDb = {
    prepare(sql: string) {
      const s = sql.replace(/\s+/g, ' ');
      return {
        bind() { return this; },
        async first<T>() {
          if (!cols) throw new Error('D1_ERROR: no such column: role');
          return { playerId: 'p-one-0001', role: 'god' } as T;
        },
        async run() {
          log.push(s);
          if (s.startsWith('ALTER TABLE players ADD COLUMN role TEXT')) {
            if (cols) throw new Error('D1_ERROR: duplicate column name: role');
            cols = true;
          } else if (s.startsWith('ALTER TABLE players ADD COLUMN') && !cols) {
            throw new Error('order');
          } else if (s.startsWith('ALTER TABLE players ADD COLUMN')) {
            throw new Error('D1_ERROR: duplicate column name: x');
          }
          return { meta: { changes: 0 } };
        },
      };
    },
  };
  return { db, log, hasColumns: () => cols };
}

await test('a database without role columns is healed on first read, once', async () => {
  const { db, log, hasColumns } = oldDb();
  eq(await playerRoleByTokenHash(db, 'hash'), { playerId: 'p-one-0001', role: 'god' }, 'role read after heal');
  eq(hasColumns(), true, 'columns added');
  const adds = log.filter((l) => l.startsWith('ALTER')).length;
  eq(adds, 3, 'three ALTERs');
  await playerRoleByTokenHash(db, 'hash');
  eq(log.filter((l) => l.startsWith('ALTER')).length, 3, 'no more ALTERs on the happy path');
});

await test('ensureRoleColumns can run again and ignores duplicate columns', async () => {
  const { db } = oldDb();
  await ensureRoleColumns(db);
  await ensureRoleColumns(db);
});

await test('other database errors are not swallowed', async () => {
  let threw = false;
  try { await withRoleColumns({ prepare: () => { throw new Error('boom'); } } as unknown as RoleDb, async () => { throw new Error('boom'); }); } catch { threw = true; }
  eq(threw, true, 'rethrown');
});

const aGod: Principal = { role: 'a_god', via: 'token', playerId: 'agod0000-1111-2222-3333-444455556666' };

await test('a_god ranks above super_god and is never a stored role', () => {
  eq(atLeast('a_god', 'super_god'), true, 'a_god>=super');
  eq(atLeast('super_god', 'a_god'), false, 'super>=a_god');
  eq(normalizeRole('a_god'), 'a_god', 'server-sent role');
  eq(normalizeStoredRole('a_god'), 'player', 'stored a_god is not honoured');
  eq(normalizeStoredRole('super_god'), 'super_god', 'stored super_god');
});

await test('NES_A_GOD_IDS: full ids only, trimmed; empty or missing gives none', () => {
  eq([...parseAGodIds(' agod0000-1111-2222-3333-444455556666 , 1eebd11c ,bad id!,')], ['agod0000-1111-2222-3333-444455556666'], 'parsed');
  eq(parseAGodIds('').size, 0, 'empty');
  eq(parseAGodIds(undefined).size, 0, 'missing');
  const ids = parseAGodIds('agod0000-1111-2222-3333-444455556666');
  eq(resolveRole('player', 'agod0000-1111-2222-3333-444455556666', ids), 'a_god', 'listed');
  eq(resolveRole('super_god', 'someone-else-000000000000000000000', ids), 'super_god', 'not listed');
  eq(resolveRole('a_god', 'someone-else-000000000000000000000', ids), 'player', 'stored a_god ignored');
});

await test('a_god only: granting or revoking god / super_god when an a_god is configured', () => {
  const on = { aGodConfigured: true, superGodCount: 1 };
  eq(checkRoleChange({ actor: superToken, target: target('player'), next: 'god', ...on }), { ok: false, error: 'a-god-only' }, 'super cannot promote');
  eq(checkRoleChange({ actor: password, target: target('god'), next: 'player', ...on }), { ok: false, error: 'a-god-only' }, 'password cannot demote');
  eq(checkRoleChange({ actor: aGod, target: target('player'), next: 'super_god', ...on }), { ok: true, next: 'super_god', changed: true }, 'a_god promotes');
  eq(checkRoleChange({ actor: aGod, target: target('super_god'), next: 'god', confirmSuperGod: true, ...on }), { ok: true, next: 'god', changed: true }, 'a_god demotes the last super');
  eq(checkRoleChange({ actor: aGod, target: target('player'), next: 'a_god', ...on }), { ok: false, error: 'bad-role' }, 'a_god is not grantable');
  eq(checkRoleChange({ actor: superToken, target: target('a_god'), next: 'player', ...on }), { ok: false, error: 'a-god-locked' }, 'a_god locked');
  eq(checkRoleChange({ actor: godToken, target: { playerId: godToken.playerId!, role: 'god', registered: true }, next: 'super_god', superGodExists: false, aGodConfigured: true }), { ok: false, error: 'not-allowed' }, 'no bootstrap with an a_god');
  // Not configured: unchanged (super_god manages god and super_god).
  eq(checkRoleChange({ actor: superToken, target: target('player'), next: 'god', superGodCount: 1 }), { ok: true, next: 'god', changed: true }, 'super promotes without a_god');
});

await test('beta_player is a stored play role at the same rank as player, and hasBetaAccess includes God roles', () => {
  eq(isPlayerLike('player'), true, 'player');
  eq(isPlayerLike('beta_player'), true, 'beta');
  eq(isPlayerLike('god'), false, 'god');
  eq(atLeast('beta_player', 'player'), true, 'beta >= player');
  eq(atLeast('beta_player', 'god'), false, 'beta >= god');
  eq(hasBetaAccess('beta_player'), true, 'beta can play');
  eq(hasBetaAccess('player'), false, 'plain player cannot');
  eq(hasBetaAccess('god'), true, 'god can play');
  eq(hasBetaAccess('super_god'), true, 'super can play');
  eq(hasBetaAccess('a_god'), true, 'a_god can play');
  eq(normalizeRole('beta_player'), 'beta_player', 'normalize');
  eq(normalizeStoredRole('beta_player'), 'beta_player', 'stored');
});

await test('a god may grant or revoke beta_player on a registered player, but cannot promote to god', () => {
  const god: Principal = { role: 'god', via: 'token', playerId: 'god-player-01' };
  eq(checkRoleChange({ actor: god, target: target('player'), next: 'beta_player' }), { ok: true, next: 'beta_player', changed: true }, 'grant');
  eq(checkRoleChange({ actor: god, target: target('beta_player'), next: 'player' }).ok, true, 'revoke');
  eq(checkRoleChange({ actor: god, target: target('player'), next: 'god' }), { ok: false, error: 'not-allowed' }, 'cannot promote');
  eq(checkRoleChange({ actor: { role: 'player', via: 'token', playerId: 'plain-player-01' }, target: target('player'), next: 'beta_player' }), { ok: false, error: 'not-allowed' }, 'player cannot grant');
  eq(checkRoleChange({ actor: { role: 'super_god', via: 'token', playerId: 'super-player-01' }, target: target('player'), next: 'beta_player' }).ok, true, 'super can grant');
  eq(checkRoleChange({ actor: god, target: target('player'), next: 'beta_player', aGodConfigured: true }), { ok: true, next: 'beta_player', changed: true }, 'grant still ok when a_god is configured');
  eq(checkRoleChange({ actor: god, target: target('beta_player'), next: 'player', aGodConfigured: true }).ok, true, 'revoke still ok when a_god is configured');
  eq(checkRoleChange({ actor: god, target: target('player'), next: 'god', aGodConfigured: true }), { ok: false, error: 'not-allowed' }, 'god still cannot promote');
  eq(checkRoleChange({ actor: { role: 'super_god', via: 'token', playerId: 'super-player-01' }, target: target('player'), next: 'god', aGodConfigured: true }), { ok: false, error: 'a-god-only' }, 'super promote still a-god-only');
  eq(checkRoleChange({ actor: god, target: target('player', false), next: 'beta_player' }), { ok: false, error: 'not-allowed' }, 'god cannot grant beta to unclaimed');
  eq(checkRoleChange({ actor: { role: 'super_god', via: 'token', playerId: 'super-player-01' }, target: target('player', false), next: 'beta_player' }), { ok: false, error: 'not-registered' }, 'super cannot grant beta to unclaimed');
});


if (failed) process.exitCode = 1;
else console.log('roles: all tests passed');
