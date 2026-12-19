/**
 * Worker HTTP + WebSocket router for Live Rooms (/api/rooms/*, module `rooms` 0.1.0).
 * v1 (GAME-0012 §12-13): God opens and controls rooms; Lab-only while `quiz-dash` has `tags.isLab`.
 */
import { newRoomCode, normalizeRoomCode } from '../share/codes.ts';
import {
  ROOM_MAX_PLAYERS,
  sanitizeRoomNickname,
  type RoomConfig,
  type RoomQuestion,
} from './protocol.ts';

export interface LiveRoomNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(input: Request | string, init?: RequestInit): Promise<Response> };
}

export interface RoomsAuthContext {
  playerId: string | null;
  nickname?: string;
  isGod: boolean;
}

export interface RoomsEnv {
  LIVE_ROOMS?: LiveRoomNamespace;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

function randomToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export async function roomsApi(
  req: Request,
  env: RoomsEnv,
  subPath: string,
  auth: RoomsAuthContext,
  appBase = '',
): Promise<Response | null> {
  if (!env.LIVE_ROOMS) {
    return json({ ok: false, error: 'live_rooms_unavailable' }, 503);
  }

  // POST /api/rooms — God opens a new live room
  if (subPath === '' && req.method === 'POST') {
    if (!auth.playerId) return json({ ok: false, error: 'unauthorized' }, 401);
    if (!auth.isGod) return json({ ok: false, error: 'god_only' }, 403);

    let body: {
      config?: Partial<RoomConfig>;
      questions?: RoomQuestion[];
      hostNickname?: string;
    };
    try {
      body = (await req.json()) as typeof body;
    } catch {
      return json({ ok: false, error: 'bad_json' }, 400);
    }

    const questions = Array.isArray(body.questions) ? body.questions : [];
    if (!questions.length || questions.length > 50) {
      return json({ ok: false, error: 'invalid_questions' }, 400);
    }

    const code = newRoomCode();
    const hostToken = randomToken();
    const hostId = auth.playerId;
    const cfg: RoomConfig = {
      game: String(body.config?.game || 'quiz-dash'),
      deckId: String(body.config?.deckId || 'custom'),
      deckTitle: body.config?.deckTitle ?? { en: 'Quiz Dash' },
      profileId: String(body.config?.profileId || 'quiz-dash-live'),
      questionTimeSec: Math.max(5, Math.min(120, Number(body.config?.questionTimeSec ?? 20))),
      pointsMode: body.config?.pointsMode === 'fixed' || body.config?.pointsMode === 'accuracy' ? body.config.pointsMode : 'speed',
      maxPoints: Math.max(100, Math.min(2000, Number(body.config?.maxPoints ?? 1000))),
      streakBonus: body.config?.streakBonus !== false,
      streakBonusPoints: Math.max(0, Math.min(500, Number(body.config?.streakBonusPoints ?? 100))),
      streakBonusCap: Math.max(0, Math.min(2000, Number(body.config?.streakBonusCap ?? 500))),
      showLeaderboard: body.config?.showLeaderboard !== false,
      showAnswersOnPlayer: body.config?.showAnswersOnPlayer !== false,
      allowLateJoin: body.config?.allowLateJoin === true,
      revealSec: Math.max(2, Math.min(15, Number(body.config?.revealSec ?? 5))),
      autoAdvance: body.config?.autoAdvance === true,
      hostPlays: body.config?.hostPlays === true,
      showExplain: body.config?.showExplain !== false,
      maxPlayers: Math.max(2, Math.min(ROOM_MAX_PLAYERS, Number(body.config?.maxPlayers ?? ROOM_MAX_PLAYERS))),
    };

    const stub = env.LIVE_ROOMS.get(env.LIVE_ROOMS.idFromName(code));
    const initRes = await stub.fetch(new Request('https://room.internal/init', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        code,
        hostId,
        hostToken,
        hostNickname: sanitizeRoomNickname(body.hostNickname || auth.nickname || 'Host') || 'Host',
        config: cfg,
        questions,
      }),
    }));
    if (!initRes.ok) return initRes;

    const origin = new URL(req.url).origin;
    const base = appBase.replace(/\/$/, '');
    const joinUrl = `${origin}${base}/#/play/quiz-dash?room=${code}`;
    const wsProto = origin.startsWith('https:') ? 'wss:' : 'ws:';
    const wsHost = new URL(req.url).host;
    const wsUrl = `${wsProto}//${wsHost}${base}/api/rooms/${code}/ws?token=${encodeURIComponent(hostToken)}`;

    return json({ ok: true, code, hostId, hostToken, joinUrl, wsUrl }, 201);
  }

  // Routes with /:code
  const m = /^\/([A-Za-z0-9-]+)(?:\/(join|ws|close))?$/.exec(subPath);
  if (!m) return null;
  const code = normalizeRoomCode(m[1]);
  if (!code) return json({ ok: false, error: 'invalid_room_code' }, 400);
  const action = m[2] ?? '';
  const stub = env.LIVE_ROOMS.get(env.LIVE_ROOMS.idFromName(code));

  if (action === '' && req.method === 'GET') {
    return stub.fetch(new Request('https://room.internal/summary'));
  }

  if (action === 'join' && req.method === 'POST') {
    // Note (GAME-0012 §13): While quiz-dash is Lab-only, joining requires lab access (God accounts).
    // A future owner-approved exception can relax this check for open room codes without exposing Lab.
    if (!auth.playerId) return json({ ok: false, error: 'unauthorized' }, 401);
    if (!auth.isGod) return json({ ok: false, error: 'lab_only' }, 403);

    let body: { nickname?: string; participantId?: string; token?: string };
    try {
      body = (await req.json()) as typeof body;
    } catch {
      return json({ ok: false, error: 'bad_json' }, 400);
    }

    const participantId = body.participantId || auth.playerId || `p_${randomToken().slice(0, 12)}`;
    const token = body.token || randomToken();
    const nickname = sanitizeRoomNickname(body.nickname || auth.nickname || '');
    if (!nickname) return json({ ok: false, error: 'invalid_nickname' }, 400);

    const joinRes = await stub.fetch(new Request('https://room.internal/join', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ participantId, token, nickname }),
    }));
    const payload = (await joinRes.json()) as Record<string, unknown>;
    if (!joinRes.ok) return json(payload, joinRes.status);

    const origin = new URL(req.url).origin;
    const base = appBase.replace(/\/$/, '');
    const wsProto = origin.startsWith('https:') ? 'wss:' : 'ws:';
    const wsHost = new URL(req.url).host;
    const wsUrl = `${wsProto}//${wsHost}${base}/api/rooms/${code}/ws?token=${encodeURIComponent(String(payload.token))}`;
    return json({ ...payload, wsUrl });
  }

  if (action === 'close' && req.method === 'POST') {
    if (!auth.playerId) return json({ ok: false, error: 'unauthorized' }, 401);
    if (!auth.isGod) return json({ ok: false, error: 'god_only' }, 403);
    return stub.fetch(new Request('https://room.internal/close', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actorId: auth.playerId, reason: 'host_closed' }),
    }));
  }

  if (action === 'ws') {
    const u = new URL(req.url);
    const forward = new Request(`https://room.internal/ws${u.search}`, req);
    return stub.fetch(forward);
  }

  return null;
}
