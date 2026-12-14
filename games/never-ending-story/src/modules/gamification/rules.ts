/**
 * Pure gamification rules shared by the Worker (authoritative) and tests. No I/O here.
 * 1.0.0: "Collect streak 7 days in a row" pays once per completed 7-day block of one streak run.
 * 1.2.0: "N Streak in a Row" tiers (7, 14, 30, 60, 90) over the clean run (won days in a row with no battery used);
 *   achievements are conditions on a metric (`metric_key >= threshold`, one row per tier), see metrics.ts.
 * Tier rows live in D1 (`achievement_defs`, migrations 020 + 021); the newest entry in achievements.json is the seed / fallback.
 */
import defsDoc from './achievements.json';
import { bangkokDay, dayLabel, mondayIndex } from '../../lib/streak';
import { GAM_VERSION } from './version';
import { meets, type Operator } from './metrics';

export type DayKind = 'win' | 'saved';

export type StreakBlockDef = {
  id: string;
  badge: string;
  kind: 'streak-block';
  blockDays: number;
  minWinDays: number;
  repeatable: boolean;
  badgeOnce: boolean;
  reward: { currency: string; amount: number };
};

/** 1.1.0: one entry for every game's first clear. `authority: 'client'` = kept in the player's save, no coins, not a server ledger row. */
export type FirstClearDef = {
  id: 'first-clear';
  kind: 'first-clear';
  authority: 'client';
  badge: null;
  repeatable: false;
  perGame: true;
  reward: null;
};

/** 1.4.0: a set of items to collect (e.g. Collect Zodiac Stars Z01-Z12). Client-held: progress is the items in the player's room storage. Earned only when all are owned. */
export type CollectionsDef = {
  id: string;
  kind: 'collections';
  authority: 'client';
  collection: string;
  items: string[];
  badge: null;
  repeatable: false;
  reward: null;
};

export type AchievementDef = StreakBlockDef | FirstClearDef | CollectionsDef;

/**
 * 1.2.0: a data-driven achievement rule (one row of D1 `achievement_defs`, migration 020). The seed below is what the
 * migration inserts and what the Worker falls back to before it ran. See GDD §14 for the generic API.
 */
export type AchievementRule = {
  key: string;
  /** The metric this tier is a condition on (registry in metrics.ts). A feature reports it with `setMetric(db, pid, metricKey, value, ...)`. */
  metricKey: string;
  /** Comparison of the metric against `threshold`. Only '>=' exists. */
  operator: Operator;
  threshold: number;
  /** Ordinal of this tier within its metric (1 = first). Unique per metric; the achievement list is shown in tier order. */
  tier: number;
  /** 'player': progress and grants belong to one player. 'global': one shared board (use with uniqueWinner). */
  scope: 'player' | 'global';
  /** Null = applies to any scope key the caller passes (e.g. every game); set = only that key (e.g. one game id). */
  scopeKey: string | null;
  /** Window of the grant: 'none' | 'day' | 'week' (Monday start) | 'month', all Asia/Bangkok. */
  period: 'none' | 'day' | 'week' | 'month';
  /** True: can be earned again each run (streak) / each window; false: once ever (or once per window when period is set). */
  repeatable: boolean;
  /** True: only ONE player can hold it per (key, scope key, window). Race-safe through a unique index. */
  uniqueWinner: boolean;
  /** `type` is a REWARD_CURRENCY key (streak_coin first). Null = no reward yet. */
  reward: { type: string; amount: number } | null;
  active: boolean;
  sort: number;
};

export type GamDefinitions = {
  currencies: { id: string; itemSlug: string }[];
  achievements: AchievementDef[];
  /** 1.2.0+: the seed of `achievement_defs`. */
  rules?: AchievementRule[];
};

const DEFS = defsDoc as unknown as Record<string, GamDefinitions>; // 1.2.0 stored `kind` rules; only the running version's `rules` are read

/** Definitions for a module version (default: this build). Throws on an unknown version: awards must never guess rules. */
export function definitionsFor(version: string = GAM_VERSION): GamDefinitions {
  const d = DEFS[version];
  if (!d) throw new Error(`no gamification definitions for ${version}`);
  return d;
}

/** Canonical JSON text of one definitions version (stored in gam_definitions with its sha256). */
export function definitionsText(version: string = GAM_VERSION): string {
  return JSON.stringify(definitionsFor(version));
}

export function streakBlockDef(version: string = GAM_VERSION): StreakBlockDef {
  const d = definitionsFor(version).achievements.find((a): a is StreakBlockDef => a.kind === 'streak-block');
  if (!d) throw new Error('no streak-block achievement');
  return d;
}

/** Minimal record shape (src/lib/streak.ts StreakRecord). `count` = win days of the live run; saved days bridge gaps. */
export type RunRecord = { count: number; lastDay: number | null; days: { day: number; kind: DayKind }[]; /** StreakRecord.clean (1.2.0); absent = 0. */ clean?: number };

/**
 * Calendar days of the live streak run that the record still remembers (history keeps 14 days), oldest first:
 * walk back from lastDay while every day is marked win or saved. `complete` = the whole run is in history
 * (its win days equal `count`), so days[0] is the run's first day. Otherwise the run started earlier.
 */
export function runChain(rec: RunRecord): { days: { day: number; kind: DayKind }[]; complete: boolean } {
  if (rec.lastDay === null || rec.count <= 0) return { days: [], complete: false };
  const marks = new Map<number, DayKind>();
  for (const d of rec.days) marks.set(d.day, d.kind);
  const out: { day: number; kind: DayKind }[] = [];
  let wins = 0;
  for (let day = rec.lastDay; marks.has(day) && wins < rec.count; day--) {
    const kind = marks.get(day)!;
    out.unshift({ day, kind });
    if (kind === 'win') wins++;
  }
  return { days: out, complete: wins >= rec.count && out[0]?.kind === 'win' };
}

export type BlockDay = { day: number; kind: DayKind };

export type Block = { index: number; startDay: number; endDay: number; winDays: number };

/**
 * Blocks of the current run that are fully proven by `known` days. `position` = calendar days since the run start
 * (start = 1). Block k covers calendar days 7k-6 .. 7k of the run.
 * A block counts only when all of its days are present and at least `minWinDays` are real wins
 * (battery-saved days count toward the 7). Older days without evidence leave their block unpaid.
 */
export function provenBlocks(runStart: number, position: number, known: ReadonlyMap<number, DayKind>, def: StreakBlockDef): Block[] {
  const out: Block[] = [];
  const n = def.blockDays;
  for (let k = 1; k * n <= position; k++) {
    const startDay = runStart + (k - 1) * n;
    const endDay = startDay + n - 1;
    let wins = 0;
    let complete = true;
    for (let day = startDay; day <= endDay; day++) {
      const kind = known.get(day);
      if (!kind) { complete = false; break; }
      if (kind === 'win') wins++;
    }
    if (complete && wins >= def.minWinDays) out.push({ index: k, startDay, endDay, winDays: wins });
  }
  return out;
}

/** Period key of a block: '<run start YYYY-MM-DD>#<block number>'. Unique per player and achievement. */
export function blockPeriodKey(runStartLabel: string, index: number): string {
  return `${runStartLabel}#${index}`;
}

/** Reward type to wallet currency. Add a row here (and an item in items.json) to introduce a reward type. */
export const REWARD_CURRENCY: Readonly<Record<string, string>> = { streak_coin: 'streak-coin' };

export function rewardCurrency(type: string): string | null {
  return REWARD_CURRENCY[type] ?? null;
}

/** Seed rules for a module version (1.2.0+), active or not, in display order. */
export function seedRules(version: string = GAM_VERSION): AchievementRule[] {
  return [...(definitionsFor(version).rules ?? [])].sort((a, b) => a.sort - b.sort || a.tier - b.tier || a.threshold - b.threshold);
}

/** Rules that react to `metricKey` for this scope key (inactive rules never match). Whether the value reaches them is `reached`. */
export function rulesFor(rules: readonly AchievementRule[], metricKey: string, scopeKey?: string): AchievementRule[] {
  return rules.filter((r) => r.active && r.metricKey === metricKey && (r.scopeKey === null || r.scopeKey === (scopeKey ?? null)));
}

/** Does the metric value satisfy this tier's condition? */
export const reached = (rule: AchievementRule, value: number): boolean => meets(rule.operator, value, rule.threshold);

/** Start label (YYYY-MM-DD, Bangkok) of the day / Monday-week / month containing `ms`; '' for 'none'. */
export function windowKey(period: AchievementRule['period'], ms: number): string {
  if (period === 'none') return '';
  const day = bangkokDay(ms);
  if (period === 'day') return dayLabel(day);
  if (period === 'week') return dayLabel(day - mondayIndex(day));
  return dayLabel(day).slice(0, 7);
}

/**
 * The idempotency key of one grant (player_achievements.period_key): the window (or the run, for a repeatable rule
 * without a period), prefixed by the scope key when there is one. A rule with no period that is not repeatable has ''.
 */
export function grantKey(rule: AchievementRule, ctx: { runKey?: string; scopeKey?: string; now: number }): string {
  const window = rule.period !== 'none' ? windowKey(rule.period, ctx.now) : rule.repeatable ? (ctx.runKey ?? '') : '';
  return ctx.scopeKey ? `${ctx.scopeKey}@${window}` : window;
}
