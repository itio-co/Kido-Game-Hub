/**
 * Optional Upstash Redis read cache for the NES Worker (core, story nes-redis-d1-cache).
 * Redis is only a cache: missing secrets, an error, a non-2xx reply or a slow reply (> REDIS_TIMEOUT_MS)
 * all mean "no cache", and the caller reads D1 as before. Nothing here throws.
 * Uses the Upstash REST API with plain fetch (no dependency). Credentials come only from Worker secrets
 * UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN and are never logged.
 *
 * Stale-fill guard: every key has a generation counter (<key>:gen). A GET reads value + generation together (MGET);
 * after loading D1 it stores the value only if the generation is unchanged (Lua). Invalidation bumps the
 * generation and deletes the value in one Lua call, so a GET that read D1 before a write can never store the old value.
 */

export interface RedisEnv {
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
}

export const REDIS_TIMEOUT_MS = 300;
/** After a Redis failure this isolate skips Redis reads for a while, so an outage costs one timeout, not one per request. */
export const REDIS_COOLDOWN_MS = 30_000;
/** Values above this size are not stored (stay well inside the 250 MB free tier and Upstash request limits). */
const MAX_VALUE_CHARS = 512_000;
const PREFIX = 'nes:cache:v1:';
/** Generation counters outlive any in-flight request by far, and are tiny. */
const GEN_TTL_S = 86_400;

export const PUBLIC_TTL_S = 300;
/** Per-player save documents. Short, because a missed invalidation is then stale for at most this long. */
export const PLAYER_TTL_S = 60;

export const publicKey = (name: 'rules' | 'settings' | 'profiles') => `${PREFIX}public:${name}`;
export const playerKey = (doc: 'state' | 'home', pid: string) => `${PREFIX}player:${doc}:${pid}`;
const genKey = (key: string) => `${key}:gen`;

let downUntil = 0;
/** The env of the request being served, so deep writers (player merges) can invalidate without threading env through. */
let bound: RedisEnv | null = null;
export function bindRedisEnv(env: RedisEnv): void { bound = env; }

function configured(env: RedisEnv | null): env is RedisEnv & { UPSTASH_REDIS_REST_URL: string; UPSTASH_REDIS_REST_TOKEN: string } {
  return !!env?.UPSTASH_REDIS_REST_URL && !!env?.UPSTASH_REDIS_REST_TOKEN;
}

/**
 * Run one or more Redis commands in one REST pipeline call. Returns the results, or null when Redis is unavailable.
 * `force` (invalidation) ignores the failure cooldown: a skipped invalidation could otherwise leave stale data.
 */
async function pipeline(env: RedisEnv | null, commands: (string | number)[][], force = false): Promise<unknown[] | null> {
  if (!configured(env) || (!force && Date.now() < downUntil)) return null;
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
    if (force) downUntil = 0;
    return out.map((r) => r?.result);
  } catch {
    downUntil = Date.now() + REDIS_COOLDOWN_MS;
    return null;
  }
}

/** Store the value only if the generation is still the one read before D1. KEYS: value, gen. ARGV: gen, value, ttl. */
const STORE_IF_UNCHANGED = `local g = redis.call('GET', KEYS[2]) or '0'
if g ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
return 1`;

/** Bump the generation and delete the value of each key. KEYS: value, gen, value, gen, ... ARGV: gen ttl. */
const INVALIDATE = `for i = 1, #KEYS, 2 do
  redis.call('INCR', KEYS[i + 1])
  redis.call('EXPIRE', KEYS[i + 1], ARGV[1])
  redis.call('DEL', KEYS[i])
end
return 1`;

type Stored = { body: string; headers: [string, string][] };

/**
 * Serve a cacheable GET: cached body on a hit; otherwise `load()` (D1), and store a 200 reply with `ttl` seconds.
 * The reply keeps the status and all headers of `load()` (content-type, cache-control, x-robots-tag, ...).
 */
export async function cachedGet(env: RedisEnv, key: string, ttl: number, load: () => Promise<Response>): Promise<Response> {
  const got = (await pipeline(env, [['MGET', key, genKey(key)]]))?.[0];
  const [hit, genRaw] = Array.isArray(got) ? (got as [unknown, unknown]) : [null, null];
  if (typeof hit === 'string') {
    try {
      const s = JSON.parse(hit) as Stored;
      if (typeof s.body === 'string' && Array.isArray(s.headers)) return new Response(s.body, { status: 200, headers: s.headers });
    } catch { /* bad entry: fall through to D1 */ }
  }
  const gen = typeof genRaw === 'string' || typeof genRaw === 'number' ? String(genRaw) : '0';
  const res = await load();
  if (res.status === 200 && configured(env) && Date.now() >= downUntil && Array.isArray(got)) {
    const body = await res.clone().text();
    if (body.length <= MAX_VALUE_CHARS) {
      const stored: Stored = { body, headers: [...res.headers.entries()] };
      await pipeline(env, [['EVAL', STORE_IF_UNCHANGED, 2, key, genKey(key), gen, JSON.stringify(stored), ttl]]);
    }
  }
  return res;
}

/** Drop cached keys after the matching write. Uses the env bound for this request. Never throws. */
export async function invalidate(...keys: string[]): Promise<void> {
  if (!keys.length || !configured(bound)) return;
  await pipeline(bound, [['EVAL', INVALIDATE, keys.length * 2, ...keys.flatMap((k) => [k, genKey(k)]), GEN_TTL_S]], true);
}

/** Both save documents of the given players (after a PUT, a merge or a delete). */
export const invalidatePlayers = (...pids: (string | null | undefined)[]) =>
  invalidate(...pids.filter((p): p is string => !!p).flatMap((p) => [playerKey('state', p), playerKey('home', p)]));
