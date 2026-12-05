import { settleLogin } from '../src/modules/god-mode/loginResult.ts';
import { PROBE_RETRY_MS, probeWithRetry } from '../src/modules/god-mode/accessRetry.ts';

declare const process: { exitCode?: number };
let failed = 0;
function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(fn)
    .then(() => console.log(`ok ${name}`))
    .catch((e: Error) => {
      failed++;
      console.error(`FAIL ${name}: ${e.message}`);
    });
}
function ok(c: boolean, msg: string): void {
  if (!c) throw new Error(msg);
}

type P = { kind: 'ok' | 'denied' | 'error' };
const seq = (...kinds: P['kind'][]) => {
  let n = 0;
  return { probe: async (): Promise<P> => ({ kind: kinds[Math.min(n++, kinds.length - 1)] }), calls: () => n };
};
const waits: number[] = [];
const noWait = async (ms: number): Promise<void> => { waits.push(ms); };

await test('retry: an error is retried after a short wait, then the ok answer wins', async () => {
  waits.length = 0;
  const s = seq('error', 'error', 'ok');
  const r = await probeWithRetry(s.probe, PROBE_RETRY_MS, noWait);
  ok(r.kind === 'ok' && s.calls() === 3, `calls ${s.calls()}`);
  ok(waits.join() === PROBE_RETRY_MS.join(), `waits ${waits.join()}`);
  ok(PROBE_RETRY_MS.reduce((a, b) => a + b, 0) <= 1500, 'retries finish within about a second');
});

await test('retry: ok and denied are final, no retry', async () => {
  for (const kind of ['ok', 'denied'] as const) {
    const s = seq(kind);
    const r = await probeWithRetry(s.probe, PROBE_RETRY_MS, noWait);
    ok(r.kind === kind && s.calls() === 1, `${kind} calls ${s.calls()}`);
  }
});

await test('retry: gives up after the last wait and reports the error', async () => {
  const s = seq('error');
  const r = await probeWithRetry(s.probe, PROBE_RETRY_MS, noWait);
  ok(r.kind === 'error' && s.calls() === PROBE_RETRY_MS.length + 1, `calls ${s.calls()}`);
});

await test('login result carries role + actions when the server sends them', async () => {
  const r = await settleLogin(async () => ({ role: 'super_god', actions: ['god_pet:use', 'admin:access', 7] }));
  ok(r.ok === true && r.access?.role === 'super_god', 'role');
  ok(r.ok === true && r.access?.actions.join() === 'god_pet:use,admin:access', 'actions keep strings only');
});

await test('login result without a body (older server) is still ok', async () => {
  const r = await settleLogin(async () => undefined);
  ok(r.ok === true && r.access === undefined, 'no access');
});

await test('login failure stays a failure', async () => {
  const r = await settleLogin(async () => { throw { code: 'bad-password', data: { attemptsLeft: 3 } }; });
  ok(r.ok === false && r.code === 'bad-password' && r.attemptsLeft === 3, 'bad password');
});

if (failed) process.exitCode = 1;
