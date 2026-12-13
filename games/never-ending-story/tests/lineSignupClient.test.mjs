// A LINE signup ticket the browser remembered must not pin the device to the name screen
// (nes-line-relogin-name-screen). Real lineAuth.ts; cloudSync / inviteStore / playerId are stubbed.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

const stubs = {
  './cloudSync': `export const apiCall = async () => globalThis.__reply;
    export const ensureToken = async () => false; export const pushNow = async () => {};
    export const switchPlayer = () => {};`,
  './inviteStore': 'export const notifyInviteGate = () => {}; export const readInviteCode = () => null;',
  './playerId': 'export const readPlayerId = () => ({ playerId: "p", nickname: null });',
};
const virtual = {
  name: 'stubs',
  resolveId(id) { return stubs[id] ? '\0stub:' + id : null; },
  load(id) { return id.startsWith('\0stub:') ? stubs[id.slice(6)] : null; },
};
const bundle = await rolldown({ input: 'src/lib/lineAuth.ts', platform: 'neutral', plugins: [virtual], external: [] });
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();

const map = new Map();
globalThis.localStorage = { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
const mod = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
const KEY = 'nesg.auth.lineSignup';
const store = (o) => map.set(KEY, JSON.stringify(o));
const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });

let pass = 0;
const test = async (name, fn) => { await fn(); pass++; console.log('ok -', name); };

await test('a fresh ticket is still offered (name screen after a LINE login)', () => {
  store({ ticket: 't1', suggestedName: 'หงวน', at: Date.now() - 60_000 });
  assert.deepEqual(mod.readLineSignup(), { ticket: 't1', suggestedName: 'หงวน' });
});
await test('a ticket older than the Worker keeps it is dropped, so the device is not stuck on the name screen', () => {
  store({ ticket: 't2', suggestedName: 'หงวน', at: Date.now() - 3 * 3600_000 });
  assert.equal(mod.readLineSignup(), null);
  assert.equal(map.has(KEY), false, 'removed from storage');
});
await test('a ticket saved without a timestamp is dropped', () => {
  store({ ticket: 't3', suggestedName: '' });
  assert.equal(mod.readLineSignup(), null);
});
for (const [status, error] of [[404, 'unknown'], [410, 'ticket-expired'], [409, 'already-linked']]) {
  await test('Worker ' + status + ' ' + error + ' clears the ticket and is reported as that error (not a name-rule error)', async () => {
    store({ ticket: 't4', suggestedName: 'หงวน', at: Date.now() });
    globalThis.__reply = reply(status, { ok: false, error });
    const out = await mod.completeLineName('t4', 'หงวน');
    assert.deepEqual(out, { ok: false, error });
    assert.equal(mod.readLineSignup(), null, 'ticket forgotten');
  });
}
await test('a bad-nickname 400 keeps the ticket so the player can fix the name', async () => {
  store({ ticket: 't5', suggestedName: '', at: Date.now() });
  globalThis.__reply = reply(400, { ok: false, error: 'bad nickname' });
  const out = await mod.completeLineName('t5', 'หงวน');
  assert.equal(out.ok, false);
  assert.equal(out.error, 'bad nickname');
  assert.ok(mod.readLineSignup(), 'ticket kept');
});
console.log(`lineSignupClient: ${pass} passed`);
