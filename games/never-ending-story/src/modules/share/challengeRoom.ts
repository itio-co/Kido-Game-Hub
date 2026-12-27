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
import { challengeCodeFromPath, challengeRoomUrl, isSafeChallengeHash, meawdokuHashForRoom, normalizeAnyCode, normalizeChallengeCode, starSpinShareCodeFromHash, challengeRoomTarget } from './codes';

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
  /** Share room code (/never/r/<code> or /never/s/<code>) this Challenge Room stands for. */
  shareCode?: string | null;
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

export type ChallengeRoomInput = {
  gameId: string;
  targetType?: 'stage' | 'game' | 'event';
  /** Legacy in-app hash route the short link opens (validated with isSafeChallengeHash). */
  hash?: string | null;
  /** Share room code (/r/ or /s/) the short link opens, keeping its landing page, OG preview and referral chain. */
  shareCode?: string | null;
  invite?: string | null;
};

const GAME_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/** Create (or reuse) a Challenge Room for any game. Null when the input is invalid or the API is unreachable or refuses. */
export async function createChallengeRoom(input: ChallengeRoomInput): Promise<{ code: string; url: string } | null> {
  if (!GAME_ID_RE.test(input.gameId)) return null;
  const payload: ChallengeRoomPayload = {};
  if (input.hash != null && input.hash !== '') {
    if (!isSafeChallengeHash(input.hash)) return null;
    payload.hash = input.hash;
  }
  if (input.shareCode) {
    const sc = normalizeAnyCode(input.shareCode);
    if (!sc) return null;
    payload.shareCode = sc;
  }
  if (!payload.hash && !payload.shareCode) return null;
  if (input.invite && /^[A-Za-z0-9_-]{1,32}$/.test(String(input.invite))) payload.invite = String(input.invite);
  try {
    const res = await apiCall('challenges', {
      method: 'POST',
      body: JSON.stringify({ targetType: input.targetType ?? 'game', gameId: input.gameId, payload }),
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

/**
 * Short central link for a legacy share URL of any game, or the legacy URL itself when it cannot be shortened
 * (API unreachable, unknown link shape). Recognized: /r/<code>, /s/<code> (share rooms), `<base>/#/<route>` and
 * `<base>/?invite=<code>` (invite link). An `?invite=` on the legacy URL rides inside the room record.
 */
export async function centralShareUrl(legacyUrl: string, gameId: string): Promise<string> {
  try {
    const u = new URL(legacyUrl, location.href);
    if (u.origin !== location.origin) return legacyUrl;
    if (challengeCodeFromPath(u.pathname)) return legacyUrl;
    const invite = u.searchParams.get('invite');
    const room = /\/(?:r|s)\/([A-Za-z0-9]{6,10})\/?$/i.exec(u.pathname);
    let made: { code: string; url: string } | null = null;
    if (room) {
      made = await createChallengeRoom({ gameId, targetType: 'game', shareCode: room[1], invite });
    } else {
      const hash = u.hash || '#/';
      if (!isSafeChallengeHash(hash)) return legacyUrl;
      if (hash === '#/' && !invite) return legacyUrl;
      made = await createChallengeRoom({ gameId, targetType: 'game', hash, invite });
    }
    return made ? made.url : legacyUrl;
  } catch {
    return legacyUrl;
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

/** A revoked (or unknown) star-spin party share must not open through the short link. */
async function starSpinShareActive(code: string): Promise<boolean> {
  try {
    const res = await apiCall(`wheel/share/${encodeURIComponent(code)}`, { method: 'GET' }, false);
    return !!res?.ok;
  } catch {
    return false;
  }
}

/**
 * Before the app mounts: if the address is /never/c/:code, resolve it and put the legacy challenge hash
 * in the address bar (path kept, so the short link stays visible), or move to the stored /r/<share> landing.
 * Unknown code, invalid target, revoked star-spin share, or offline: go to the app home.
 */
export async function resolveChallengeRoomFromLocation(loc: Location = location, hist: History = history): Promise<boolean> {
  const code = challengeCodeFromPath(loc.pathname);
  if (!code) return false;
  const room = await fetchChallengeRoom(code);
  let target = room ? challengeRoomTarget(room) : null;
  if (target?.kind === 'hash') {
    const wheel = starSpinShareCodeFromHash(target.hash);
    if (wheel && !(await starSpinShareActive(wheel))) target = null;
  }
  if (room && target && typeof room.payload?.invite === 'string' && room.payload.invite.trim()) {
    try { writeInviteCode(room.payload.invite.trim()); } catch { /* storage unavailable */ }
  }
  try {
    if (target?.kind === 'hash') hist.replaceState(hist.state, '', loc.pathname + loc.search + target.hash);
    else if (target?.kind === 'share') {
      const base = loc.pathname.replace(/\/c\/[^/]+\/?$/i, '');
      hist.replaceState(hist.state, '', `${base}/r/${target.shareCode}${loc.search}`);
    } else hist.replaceState(hist.state, '', `${appBase()}/`);
  } catch { /* ignore */ }
  return !!target;
}

export { challengeRoomTarget, type ChallengeRoomTarget } from './codes';

/**
 * Copy text that is still being fetched (e.g. the short link from POST /api/challenges) without losing the tap's
 * user activation. Safari only allows clipboard writes during the gesture, so an awaited network call before
 * writeText makes the copy fail on iPhone. ClipboardItem accepts a Promise<Blob>, and clipboard.write is started
 * synchronously inside the gesture. Falls back to writeText after the text resolves (desktop, older browsers).
 * Resolves with the text; rejects when nothing could be copied.
 */
export async function copyTextWhenReady(text: Promise<string> | string): Promise<string> {
  const pending = Promise.resolve(text);
  pending.catch(() => {});
  const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  if (clip && typeof clip.write === 'function' && typeof ClipboardItem !== 'undefined') {
    try {
      const blob = pending.then((t) => new Blob([t], { type: 'text/plain' }));
      blob.catch(() => {});
      await clip.write([new ClipboardItem({ 'text/plain': blob })]);
      return await pending;
    } catch {
      /* ClipboardItem with a promise unsupported or refused: try writeText below. */
    }
  }
  const value = await pending;
  if (!clip?.writeText) throw new Error('clipboard unavailable');
  await clip.writeText(value);
  return value;
}
