/**
 * Optional Upstash Redis read cache for the NES Worker (core, story nes-redis-d1-cache).
 * Redis is only a cache: missing secrets, an error, a non-2xx reply or a slow reply (> REDIS_TIMEOUT_MS)
 * all mean "no cache", and the caller reads D1 as before. Nothing here throws.
 * Uses the Upstash REST API with plain fetch (no dependency). Credentials come only from Worker secrets
 * UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN and are never logged.
 */

export interface RedisEnv {
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
}

export const REDIS_TIMEOUT_MS = 300;
/** After a Redis failure this isolate skips Redis for a while, so an outage costs one timeout, not one per request. */
export const REDIS_COOLDOWN_MS = 30_000;
/** Values above this size are not stored (stay well inside the 250 MB free tier and Upstash request limits). */
const MAX_VALUE_CHARS = 512_000;
const PREFIX = 'nes:cache:v1:';

/** Public config reads (same for everyone). */
export const PUBLIC_TTL_S = 300;
/** Per-player save documents. Short, because a merge or a missed invalidation is then stale for at most this long. */
export const PLAYER_TTL_S = 60;

export const publicKey = (name: 'rules' | 'settings' | 'profiles') => `${PREFIX}public:${name}`;
export const playerKey = (doc: 'state' | 'home', pid: string) => `${PREFIX}player:${doc}:${pid}`;

let downUntil = 0;
/** The env of the request being served, so deep writers (player merges) can invalidate without threading env through. */
let bound: RedisEnv | null = null;
export function bindRedisEnv(env: RedisEnv): void { bound = env; }

function configured(env: RedisEnv | null): env is RedisEnv & { UPSTASH_REDIS_REST_URL: string; UPSTASH_REDIS_REST_TOKEN: string } {
  return !!env?.UPSTASH_REDIS_REST_URL && !!env?.UPSTASH_REDIS_REST_TOKEN;
}

/** Run one or more Redis commands in one REST pipeline call. Returns the results, or null when Redis is unavailable. */
async function pipeline(env: RedisEnv | null, commands: (string | number)[][]): Promise<unknown[] | null> {
  if (!configured(env) || Date.now() < downUntil) return null;
  try {
    const res = await fetch(`${env.UPSTASH_REDIS_REST_URL.replace(/\/+$/, '')}/pipeline`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
    });
    if (!res.ok) { downUntil = Date.now() + REDIS_COOLDOWN_MS; return null; }
    const out = (await res.json()) as { result?: unknown; error?: string }[];
    if (!Array.isArray(out) || out.some((r) => r && typeof r === 'object' && 'error' in r && r.error)) return null;
    return out.map((r) => r?.result);
  } catch {
    downUntil = Date.now() + REDIS_COOLDOWN_MS;
    return null;
  }
}

type Stored = { body: string; cc: string | null };

/**
 * Serve a cacheable GET: cached body on a hit; otherwise `load()` (D1), and store a 200 reply with `ttl` seconds.
 * The reply keeps the status and cache-control of `load()`.
 */
export async function cachedGet(env: RedisEnv, key: string, ttl: number, load: () => Promise<Response>): Promise<Response> {
  const hit = (await pipeline(env, [['GET', key]]))?.[0];
  if (typeof hit === 'string') {
    try {
      const s = JSON.parse(hit) as Stored;
      if (typeof s.body === 'string') {
        const headers: Record<string, string> = { 'content-type': 'application/json; charset=utf-8' };
        if (s.cc) headers['cache-control'] = s.cc;
        return new Response(s.body, { status: 200, headers });
      }
    } catch { /* bad entry: fall through to D1 */ }
  }
  const res = await load();
  if (res.status === 200 && configured(env) && Date.now() >= downUntil) {
    const body = await res.clone().text();
    if (body.length <= MAX_VALUE_CHARS) {
      await pipeline(env, [['SET', key, JSON.stringify({ body, cc: res.headers.get('cache-control') } satisfies Stored), 'EX', ttl]]);
    }
  }
  return res;
}

/** Drop cached keys after the matching write. Uses the env bound for this request. Never throws. */
export async function invalidate(...keys: string[]): Promise<void> {
  if (!keys.length || !configured(bound)) return;
  await pipeline(bound, [['DEL', ...keys]]);
}

/** Both save documents of the given players (after a PUT or a merge). */
export const invalidatePlayers = (...pids: (string | null | undefined)[]) =>
  invalidate(...pids.filter((p): p is string => !!p).flatMap((p) => [playerKey('state', p), playerKey('home', p)]));
