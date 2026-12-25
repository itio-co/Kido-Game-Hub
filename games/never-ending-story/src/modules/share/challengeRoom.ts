/**
 * Challenge Room short links (nes-challenge-room-code-6char), browser side.
 * Share: ask POST /api/challenges for a 6-character code and share <base>/c/XXXXXX.
 * Open: /never/c/XXXXXX is resolved (GET /api/challenges/:code) into the legacy
 * #/challenge/meawdoku/<difficulty>/<board>?score=&time=&stars= route before the app mounts,
 * so the existing Challenge Intro shows the challenger's record. Legacy hash links keep working.
 * When the API is unreachable the share falls back to the legacy hash link.
 */
import { apiCall } from '../../lib/cloudSync';
import { writeInviteCode } from '../../lib/inviteStore';
import { challengeCodeFromPath, challengeRoomUrl, meawdokuHashForRoom, normalizeChallengeCode } from './codes';

export type ChallengeRoomPayload = {
  difficulty?: string;
  board?: number;
  score?: number | null;
  time?: number | null;
  stars?: number | null;
  invite?: string | null;
  playerName?: string | null;
  /** Legacy self-contained challenge hash, kept so any target can fall back to it. */
  hash?: string | null;
};

export type ChallengeRoomRecord = {
  ok: true;
  code: string;
  targetType: 'stage' | 'game' | 'event';
  gameId: string;
  worldId: string | null;
  seasonId: string | null;
  payload: ChallengeRoomPayload;
  createdAt: number;
};

export type MeawdokuRoomInput = {
  difficulty: string;
  board: number;
  score?: number | null;
  timeMs?: number | null;
  stars?: number | null;
  invite?: string | null;
  playerName?: string | null;
  hash?: string | null;
};

const intOrNull = (v: unknown, max: number): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n) : null;
};

/** Create (or reuse) the room for a Meawdoku stage challenge. Null when the API is unreachable or refuses. */
export async function createMeawdokuRoom(input: MeawdokuRoomInput): Promise<{ code: string; url: string } | null> {
  if (!['easy', 'normal', 'hard'].includes(input.difficulty)) return null;
  if (!Number.isInteger(input.board) || input.board < 1) return null;
  const payload: ChallengeRoomPayload = { difficulty: input.difficulty, board: input.board };
  const score = intOrNull(input.score, 1e8);
  const time = input.timeMs == null ? null : intOrNull(input.timeMs / 1000, 1e7);
  const stars = input.stars == null ? null : intOrNull(input.stars, 3);
  if (score != null) payload.score = score;
  if (time != null) payload.time = time;
  if (stars != null) payload.stars = stars;
  if (input.invite) payload.invite = String(input.invite).slice(0, 32);
  if (input.playerName) payload.playerName = String(input.playerName).slice(0, 40);
  if (input.hash) payload.hash = input.hash.slice(0, 200);
  try {
    const res = await apiCall('challenges', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'stage', gameId: 'meawdoku', payload }),
    }, false);
    if (!res?.ok) return null;
    const body = (await res.json()) as { ok?: boolean; code?: string };
    const code = normalizeChallengeCode(body?.code ?? '');
    if (!body?.ok || !code) return null;
    return { code, url: challengeRoomUrl(location.origin, appBase(), code) };
  } catch {
    return null;
  }
}

export async function fetchChallengeRoom(code: string): Promise<ChallengeRoomRecord | null> {
  const norm = normalizeChallengeCode(code);
  if (!norm) return null;
  try {
    const res = await apiCall(`challenges/${encodeURIComponent(norm)}`, { method: 'GET' }, false);
    if (!res?.ok) return null;
    const body = (await res.json()) as ChallengeRoomRecord;
    return body?.ok ? body : null;
  } catch {
    return null;
  }
}

function appBase(): string {
  return document.querySelector('meta[name="nes-app-base"]')?.getAttribute('content') || '/never';
}

/**
 * Before the app mounts: if the address is /never/c/:code, resolve it and put the legacy challenge hash
 * in the address bar (path kept, so the short link stays visible). Unknown code or offline: go to the app home.
 */
export async function resolveChallengeRoomFromLocation(loc: Location = location, hist: History = history): Promise<boolean> {
  const code = challengeCodeFromPath(loc.pathname);
  if (!code) return false;
  const room = await fetchChallengeRoom(code);
  const hash = room ? meawdokuHashForRoom(room) : null;
  if (room && typeof room.payload?.invite === 'string' && room.payload.invite.trim()) {
    try { writeInviteCode(room.payload.invite.trim()); } catch { /* storage unavailable */ }
  }
  try {
    if (hash) hist.replaceState(hist.state, '', loc.pathname + loc.search + hash);
    else hist.replaceState(hist.state, '', `${appBase()}/`);
  } catch { /* ignore */ }
  return !!hash;
}
