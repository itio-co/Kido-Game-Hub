/**
 * GitHub account link (nes-pbac). OAuth web flow with PKCE, scope `read:user`, run by the NES Worker for a signed-in god.
 * Only the numeric GitHub user id and the login are stored (player_github_links). The access token is used once for
 * GET /user and dropped: it is never stored, logged or returned. Secrets are referenced by NAME only:
 *   GITHUB_OAUTH_CLIENT_ID      Worker var     OAuth App client id
 *   GITHUB_OAUTH_CLIENT_SECRET  Worker secret  OAuth App client secret
 * Both unset = the feature reports `configured: false` and every route answers 503 `github-not-configured` (no-op, nothing breaks).
 */
import { GITHUB_LOGIN_RE } from './groups';

export interface GithubLinkEnv { GITHUB_OAUTH_CLIENT_ID?: string; GITHUB_OAUTH_CLIENT_SECRET?: string }
export const githubLinkConfigured = (env: GithubLinkEnv) => !!env.GITHUB_OAUTH_CLIENT_ID?.trim() && !!env.GITHUB_OAUTH_CLIENT_SECRET?.trim();

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** PKCE S256 challenge for a verifier. */
export async function pkceChallenge(verifier: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

/** scope: read:user for the account link; the flow editor save asks for public_repo (nes-case01-flow). */
export async function authorizeUrl(env: GithubLinkEnv, redirectUri: string, state: string, verifier: string, scope = 'read:user'): Promise<string> {
  const u = new URL('https://github.com/login/oauth/authorize');
  u.searchParams.set('client_id', env.GITHUB_OAUTH_CLIENT_ID!.trim());
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('scope', scope);
  u.searchParams.set('state', state);
  u.searchParams.set('code_challenge', await pkceChallenge(verifier));
  u.searchParams.set('code_challenge_method', 'S256');
  u.searchParams.set('allow_signup', 'false');
  return u.href;
}

export type GithubUser = { id: number; login: string };
export type ExchangeResult = { ok: true; user: GithubUser } | { ok: false; error: 'github-failed' | 'bad-code' | 'bad-github-user' };

export type TokenResult = { ok: true; token: string; scopes: string[]; user: GithubUser } | { ok: false; error: 'github-failed' | 'bad-code' | 'bad-github-user' };

/**
 * Code -> user access token -> GET /user. The token is returned ONLY to the caller in the same request, for one immediate
 * use (the flow editor commits a PR as that God); it is never stored, logged or put in a response.
 */
export async function exchangeUserToken(env: GithubLinkEnv, code: string, redirectUri: string, verifier: string, f: typeof fetch = fetch): Promise<TokenResult> {
  if (!/^[A-Za-z0-9_-]{8,200}$/.test(code)) return { ok: false, error: 'bad-code' };
  try {
    const tokRes = await f('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'nes-game-worker' },
      body: JSON.stringify({ client_id: env.GITHUB_OAUTH_CLIENT_ID!.trim(), client_secret: env.GITHUB_OAUTH_CLIENT_SECRET!.trim(), code, redirect_uri: redirectUri, code_verifier: verifier }),
      signal: AbortSignal.timeout(8000),
    });
    const tok = (await tokRes.json().catch(() => null)) as { access_token?: unknown; scope?: unknown; error?: unknown } | null;
    if (!tokRes.ok || typeof tok?.access_token !== 'string') return { ok: false, error: tok?.error === 'bad_verification_code' ? 'bad-code' : 'github-failed' };
    const userRes = await f('https://api.github.com/user', {
      headers: { accept: 'application/vnd.github+json', authorization: "Bearer " + tok.access_token, 'user-agent': 'nes-game-worker', 'x-github-api-version': '2022-11-28' },
      signal: AbortSignal.timeout(8000),
    });
    const u = (await userRes.json().catch(() => null)) as { id?: unknown; login?: unknown } | null;
    if (!userRes.ok) return { ok: false, error: 'github-failed' };
    if (typeof u?.id !== 'number' || !Number.isSafeInteger(u.id) || u.id < 1 || typeof u.login !== 'string' || !GITHUB_LOGIN_RE.test(u.login)) return { ok: false, error: 'bad-github-user' };
    const scopes = typeof tok.scope === 'string' ? tok.scope.split(/[,\s]+/).filter(Boolean) : [];
    return { ok: true, token: tok.access_token, scopes, user: { id: u.id, login: u.login } };
  } catch {
    return { ok: false, error: 'github-failed' };
  }
}

/** Code -> token -> GET /user -> { id, login }. The token never leaves this function. */
export async function exchangeCode(env: GithubLinkEnv, code: string, redirectUri: string, verifier: string, f: typeof fetch = fetch): Promise<ExchangeResult> {
  const r = await exchangeUserToken(env, code, redirectUri, verifier, f);
  return r.ok ? { ok: true, user: r.user } : r;
}
