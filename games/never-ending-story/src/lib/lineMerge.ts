import { mergeCase02Save } from './case02Merge.ts';
/**
 * LINE login merge rules (NEG-40). Pure functions shared by the Worker (authoritative merge) and the client
 * (progress check for the Settings copy). Several players bound to one LINE account merge into the first
 * bound player ("primary"). See docs/gdd/core.md §12.
 */
import { readRecord, type StreakRecord } from './streak';
import { mergeBooks, parseBooks } from '../modules/books/store.ts';
import { mergeHowtoSeen } from './howtoSeen';

/** line-merge/2 (books 2.0.0): the library is a union (by id and Google volume), not the primary's list only. */
export const MERGE_RULESET = 'line-merge/2';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Union of string arrays, primary order first, no duplicates. */
export function union(a: unknown, b: unknown): string[] {
  return [...new Set([...strs(a), ...strs(b)])];
}

/** Stars per level index: the higher value at each index. */
function maxStars(a: unknown, b: unknown): number[] {
  const x = Array.isArray(a) ? a : [];
  const y = Array.isArray(b) ? b : [];
  return Array.from({ length: Math.max(x.length, y.length) }, (_, i) => Math.max(num(x[i]), num(y[i])));
}

/** Primary wins per key; source fills keys the primary has no value for. */
function primaryFirst(p: unknown, s: unknown): Obj {
  const out: Obj = { ...obj(s) };
  for (const [k, v] of Object.entries(obj(p))) if (v != null || !(k in out)) out[k] = v;
  return out;
}

function orFlags(p: unknown, s: unknown): Obj {
  const out: Obj = { ...obj(s), ...obj(p) };
  for (const [k, v] of Object.entries(obj(s))) if (v === true) out[k] = true;
  return out;
}

const OR_FLOW = ['solved', 'deduced', 'reward', 'poster', 'caseDone', 'cleared', 'mapUnlocked'];
const UNION_FLOW = ['evidence', 'played', 'achievements', 'seen', 'bag', 'clearedPuzzles', 'storage', 'tripLoot'];

/** `nesg.player.v1`: progress is OR / union / max; preferences, nickname-like fields and navigation stay the primary's. */
export function mergeSave(primary: unknown, source: unknown): Obj | null {
  if (!isObj(primary) && !isObj(source)) return null;
  if (!isObj(source)) return primary as Obj;
  if (!isObj(primary)) return { ...source, flow: { ...obj(source.flow), nav: undefined } };
  const pp = obj(primary.player), sp = obj(source.player);
  const pk = obj(primary.knowledge), sk = obj(source.knowledge);
  const pf = obj(primary.flow), sf = obj(source.flow);
  const flow: Obj = { ...pf };
  for (const k of OR_FLOW) flow[k] = pf[k] === true || sf[k] === true;
  for (const k of UNION_FLOW) flow[k] = union(pf[k], sf[k]);
  const pl = obj(pf.levels), sl = obj(sf.levels);
  flow.levels = { cross: maxStars(pl.cross, sl.cross), jig: maxStars(pl.jig, sl.jig), slide: maxStars(pl.slide, sl.slide) };
  return {
    ...primary,
    version: 1,
    player: {
      ...pp,
      onboardingComplete: pp.onboardingComplete === true || sp.onboardingComplete === true,
      prologueSeen: pp.prologueSeen === true || sp.prologueSeen === true,
      decor: primaryFirst(pp.decor, sp.decor),
      room: { ...obj(pp.room) },
      // books 2.0.0: union of both libraries (the old code kept only the primary's Book Mark list).
      books: mergeBooks(parseBooks(pp.books, pp.bookmark), parseBooks(sp.books, sp.bookmark)),
      howtoSeen: mergeHowtoSeen(pp.howtoSeen, sp.howtoSeen),
    },
    knowledge: {
      ...pk,
      evidence: union(pk.evidence, sk.evidence),
      solvedCaseIds: union(pk.solvedCaseIds, sk.solvedCaseIds),
      exploreHints: Math.max(num(pk.exploreHints), num(sk.exploreHints)),
    },
    caseState: { ...obj(primary.caseState), facts: orFlags(obj(primary.caseState).facts, obj(source.caseState).facts) },
    flow,
  };
}

/** Rhythm pack bests `{easy|normal|hard: {bestScore, bestStars}}`: the higher score and stars per difficulty. */
function mergeRhythm(primary: unknown, source: unknown): Obj | null {
  if (!isObj(primary) && !isObj(source)) return null;
  if (!isObj(source)) return primary as Obj;
  if (!isObj(primary)) return source;
  const out: Obj = { ...primary };
  out.bestScore = Math.max(num(primary.bestScore), num(source.bestScore));
  out.bestStars = Math.max(num(primary.bestStars), num(source.bestStars));
  const pb = obj(primary.bests), sb = obj(source.bests);
  const bests: Obj = { ...pb };
  for (const [d, row] of Object.entries(sb)) {
    const a = obj(pb[d]), b = obj(row);
    bests[d] = { bestScore: Math.max(num(a.bestScore), num(b.bestScore)), bestStars: Math.max(num(a.bestStars), num(b.bestStars)) };
  }
  out.bests = bests;
  return out;
}

/** `nesg.minigame-best.v1`: per key, the faster time, the higher stars and the higher score. */
export function mergeBests(primary: unknown, source: unknown): Obj | null {
  if (!isObj(primary) && !isObj(source)) return null;
  const out: Obj = { ...obj(primary) };
  for (const [k, row] of Object.entries(obj(source))) {
    const a = out[k];
    if (!isObj(row)) continue;
    if (!isObj(a)) { out[k] = row; continue; }
    const times = [a.timeMs, row.timeMs].filter((t): t is number => typeof t === 'number' && t > 0);
    const merged: Obj = { ...a, stars: Math.max(num(a.stars), num(row.stars)) };
    if (times.length) merged.timeMs = Math.min(...times);
    if (typeof a.score === 'number' || typeof row.score === 'number') merged.score = Math.max(num(a.score), num(row.score));
    out[k] = merged;
  }
  return out;
}

function mergeEggs(primary: unknown, source: unknown): Obj | null {
  if (!isObj(primary) && !isObj(source)) return null;
  const p = obj(primary), s = obj(source);
  return { ...s, ...p, fanSticker: p.fanSticker === true || s.fanSticker === true, fanTaps: Math.max(num(p.fanTaps), num(s.fanTaps)) };
}

/** Cloud-synced localStorage keys (player_state). Prefs keys keep the primary's value. */
export const SYNC_KEYS = ['nesg.player.v1', 'nesg.stirfry.v1', 'nesg.eggs.v1', 'nesg.minigame-best.v1', 'nesg.typist.v1', 'nesg.typing.v1', 'nesg.piano.v1', 'nesg.case02.v1'] as const;

/** Whole `player_state` document (key -> stored JSON). */
export function mergeStateDoc(primary: unknown, source: unknown): Obj {
  const p = obj(primary), s = obj(source);
  const out: Obj = { ...s, ...p };
  out['nesg.player.v1'] = mergeSave(p['nesg.player.v1'], s['nesg.player.v1']);
  out['nesg.stirfry.v1'] = mergeRhythm(p['nesg.stirfry.v1'], s['nesg.stirfry.v1']);
  out['nesg.eggs.v1'] = mergeEggs(p['nesg.eggs.v1'], s['nesg.eggs.v1']);
  out['nesg.minigame-best.v1'] = mergeBests(p['nesg.minigame-best.v1'], s['nesg.minigame-best.v1']);
  for (const k of ['nesg.typist.v1', 'nesg.typing.v1', 'nesg.piano.v1']) out[k] = p[k] ?? s[k] ?? null;
  out['nesg.case02.v1'] = mergeCase02Save(p['nesg.case02.v1'], s['nesg.case02.v1']);
  for (const k of Object.keys(out)) if (out[k] === null) delete out[k];
  return out;
}

/** `player_home`: decor slots union, primary wins on a shared slot and on theme / wall choices. */
export function mergeHome(primary: unknown, source: unknown): Obj | null {
  if (!isObj(primary) && !isObj(source)) return null;
  const p = obj(primary), s = obj(source);
  return { ...s, ...p, decor: primaryFirst(p.decor, s.decor), placed: union(p.placed, s.placed), unlocked: union(p.unlocked, s.unlocked) };
}

export type EventRow = { eventId: string; status: string; progress: unknown; started_at: number; completed_at: number | null };

const EVENT_OR = ['solved', 'deduced', 'reward', 'posterShown', 'endingSeen', 'mapUnlocked'];

/** One event's progress: completed wins, arrays union, flags OR, earliest timestamps. */
export function mergeEvent(p: EventRow | undefined, s: EventRow | undefined): EventRow | null {
  if (!p) return s ?? null;
  if (!s) return p;
  const a = obj(p.progress), b = obj(s.progress);
  const progress: Obj = { ...b, ...a };
  for (const [k, v] of Object.entries(a)) if (Array.isArray(v) || Array.isArray(b[k])) progress[k] = union(v, b[k]);
  for (const k of EVENT_OR) if (k in a || k in b) progress[k] = a[k] === true || b[k] === true;
  const min = (x: number | null, y: number | null) => (x == null ? y : y == null ? x : Math.min(x, y));
  return {
    eventId: p.eventId,
    status: p.status === 'completed' || s.status === 'completed' ? 'completed' : 'started',
    progress,
    started_at: min(p.started_at, s.started_at) ?? p.started_at,
    completed_at: min(p.completed_at, s.completed_at),
  };
}

/**
 * Streak: current and best are the highest values. The record with the highest current count is the base, so
 * its last day, batteries and day marks stay consistent. Ties: later last day, then higher best, then the primary.
 * Total wins are summed (separate play histories). Today's win counter survives only if the winner played today.
 */
export function mergeStreak(records: { rec: unknown; primary: boolean }[], today: number): StreakRecord {
  const list = records.map((r) => ({ rec: readRecord(r.rec), primary: r.primary }));
  const sorted = [...list].sort((a, b) =>
    b.rec.count - a.rec.count || (b.rec.lastDay ?? -1) - (a.rec.lastDay ?? -1) || b.rec.best - a.rec.best || Number(b.primary) - Number(a.primary));
  const win = sorted[0]?.rec ?? readRecord(null);
  const keepToday = win.winsDay === today;
  return {
    ...win,
    days: [...win.days],
    best: Math.max(win.count, ...list.map((r) => r.rec.best)),
    totalWins: list.reduce((n, r) => n + r.rec.totalWins, 0),
    winsDay: keepToday ? today : null,
    winsToday: keepToday ? win.winsToday : 0,
  };
}

/** Collectible count shown on the merge sheet: storage plus trip loot, deduplicated. */
export function itemCount(state: unknown): number {
  const flow = obj(obj(obj(state)['nesg.player.v1']).flow);
  return union(flow.storage, flow.tripLoot).length;
}

export type ProgressInput = { state?: unknown; streak?: unknown; runs?: number; events?: number };

/**
 * Meaningful progress: any evidence or solved case, collectibles, a streak, any minigame best, any verified run or event.
 * Finishing the prologue alone does not count: a new phone has to pass it before Settings, and must still adopt the save.
 * A device without progress adopts the LINE primary instead of merging, and never stays the primary when a real save connects.
 */
export function hasProgress(input: ProgressInput): boolean {
  const st = obj(input.state);
  const save = obj(st['nesg.player.v1']);
  const flow = obj(save.flow), knowledge = obj(save.knowledge);
  if (strs(knowledge.evidence).length || strs(flow.evidence).length || strs(knowledge.solvedCaseIds).length) return true;
  if (itemCount(st) > 0) return true;
  const rec = readRecord(input.streak);
  if (rec.count > 0 || rec.best > 0 || rec.totalWins > 0) return true;
  if (Object.keys(obj(st['nesg.minigame-best.v1'])).length) return true;
  if (num(obj(st['nesg.stirfry.v1']).bestScore) > 0) return true;
  return (input.runs ?? 0) > 0 || (input.events ?? 0) > 0;
}

/** Highest of several roles (player < god < super_god), so merging never drops a god. */
export function highestRole(roles: unknown[]): string {
  const order = ['player', 'god', 'super_god'];
  return roles.reduce<string>((best, r) => (order.indexOf(String(r)) > order.indexOf(best) ? String(r) : best), 'player');
}
