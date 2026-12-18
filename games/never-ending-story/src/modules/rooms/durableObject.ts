/**
 * Cloudflare Durable Object for Live Rooms (`LiveRoomDO`, module `rooms` 0.1.0).
 * Uses the WebSocket Hibernation API (`acceptWebSocket`, `webSocketMessage`, `webSocketClose`, `alarm`)
 * so idle connections incur minimal cost while keeping server-authoritative timers and scoring.
 */
import {
  type ClientMessage,
  type RoomConfig,
  type RoomQuestion,
  type ServerMessage,
} from './protocol.ts';
import {
  advanceRoom,
  buildRoomSnapshot,
  closeRoom,
  createRoomState,
  evaluateAlarms,
  joinRoom,
  restartRoomGame,
  revealCurrentQuestion,
  setParticipantConnected,
  startRoomGame,
  submitRoomAnswer,
  type RoomState,
} from './state.ts';

interface DoStorage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  deleteAll(): Promise<void>;
  setAlarm(scheduledTime: number): Promise<void>;
}

interface DoState {
  storage: DoStorage;
  acceptWebSocket(ws: WebSocket, tags?: string[]): void;
  getWebSockets(tag?: string): WebSocket[];
}

declare class WebSocketPair {
  0: WebSocket;
  1: WebSocket;
}

const STATE_KEY = 'room_state';

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

export class LiveRoomDO {
  private readonly ctx: DoState;
  private state: RoomState | null = null;

  constructor(ctx: DoState) {
    this.ctx = ctx;
  }

  private async load(): Promise<RoomState | null> {
    if (!this.state) {
      this.state = (await this.ctx.storage.get<RoomState>(STATE_KEY)) ?? null;
    }
    return this.state;
  }

  private async save(s: RoomState): Promise<void> {
    this.state = s;
    await this.ctx.storage.put(STATE_KEY, s);
    const { nextAlarmMs } = evaluateAlarms(s, Date.now());
    if (nextAlarmMs) {
      try {
        await this.ctx.storage.setAlarm(nextAlarmMs);
      } catch {
        /* ignore in test mocks */
      }
    }
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* socket already closing */
    }
  }

  private broadcastSnapshots(s: RoomState): void {
    for (const ws of this.ctx.getWebSockets()) {
      const pid = this.participantIdOf(ws);
      if (!pid) continue;
      this.send(ws, { type: 'snapshot', snapshot: buildRoomSnapshot(s, pid) });
    }
  }

  private participantIdOf(ws: WebSocket): string | null {
    const att = (ws as unknown as { deserializeAttachment?: () => { participantId?: string } | null }).deserializeAttachment?.();
    if (att?.participantId) return att.participantId;
    return null;
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const now = Date.now();

    if (url.pathname === '/init' && req.method === 'POST') {
      const body = (await req.json()) as {
        code: string;
        hostId: string;
        hostToken: string;
        hostNickname: string;
        config: RoomConfig;
        questions: RoomQuestion[];
      };
      const next = createRoomState({
        code: body.code,
        hostId: body.hostId,
        hostToken: body.hostToken,
        hostNickname: body.hostNickname,
        config: body.config,
        questions: body.questions,
        nowMs: now,
      });
      await this.save(next);
      return json({ ok: true, code: next.code, phase: next.phase });
    }

    const s = await this.load();
    if (!s) return json({ ok: false, error: 'room_not_found' }, 404);

    if (url.pathname === '/summary' && req.method === 'GET') {
      return json({
        ok: true,
        code: s.code,
        game: s.config.game,
        deckId: s.config.deckId,
        deckTitle: s.config.deckTitle,
        phase: s.phase,
        playerCount: Object.values(s.participants).filter((p) => !p.isHost).length,
        maxPlayers: s.config.maxPlayers,
        allowLateJoin: s.config.allowLateJoin,
      });
    }

    if (url.pathname === '/join' && req.method === 'POST') {
      const body = (await req.json()) as { participantId: string; token: string; nickname: string };
      const res = joinRoom(s, {
        participantId: body.participantId,
        token: body.token,
        nickname: body.nickname,
        nowMs: now,
      });
      if (!res.ok) return json({ ok: false, error: res.error }, 409);
      await this.save(s);
      this.broadcastSnapshots(s);
      return json({
        ok: true,
        code: s.code,
        participantId: res.participant.id,
        token: res.participant.token,
        reconnected: res.reconnected,
        snapshot: buildRoomSnapshot(s, res.participant.id),
      });
    }

    if (url.pathname === '/close' && req.method === 'POST') {
      const body = (await req.json().catch(() => ({}))) as { actorId?: string; reason?: string };
      const res = closeRoom(s, body.reason || 'host_closed', now, body.actorId);
      if (!res.ok) return json({ ok: false, error: res.error }, 403);
      await this.save(s);
      this.broadcastSnapshots(s);
      for (const ws of this.ctx.getWebSockets()) {
        try { ws.close(1000, 'room_closed'); } catch { /* ignore */ }
      }
      return json({ ok: true });
    }

    if (url.pathname === '/ws' && req.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      const token = url.searchParams.get('token') ?? '';
      const participant = Object.values(s.participants).find((p) => p.token === token);
      if (!participant) return json({ ok: false, error: 'unauthorized' }, 401);

      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      this.ctx.acceptWebSocket(server, [participant.id]);
      (server as unknown as { serializeAttachment?: (v: unknown) => void }).serializeAttachment?.({
        participantId: participant.id,
      });
      setParticipantConnected(s, participant.id, true, now);
      await this.save(s);
      this.broadcastSnapshots(s);
      return new Response(null, { status: 101, webSocket: client } as ResponseInit);
    }

    return json({ ok: false, error: 'not_found' }, 404);
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const s = await this.load();
    if (!s) return;
    const pid = this.participantIdOf(ws);
    if (!pid) return;
    const now = Date.now();

    let msg: ClientMessage;
    try {
      const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
      msg = JSON.parse(text) as ClientMessage;
    } catch {
      this.send(ws, { type: 'error', code: 'bad_json' });
      return;
    }

    if (msg.type === 'ping') {
      this.send(ws, { type: 'pong', at: msg.at ?? now, serverTimeMs: now });
      return;
    }

    if (msg.type === 'start') {
      const res = startRoomGame(s, pid, now);
      if (!res.ok) return this.send(ws, { type: 'error', code: res.error });
      await this.save(s);
      this.broadcastSnapshots(s);
      return;
    }

    if (msg.type === 'answer') {
      const res = submitRoomAnswer(s, pid, msg.questionIndex, msg.answerIndex, now);
      if (!res.ok) return this.send(ws, { type: 'error', code: res.error });
      this.send(ws, { type: 'answer_ack', questionIndex: msg.questionIndex, answerIndex: msg.answerIndex });
      if (res.allAnswered) {
        revealCurrentQuestion(s, now);
      }
      await this.save(s);
      this.broadcastSnapshots(s);
      return;
    }

    if (msg.type === 'reveal') {
      const res = revealCurrentQuestion(s, now, pid);
      if (!res.ok) return this.send(ws, { type: 'error', code: res.error });
      await this.save(s);
      this.broadcastSnapshots(s);
      return;
    }

    if (msg.type === 'board' || msg.type === 'next') {
      const res = advanceRoom(s, now, pid);
      if (!res.ok) return this.send(ws, { type: 'error', code: res.error });
      await this.save(s);
      this.broadcastSnapshots(s);
      return;
    }

    if (msg.type === 'restart') {
      const res = restartRoomGame(s, pid, now);
      if (!res.ok) return this.send(ws, { type: 'error', code: res.error });
      await this.save(s);
      this.broadcastSnapshots(s);
      return;
    }

    if (msg.type === 'close') {
      const res = closeRoom(s, msg.reason || 'host_closed', now, pid);
      if (!res.ok) return this.send(ws, { type: 'error', code: res.error });
      await this.save(s);
      this.broadcastSnapshots(s);
      for (const sock of this.ctx.getWebSockets()) {
        try { sock.close(1000, 'room_closed'); } catch { /* ignore */ }
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const s = await this.load();
    if (!s) return;
    const pid = this.participantIdOf(ws);
    if (!pid) return;
    setParticipantConnected(s, pid, false, Date.now());
    await this.save(s);
    this.broadcastSnapshots(s);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  async alarm(): Promise<void> {
    const s = await this.load();
    if (!s) return;
    const now = Date.now();
    const { changed, nextAlarmMs } = evaluateAlarms(s, now);
    if (changed) {
      await this.ctx.storage.put(STATE_KEY, s);
      this.broadcastSnapshots(s);
      if (s.phase === 'closed') {
        for (const ws of this.ctx.getWebSockets()) {
          try { ws.close(1000, s.closedReason || 'room_closed'); } catch { /* ignore */ }
        }
        await this.ctx.storage.deleteAll();
        this.state = null;
        return;
      }
    }
    if (nextAlarmMs) {
      try { await this.ctx.storage.setAlarm(nextAlarmMs); } catch { /* ignore */ }
    }
  }
}
