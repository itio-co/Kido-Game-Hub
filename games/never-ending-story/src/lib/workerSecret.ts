/**
 * Dual-read a Worker secret: the classic secret_text string on env.X first, then
 * a Cloudflare Secrets Store binding env.X_STORE.get() if the string is missing.
 * Binding names stay different (e.g. GOD_ADMIN_PASSWORD vs GOD_ADMIN_PASSWORD_STORE)
 * because one Worker version cannot reuse a name for two binding types.
 * Never log or return these values from a helper that prints.
 */
export type SecretStoreBinding = { get(): Promise<string | null | undefined> };

export type WorkerSecretName = 'GOD_ADMIN_PASSWORD' | 'STREAK_TOKEN_KEY';

export type WorkerSecretEnv = {
  GOD_ADMIN_PASSWORD?: string;
  GOD_ADMIN_PASSWORD_STORE?: SecretStoreBinding;
  STREAK_TOKEN_KEY?: string;
  STREAK_TOKEN_KEY_STORE?: SecretStoreBinding;
};

export async function readWorkerSecret(env: WorkerSecretEnv, name: WorkerSecretName): Promise<string | undefined> {
  const direct = env[name];
  if (typeof direct === 'string' && direct.length > 0) return direct;
  const store = env[`${name}_STORE`];
  if (store && typeof store.get === 'function') {
    const value = await store.get();
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return undefined;
}
