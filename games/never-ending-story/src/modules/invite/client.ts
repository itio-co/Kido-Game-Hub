/** Browser side of invites: capture `?invite=`, ask the Worker whether this device may enter, join the waiting list. */
import { apiCall, ensureToken, fetchMyRole } from '../../lib/cloudSync';
import { appStorage } from '../../lib/deployment';
import { readPlayerId } from '../../lib/playerId';
import { clearInvite, readInviteCode, readInviteTicket, writeInviteCode, writeInviteTicket } from '../../lib/inviteStore';
import { hasBetaAccess } from '../../lib/roles';
import { acceptedNickname } from '../../lib/nickname';
import { readLineSignup } from '../../lib/lineAuth';
import { codeFromSearch, normalizeCode } from './rules';


const TOKEN_KEY = 'nesg.playerToken.v1';

export type GateState =
  | { kind: 'open' }
  | { kind: 'login' }
  | { kind: 'name'; via: 'invite' | 'register' | 'line'; suggested?: string }
  | { kind: 'enter' }
  | { kind: 'waiting'; requestedAt: number | null; approved: boolean }
  | { kind: 'rejected' };

export type JoinError = 'invalid-code' | 'code-revoked' | 'code-expired' | 'code-exhausted' | 'already-requested' | 'already-registered' | 'too-many-attempts' | 'offline';

/** Read `?invite=CODE` once: keep it on this device and take it out of the address bar. */
export function captureInviteFromUrl(loc: Location = location, hist: History = history): string | null {
  const code = codeFromSearch(loc.search);
  if (!code) return null;
  writeInviteCode(code);
  try {
    const url = new URL(loc.href);
    url.searchParams.delete('invite');
    hist.replaceState(hist.state, '', url.pathname + (url.search || '') + url.hash);
  } catch { /* keep the URL */ }
  return code;
}

export const hasToken = (): boolean => !!appStorage.getItem(TOKEN_KEY);

async function json<T>(res: Response | null): Promise<T | null> {
  if (!res) return null;
  try { return (await res.json()) as T; } catch { return null; }
}

/** Ask the Worker for the status of our waiting-list request; when approved, register (this is what makes us a player). */
export async function pollStatus(): Promise<GateState> {
  const ticket = readInviteTicket();
  if (!ticket) return { kind: 'enter' };
  const me = readPlayerId();
  const res = await apiCall('invite/status', { method: 'POST', body: JSON.stringify({ playerId: me.playerId, ticket }) }, false);
  const data = await json<{ ok?: boolean; status?: string; requestedAt?: number; registered?: boolean }>(res);
  if (!res || !data) return { kind: 'waiting', requestedAt: null, approved: false };
  if (res.status === 404) { clearInvite(); return { kind: 'enter' }; }
  if (!data.ok) return { kind: 'waiting', requestedAt: null, approved: false };
  if (data.status === 'rejected') return { kind: 'rejected' };
  if (data.status === 'approved') {
    if (await ensureToken()) return { kind: 'open' };
    return { kind: 'waiting', requestedAt: data.requestedAt ?? null, approved: true };
  }
  return { kind: 'waiting', requestedAt: data.requestedAt ?? null, approved: false };
}

/** Does this device need the invite / login / waiting screen? Offline or a static host never blocks: the Worker still refuses registration. */
export async function checkGate(): Promise<GateState> {
  const pending = !hasToken() ? readLineSignup() : null;
  if (pending) return { kind: 'name', via: 'line', suggested: pending.suggestedName || undefined };
  const missingName = !hasToken() && !acceptedNickname(readPlayerId().nickname);
  const res = await apiCall('invite/gate', {}, false);
  const data = await json<{ ok?: boolean; waitingList?: boolean; mode?: string; canPlay?: boolean; role?: string; status?: string }>(res);
  const on = data?.waitingList === true || (data?.waitingList !== false && data?.mode === 'beta');
  // Unreachable gate (offline, static host, aborted /api/): never block; the Worker still refuses registration.
  if (!res?.ok || !data?.ok) return { kind: 'open' };
  if (!on) return missingName ? { kind: 'name', via: 'register' } : { kind: 'open' };
  if (hasToken()) {
    if (data.canPlay === true || hasBetaAccess(data.role) || hasBetaAccess(await fetchMyRole())) return { kind: 'open' };
    return readInviteTicket() ? pollStatus() : { kind: 'waiting', requestedAt: null, approved: false };
  }
  // Invite or challenge on this device: require a name, then register (the Worker grants beta_player).
  if (readInviteCode() || appStorage.getItem('nesg.share.from')) {
    if (missingName) return { kind: 'name', via: 'invite' };
    if (await ensureToken()) return { kind: 'open' };
  }
  if (readInviteTicket()) return pollStatus();
  return { kind: 'login' };
}

/** Put this device on the waiting list with an invite code. */
export async function submitCode(rawCode: string, nickname?: string): Promise<{ ok: true; state: GateState } | { ok: false; error: JoinError }> {
  const code = normalizeCode(rawCode);
  if (!code) return { ok: false, error: 'invalid-code' };
  const me = readPlayerId();
  const res = await apiCall('invite/join', { method: 'POST', body: JSON.stringify({ playerId: me.playerId, code, nickname: nickname ?? me.nickname ?? '', ticket: readInviteTicket() ?? undefined }) }, false);
  const data = await json<{ ok?: boolean; error?: string; status?: string; ticket?: string; requestedAt?: number }>(res);
  if (!res || !data) return { ok: false, error: 'offline' };
  if (!data.ok) return { ok: false, error: (data.error as JoinError) ?? 'invalid-code' };
  writeInviteCode(code);
  if (data.status === 'open') {
    const nick = acceptedNickname(nickname ?? me.nickname);
    if (!nick) return { ok: true, state: { kind: 'name', via: 'invite' } };
    if (await ensureToken()) return { ok: true, state: { kind: 'open' } };
    return { ok: false, error: 'offline' };
  }
  if (data.ticket) writeInviteTicket(data.ticket);
  return { ok: true, state: await pollStatus() };
}

export type MyInvite = { waitingList: boolean; code: string; display: string; stats: { used: number; pending: number; approved: number; rejected: number; joined: number } };

export async function fetchMyInvite(): Promise<MyInvite | null> {
  if (!(await ensureToken())) return null;
  const data = await json<MyInvite & { ok?: boolean }>(await apiCall('invite/me'));
  return data?.ok ? data : null;
}

let cachedCode: string | null | undefined;

/** The signed-in player's personal invite code, cached after the first fetch. Never logs the code. */
export async function peekMyInviteCode(): Promise<string | null> {
  if (cachedCode !== undefined) return cachedCode;
  const mine = await fetchMyInvite();
  cachedCode = mine?.code ?? null;
  return cachedCode;
}

/** Test helper: prime or clear the cache. */
export function setCachedInviteCode(code: string | null | undefined): void {
  cachedCode = code;
}
