import { appStorage } from '../../lib/deployment.ts';
/**
 * Client-side Live Room WebSocket manager with reconnect + localStorage token persistence (module `rooms` 0.1.0).
 */
import type { ClientMessage, RoomSnapshot, ServerMessage } from './protocol.ts';

export type RoomConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'closed' | 'offline';

export interface StoredRoomSession {
  code: string;
  participantId: string;
  token: string;
  wsUrl: string;
  isHost: boolean;
}

const SESSION_PREFIX = 'nesg.room.session.v1.';

export function saveRoomSession(session: StoredRoomSession): void {
  try {
    appStorage.setItem(SESSION_PREFIX + session.code, JSON.stringify(session));
  } catch { /* ignore storage errors */ }
}

export function loadRoomSession(code: string): StoredRoomSession | null {
  try {
    const raw = appStorage.getItem(SESSION_PREFIX + code.toUpperCase());
    return raw ? (JSON.parse(raw) as StoredRoomSession) : null;
  } catch {
    return null;
  }
}

export function clearRoomSession(code: string): void {
  try {
    appStorage.removeItem(SESSION_PREFIX + code.toUpperCase());
  } catch { /* ignore */ }
}

export class LiveRoomClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  private closedManually = false;
  private readonly wsUrl: string;
  private readonly onSnapshot: (s: RoomSnapshot) => void;
  private readonly onStatus: (st: RoomConnectionStatus) => void;
  private readonly onError?: (code: string) => void;

  constructor(opts: {
    wsUrl: string;
    onSnapshot: (s: RoomSnapshot) => void;
    onStatus: (st: RoomConnectionStatus) => void;
    onError?: (code: string) => void;
  }) {
    this.wsUrl = opts.wsUrl;
    this.onSnapshot = opts.onSnapshot;
    this.onStatus = opts.onStatus;
    this.onError = opts.onError;
  }

  connect(): void {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.onStatus('offline');
      return;
    }
    this.closedManually = false;
    this.onStatus(this.attempt > 0 ? 'reconnecting' : 'connecting');
    try {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.onopen = () => {
        this.attempt = 0;
        this.onStatus('connected');
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ServerMessage;
          if (msg.type === 'snapshot') this.onSnapshot(msg.snapshot);
          else if (msg.type === 'error') this.onError?.(msg.code);
        } catch { /* ignore malformed frame */ }
      };
      ws.onclose = () => {
        this.ws = null;
        if (this.closedManually) {
          this.onStatus('closed');
          return;
        }
        this.scheduleReconnect();
      };
      ws.onerror = () => {
        /* onclose handles reconnect */
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.closedManually || this.attempt >= 6) {
      this.onStatus('closed');
      return;
    }
    this.attempt += 1;
    this.onStatus('reconnecting');
    const delay = Math.min(8000, 600 * Math.pow(1.8, this.attempt - 1));
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }

  send(msg: ClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  disconnect(): void {
    this.closedManually = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try { this.ws.close(1000, 'client_leave'); } catch { /* ignore */ }
      this.ws = null;
    }
    this.onStatus('closed');
  }
}
