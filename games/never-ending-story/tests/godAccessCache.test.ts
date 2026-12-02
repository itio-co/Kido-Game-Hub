// Last-known God access cache: role + actions only, never a token. Run by `npm test`.
import { GOD_ACCESS_CACHE_KEY, parseCachedGodAccess, readCachedGodAccess, writeCachedGodAccess } from '../src/modules/god-mode/accessCache.ts';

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
function eq(a: unknown, b: unknown, msg: string): void {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`);
}

function mem() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    data,
  };
}

test('rejects missing, broken, or unknown-role cache rows', () => {
  eq(parseCachedGodAccess(null), null, 'empty');
  eq(parseCachedGodAccess('{'), null, 'broken json');
  eq(parseCachedGodAccess(JSON.stringify({ role: 'hacker', actions: ['god_pet:use'] })), null, 'unknown role');
  eq(parseCachedGodAccess(JSON.stringify({ role: 'god' })), null, 'no actions');
});

test('keeps string actions only', () => {
  eq(parseCachedGodAccess(JSON.stringify({ role: 'god', actions: ['god_pet:use', 1, ''] })), { role: 'god', actions: ['god_pet:use'] }, 'filter');
});

test('round-trips role and actions without a token field', () => {
  const store = mem();
  eq(readCachedGodAccess(store), null, 'empty store');
  writeCachedGodAccess({ role: 'super_god', actions: ['god_pet:use', 'admin:access'] }, store);
  if (!store.data.has(GOD_ACCESS_CACHE_KEY)) throw new Error('missing key');
  if (JSON.stringify(store.data.get(GOD_ACCESS_CACHE_KEY) ?? '').includes('token')) throw new Error('token leaked into cache');
  eq(readCachedGodAccess(store), { role: 'super_god', actions: ['god_pet:use', 'admin:access'] }, 'read');
  writeCachedGodAccess(null, store);
  eq(readCachedGodAccess(store), null, 'cleared');
});

if (failed) {
  console.error(`godAccessCache: ${failed} failed`);
  process.exitCode = 1;
} else {
  console.log('godAccessCache: 3 passed, 0 failed');
}
