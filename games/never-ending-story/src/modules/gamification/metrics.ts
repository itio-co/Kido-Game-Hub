/**
 * Metrics (gamification 1.3.0): the numeric layer under achievements. A metric is one number per player
 * (`player_metrics`: value + run_key). Features only UPDATE metrics (`setMetric` / `incrementMetric` in server.ts);
 * achievements are conditions on a metric (`metric >= threshold`, one row per tier) with a reward, and the engine
 * evaluates a metric's tiers whenever it changes. This file is the registry: add a row to introduce a metric.
 * Pure data, shared by the Worker, the admin page and the tests.
 */
export type MetricDef = {
  key: string;
  /** English fallback; the UI shows `gam.metric.<key>.label` / `.desc` from the locales when present. */
  label: string;
  description: string;
  unit: 'days' | 'count';
};

export const METRICS: readonly MetricDef[] = [
  {
    key: 'streak_in_a_row',
    label: 'Streak in a row',
    description: 'Consecutive days won without using a battery. Keeps growing while the streak is unbroken; a battery use or a missed day ends the run, and the next win starts a new run at 1.',
    unit: 'days',
  },
];

export const STREAK_METRIC = 'streak_in_a_row';

export const metricKeys = (): string[] => METRICS.map((m) => m.key);
export const metricOf = (key: string): MetricDef | null => METRICS.find((m) => m.key === key) ?? null;
/** Metric keys that old rows stored as `kind` (migration 020 seeds). */
export const LEGACY_KIND_METRIC: Readonly<Record<string, string>> = { streak_days: STREAK_METRIC };

/** Operators a tier condition can use. Only `>=` for now (a metric that grows past a threshold). */
export const OPERATORS = ['>='] as const;
export type Operator = (typeof OPERATORS)[number];
export const meets = (op: Operator, value: number, threshold: number): boolean => (op === '>=' ? value >= threshold : false);
