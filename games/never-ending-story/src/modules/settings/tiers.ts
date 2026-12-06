/**
 * Tier view of a rule set (module `settings`): outcomes strictest first (e.g. 3, 2 stars), a limit per number metric per tier, then
 * `otherwise`. Tier i holds when every metric with a limit is at its limit (`<=` for `better: lower`, `>=` for `higher`) and, for the
 * `flagsAt` tier, every chosen yes/no metric is true. A limit of null = no limit at that tier. Generic: nothing here knows stars.
 */
import type { Cond, MetricSpec, Outcome, RuleSet } from '../rules/engine.ts';
import type { Problem } from './schema.ts';

export type TierSpecData = { outcomes: readonly Outcome[]; otherwise: Outcome; flagsAt?: Outcome };
export type TierMetric = Pick<MetricSpec, 'id' | 'better' | 'min' | 'max' | 'integer' | 'type'>;
/** limits[metric][tierIndex] */
export type TierValue = { limits: Record<string, (number | null)[]>; flags: string[] };

const numberMetrics = (m: readonly TierMetric[]) => m.filter((x) => x.type !== 'boolean');
const flagMetrics = (m: readonly TierMetric[]) => m.filter((x) => x.type === 'boolean');
const opOf = (m: TierMetric) => (m.better === 'higher' ? '>=' : '<=');
const flagsTier = (spec: TierSpecData) => Math.max(0, spec.outcomes.indexOf(spec.flagsAt ?? spec.outcomes[0]));

export function buildTiers(metrics: readonly TierMetric[], spec: TierSpecData, v: TierValue): RuleSet {
  const nums = numberMetrics(metrics);
  return {
    rules: spec.outcomes.map((then, i) => {
      const all: Cond[] = nums.filter((m) => v.limits[m.id]?.[i] != null).map((m) => ({ metric: m.id, op: opOf(m), value: v.limits[m.id][i] as number }));
      if (i === flagsTier(spec)) for (const f of v.flags) all.push({ metric: f, op: '==', value: true });
      return { when: { all }, then };
    }),
    otherwise: spec.otherwise,
  };
}

/** Rule set -> tiers, or null when it is not the shape `buildTiers` writes (a hand-made rule set: the form shows the full editor). */
export function parseTiers(set: RuleSet, metrics: readonly TierMetric[], spec: TierSpecData): TierValue | null {
  if (set.otherwise !== spec.otherwise || set.rules.length !== spec.outcomes.length) return null;
  const nums = numberMetrics(metrics), flags = flagMetrics(metrics);
  const out: TierValue = { limits: Object.fromEntries(nums.map((m) => [m.id, spec.outcomes.map(() => null)])), flags: [] };
  for (let i = 0; i < spec.outcomes.length; i++) {
    const r = set.rules[i];
    if (r.then !== spec.outcomes[i]) return null;
    const list = 'all' in r.when ? r.when.all : 'any' in r.when ? null : [r.when];
    if (!list) return null;
    for (const c of list) {
      if (!('metric' in c)) return null;
      const m = nums.find((x) => x.id === c.metric);
      if (m) {
        if (c.op !== opOf(m) || typeof c.value !== 'number' || out.limits[m.id][i] !== null) return null;
        out.limits[m.id][i] = c.value;
      } else if (i === flagsTier(spec) && flags.some((f) => f.id === c.metric) && c.op === '==' && c.value === true) out.flags.push(c.metric);
      else return null;
    }
  }
  return out;
}

/**
 * Problems with tier limits: `range` (outside the metric's min..max or not whole), `order` (a stricter tier must be at least as strict
 * as the next one: vars a / b = tier indexes), `needStricter` (a limit on a looser tier needs one on every stricter tier).
 */
export function tierErrors(metrics: readonly TierMetric[], spec: TierSpecData, v: TierValue): Problem[] {
  const out: Problem[] = [];
  for (const m of numberMetrics(metrics)) {
    const lim = v.limits[m.id] ?? [];
    lim.forEach((x, i) => {
      if (x === null) return;
      if (typeof x !== 'number' || !Number.isFinite(x) || (m.min !== undefined && x < m.min) || (m.max !== undefined && x > m.max) || (m.integer && !Number.isInteger(x)))
        out.push({ field: m.id, code: 'tierRange', vars: { tier: i, min: m.min ?? '-', max: m.max ?? '-' } });
    });
    for (let i = 0; i + 1 < spec.outcomes.length; i++) {
      const a = lim[i], b = lim[i + 1];
      if (typeof a === 'number' && typeof b === 'number' && (m.better === 'higher' ? a < b : a > b)) out.push({ field: m.id, code: 'tierOrder', vars: { a: i, b: i + 1 } });
      if ((a === null || a === undefined) && typeof b === 'number') out.push({ field: m.id, code: 'tierNeedStricter', vars: { a: i, b: i + 1 } });
    }
  }
  const flagIds = flagMetrics(metrics).map((f) => f.id);
  if (v.flags.some((f) => !flagIds.includes(f))) out.push({ code: 'tierFlag' });
  return out;
}
