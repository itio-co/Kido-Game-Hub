/**
 * Dual-read a Worker secret: the classic secret_text string on env.X first, then
 * a Cloudflare Secrets Store binding env.X_STORE.get() if the string is missing.
 * Binding names stay different (e.g. GOD_ADMIN_PASSWORD vs GOD_ADMIN_PASSWORD_STORE)
 * because one Worker version cannot reuse a name for two binding types.
 * Never log or return these values from a helper that prints.
 */
export type SecretStoreBinding = { get(): Promise<string | null | undefined> };

export type WorkerSecretName = 'GOD_ADMIN_PASSWORD' | 'STREAK_TOKEN_KEY' | 'GOOGLE_BOOKS_API_KEY';

export type WorkerSecretEnv = {
  GOD_ADMIN_PASSWORD?: string;
  GOD_ADMIN_PASSWORD_STORE?: SecretStoreBinding;
  STREAK_TOKEN_KEY?: string;
  STREAK_TOKEN_KEY_STORE?: SecretStoreBinding;
  /** books 2.0.0: Google Books API key (search + volume lookups). Secrets Store secret name NES_GOOGLE_BOOKS_API_KEY. */
  GOOGLE_BOOKS_API_KEY?: string;
  GOOGLE_BOOKS_API_KEY_STORE?: SecretStoreBinding;
};

/** One Secrets Store read per isolate per binding; the value is never logged. Holds the resolved value only: sharing a pending Promise across requests can fail in Workers. */
const storeMemo = new WeakMap<object, string>();

export async function readWorkerSecret(env: WorkerSecretEnv, name: WorkerSecretName): Promise<string | undefined> {
  const direct = env[name];
  if (typeof direct === 'string' && direct.length > 0) return direct;
  const store = env[`${name}_STORE`];
  if (store && typeof store.get === 'function') {
    const hit = storeMemo.get(store);
    if (hit) return hit;
    const value = await store.get();
    if (typeof value !== 'string' || value.length === 0) return undefined;
    storeMemo.set(store, value);
    return value;
  }
  return undefined;
}
