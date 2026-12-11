/**
 * Local-first stats ledger. Every finished ranked run and every minigame win is written here FIRST
 * (IndexedDB, mirrored in memory so reads are synchronous), then delivered to the server. Entries stay
 * after delivery so this device keeps its own history; `synced` says whether the server has them.
 *
 * Delivery is idempotent per entry: a run is keyed by its sessionId (the server upserts on it), a win
 * sends that ledger id as clientId (the server stores it uniquely on win_reports), and an entry is only
 * marked synced after the server acknowledged it, so a lost reply cannot double-count.
 * Views (`pendingRows`, `withPendingWins`) merge server numbers with entries still waiting, so numbers stay
 * current offline and never double count once delivered.
 */
import { bangkokDay, dayLabel, type StreakView } from './streak.ts';

export type StatEntry = {
  id: string;
  playerId: string;
  kind: 'run' | 'win';
  at: number;
  /** Bangkok `YYYY-MM-DD` of play. A win from an earlier day is `expired`: it is not sent (the streak counts the day it is received). */
  day: string;
  game: string;
  difficulty?: string;
  ruleset?: string;
  score?: number;
  timeMs?: number;
  nickname?: string;
  /** Device/input tags captured when the score was made, sent with it later. */
  tags?: unknown;
  synced: boolean;
  expired?: boolean;
};

const DB_NAME = 'nesg-stats';
const STORE = 'ledger';
const MAX_ENTRIES = 500;

const mem = new Map<string, StatEntry>();
let db: IDBDatabase | null = null;
let hydrated = false;

function idb<T>(run: (store: IDBObjectStore) => IDBRequest<T>, mode: IDBTransactionMode = 'readonly'): Promise<T | undefined> {
  return new Promise((resolve) => {
    if (!db) return resolve(undefined);
    try {
      const req = run(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Load the ledger into memory. Bounded by `timeoutMs`; without IndexedDB the ledger lives in memory only. */
export async function hydrateStats(timeoutMs = 1000): Promise<void> {
  if (hydrated) return;
  hydrated = true;
  await Promise.race([
    (async () => {
      db = await openDb();
      const all = (await idb((s) => s.getAll() as IDBRequest<StatEntry[]>)) ?? [];
      for (const e of all) if (!mem.has(e.id)) mem.set(e.id, e);
    })(),
    new Promise<void>((r) => setTimeout(r, timeoutMs)),
  ]);
}

function persist(e: StatEntry): void {
  void idb((s) => s.put(e), 'readwrite');
}

function prune(): void {
  if (mem.size <= MAX_ENTRIES) return;
  const old = [...mem.values()].filter((e) => e.synced || e.expired).sort((a, b) => a.at - b.at);
  for (const e of old.slice(0, mem.size - MAX_ENTRIES)) {
    mem.delete(e.id);
    void idb((s) => s.delete(e.id), 'readwrite');
  }
}

/** Record an entry once; a repeated id is ignored. Returns the stored entry. */
export function recordStat(e: Omit<StatEntry, 'synced' | 'at' | 'day'> & { at?: number }): StatEntry {
  const have = mem.get(e.id);
  if (have) return have;
  const at = e.at ?? Date.now();
  const entry: StatEntry = { ...e, at, day: dayLabel(bangkokDay(at)), synced: false };
  mem.set(entry.id, entry);
  persist(entry);
  prune();
  return entry;
}

export function markStat(id: string, patch: { synced?: boolean; expired?: boolean }): void {
  const e = mem.get(id);
  if (!e) return;
  const next = { ...e, ...patch };
  mem.set(id, next);
  persist(next);
}

const mine = (playerId: string) => [...mem.values()].filter((e) => e.playerId === playerId);

/** Entries still waiting for the server, oldest first. Expired wins are not waiting. */
export function pendingStats(playerId: string, kind?: StatEntry['kind']): StatEntry[] {
  return mine(playerId).filter((e) => !e.synced && !e.expired && (!kind || e.kind === kind)).sort((a, b) => a.at - b.at);
}

/** This device's own totals, delivered or not. */
export function localTotals(playerId: string): { plays: number; wins: number; pending: number; bestByBoard: Record<string, number> } {
  const own = mine(playerId);
  const bestByBoard: Record<string, number> = {};
  for (const e of own) {
    if (e.kind !== 'run' || e.score == null) continue;
    const key = `${e.game}:${e.difficulty ?? ''}`;
    bestByBoard[key] = Math.max(bestByBoard[key] ?? 0, e.score);
  }
  return { plays: own.length, wins: own.filter((e) => e.kind === 'win' || (e.score ?? 0) > 0).length, pending: pendingStats(playerId).length, bestByBoard };
}

export type BoardRow = {
  playerId: string; nickname: string; score: number; timeMs: number; pending?: boolean;
  seed?: number; ts?: number; ruleset?: string; version?: string; game?: string; difficulty?: string;
  avatarUrl?: string;
};

/**
 * Merge this player's undelivered runs into a server board: their best row (server or pending) wins,
 * rows are re-sorted by score desc (and, on a per-ruleset board, time asc). Delivered runs are already in `server`, so nothing counts twice.
 */
export function mergeBoard(server: BoardRow[], playerId: string, game: string, difficulty: string, ruleset: string | undefined, limit = 20): BoardRow[] {
  const pend = pendingStats(playerId, 'run').filter((e) => e.game === game && e.difficulty === difficulty && (!ruleset || ruleset === 'all' || !e.ruleset || e.ruleset === ruleset) && (e.score ?? 0) > 0);
  if (!pend.length) return server;
  const best = pend.reduce((a, b) => ((b.score ?? 0) > (a.score ?? 0) || ((b.score ?? 0) === (a.score ?? 0) && (b.timeMs ?? 0) < (a.timeMs ?? 0)) ? b : a));
  const mineRow = server.find((r) => r.playerId === playerId);
  const scoreOnly = ruleset === 'all';
  const row: BoardRow = {
    playerId, nickname: best.nickname ?? '', score: best.score ?? 0, timeMs: best.timeMs ?? 0, pending: true,
    ts: best.at, ruleset: best.ruleset, game, difficulty,
    avatarUrl: mineRow?.avatarUrl,
  };
  const better = !mineRow || row.score > mineRow.score || (!scoreOnly && row.score === mineRow.score && row.timeMs < mineRow.timeMs);
  const rest = server.filter((r) => r.playerId !== playerId);
  const merged = better ? [...rest, row] : server;
  return merged.sort((a, b) => b.score - a.score || (scoreOnly ? 0 : a.timeMs - b.timeMs)).slice(0, limit);
}

/**
 * Streak board with the wins still waiting for the server applied, so the chip and panel stay current offline.
 * Display only: the server record is the authority and replaces this view as soon as it answers.
 */
export function withPendingWins(view: StreakView, pendingWinsToday: number, todayLabel: string): StreakView {
  if (pendingWinsToday <= 0) return view;
  // A cached "done" from an earlier day is really "open" today.
  const state = view.today !== todayLabel && view.state === 'done' ? 'open' : view.state;
  const counted = state !== 'done';
  const count = counted ? (state === 'open' ? view.count + 1 : 1) : view.count;
  return {
    ...view,
    count,
    best: Math.max(view.best, count),
    totalWins: view.totalWins + pendingWinsToday,
    state: 'done',
    refillIn: 0,
    today: todayLabel,
    days: counted && !view.days.some((d) => d.date === todayLabel) ? [...view.days, { date: todayLabel, kind: 'win' }] : view.days,
  };
}

/** Wins from today (Bangkok) that the server has not counted yet. */
export function pendingWinsToday(playerId: string, now = Date.now()): number {
  const today = dayLabel(bangkokDay(now));
  // A ranked run with a score is a win for the streak too (the server counts it when the run arrives).
  return pendingStats(playerId).filter((e) => e.day === today && (e.kind === 'win' || (e.score ?? 0) > 0)).length;
}

/** Test hook: forget memory and the open handle (the IndexedDB data stays). */
export function _resetStatsForTest(): void {
  mem.clear();
  db?.close();
  db = null;
  hydrated = false;
}

/** Wipe the in-memory ledger and the IndexedDB database (player logout). */
export async function clearLocalStats(): Promise<void> {
  mem.clear();
  hydrated = false;
  if (db) {
    try { db.close(); } catch { /* already closed */ }
    db = null;
  }
  if (typeof indexedDB === 'undefined') return;
  await new Promise<void>((resolve) => {
    try {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}
