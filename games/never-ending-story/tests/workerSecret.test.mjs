import assert from 'node:assert/strict';
import { readWorkerSecret } from '../src/lib/workerSecret.ts';

const store = (value) => ({ get: async () => value });

assert.equal(await readWorkerSecret({ GOD_ADMIN_PASSWORD: 'from-text' }, 'GOD_ADMIN_PASSWORD'), 'from-text');
assert.equal(
  await readWorkerSecret({ GOD_ADMIN_PASSWORD: 'from-text', GOD_ADMIN_PASSWORD_STORE: store('from-store') }, 'GOD_ADMIN_PASSWORD'),
  'from-text',
  'secret_text wins when both are set',
);
assert.equal(await readWorkerSecret({ GOD_ADMIN_PASSWORD_STORE: store('from-store') }, 'GOD_ADMIN_PASSWORD'), 'from-store');
assert.equal(await readWorkerSecret({ GOD_ADMIN_PASSWORD: '', GOD_ADMIN_PASSWORD_STORE: store('from-store') }, 'GOD_ADMIN_PASSWORD'), 'from-store');
assert.equal(await readWorkerSecret({}, 'GOD_ADMIN_PASSWORD'), undefined);
assert.equal(await readWorkerSecret({ GOD_ADMIN_PASSWORD_STORE: store('') }, 'GOD_ADMIN_PASSWORD'), undefined);
assert.equal(await readWorkerSecret({ GOD_ADMIN_PASSWORD_STORE: store(null) }, 'GOD_ADMIN_PASSWORD'), undefined);
assert.equal(await readWorkerSecret({ STREAK_TOKEN_KEY: 'k' }, 'STREAK_TOKEN_KEY'), 'k');
assert.equal(await readWorkerSecret({ STREAK_TOKEN_KEY_STORE: store('sk') }, 'STREAK_TOKEN_KEY'), 'sk');
assert.equal(await readWorkerSecret({ GOOGLE_BOOKS_API_KEY: 'gk' }, 'GOOGLE_BOOKS_API_KEY'), 'gk');
assert.equal(await readWorkerSecret({ GOOGLE_BOOKS_API_KEY_STORE: store('gks') }, 'GOOGLE_BOOKS_API_KEY'), 'gks', 'books key from Secrets Store');
let storeReads = 0;
const counted = { get: async () => { storeReads += 1; return 'from-store'; } };
assert.equal(await readWorkerSecret({ GOD_ADMIN_PASSWORD_STORE: counted }, 'GOD_ADMIN_PASSWORD'), 'from-store');
assert.equal(await readWorkerSecret({ GOD_ADMIN_PASSWORD_STORE: counted }, 'GOD_ADMIN_PASSWORD'), 'from-store');
assert.equal(storeReads, 1, 'Secrets Store is read once per isolate binding');
console.log('workerSecret: ok (secret_text first, then Secrets Store binding)');
