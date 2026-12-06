/**
 * Generic rule engine (module `rules`): a rule set is an ordered list of `{ when, then }` plus `otherwise`.
 * The first rule whose condition holds gives the outcome. Conditions are structured JSON over named metrics, never a string
 * DSL: `{ metric, op, value }`, `{ all: [...] }`, `{ any: [...] }`. Nothing here knows what the outcome means (stars, a reward, an unlock).
 */

export type Op = '<=' | '<' | '>=' | '>' | '==' | '!=';
export const OPS: readonly Op[] = ['<=', '<', '>=', '>', '==', '!='];
export type Value = number | boolean | string;
export type Outcome = number | string | boolean;
export type Cond = { metric: string; op: Op; value: Value } | { all: Cond[] } | { any: Cond[] };
export type Rule<T extends Outcome = Outcome> = { when: Cond; then: T };
export type RuleSet<T extends Outcome = Outcome> = { rules: Rule<T>[]; otherwise: T };
/** Bilingual text a registration carries, so a new rule set needs no locale-file change. */
export type Labels = { th: string; en: string };
export const labelOf = (l: Labels | undefined, locale: 'th' | 'en', fallback: string): string => l?.[locale] || l?.en || fallback;
export type Facts = Record<string, Value | null | undefined>;

/** What a rule set may talk about. The registry holds these; the editor and `validateRuleSet` use them. */
export type MetricSpec = {
  id: string;
  /** `number` (default) or `boolean`. */
  type?: 'number' | 'boolean';
  /** Which direction is good, for editors that show it. Not used by evaluation. */
  better?: 'lower' | 'higher';
  label?: Labels;
  /** Short unit word for previews (e.g. trips, hints). */
  unit?: Labels;
  min?: number;
  max?: number;
  integer?: boolean;
};

export const LIMITS = { rules: 20, conds: 12, depth: 3, number: 1_000_000_000, text: 40 } as const;
export const METRIC_ID = /^[A-Za-z][A-Za-z0-9_.-]{0,31}$/;

const isGroup = (c: Cond): c is { all: Cond[] } | { any: Cond[] } => 'all' in c || 'any' in c;

function holds(op: Op, a: Value, b: Value): boolean {
  switch (op) {
    case '<=': return typeof a === 'number' && typeof b === 'number' && a <= b;
    case '<': return typeof a === 'number' && typeof b === 'number' && a < b;
    case '>=': return typeof a === 'number' && typeof b === 'number' && a >= b;
    case '>': return typeof a === 'number' && typeof b === 'number' && a > b;
    case '==': return a === b;
    case '!=': return a !== b;
  }
}

/** A metric that is missing from `facts` fails every comparison (even `!=`), so a rule never fires on data it was not given. */
export function matches(cond: Cond, facts: Facts): boolean {
  if ('all' in cond) return cond.all.every((c) => matches(c, facts));
  if ('any' in cond) return cond.any.some((c) => matches(c, facts));
  const v = facts[cond.metric];
  return v !== undefined && v !== null && holds(cond.op, v, cond.value);
}

export function evaluate<T extends Outcome>(set: RuleSet<T>, facts: Facts): T {
  for (const r of set.rules) if (matches(r.when, facts)) return r.then;
  return set.otherwise;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function checkCond(c: unknown, path: string, depth: number, specs: Map<string, MetricSpec> | null, out: string[]): void {
  if (!isObj(c)) { out.push(`${path}: condition must be an object`); return; }
  const keys = Object.keys(c);
  if ('all' in c || 'any' in c) {
    const k = 'all' in c ? 'all' : 'any';
    const list = c[k];
    if (keys.length !== 1) out.push(`${path}: a group has only "${k}"`);
    if (depth >= LIMITS.depth) { out.push(`${path}: groups nest at most ${LIMITS.depth} deep`); return; }
    if (!Array.isArray(list) || list.length > LIMITS.conds) { out.push(`${path}.${k}: needs a list of at most ${LIMITS.conds} conditions`); return; }
    list.forEach((x, i) => checkCond(x, `${path}.${k}[${i}]`, depth + 1, specs, out));
    return;
  }
  if (keys.some((k) => k !== 'metric' && k !== 'op' && k !== 'value')) out.push(`${path}: unknown field`);
  const { metric, op, value } = c as { metric?: unknown; op?: unknown; value?: unknown };
  if (typeof metric !== 'string' || !METRIC_ID.test(metric)) { out.push(`${path}: bad metric id`); return; }
  if (!OPS.includes(op as Op)) { out.push(`${path}: bad operator`); return; }
  const spec = specs?.get(metric);
  if (specs && !spec) { out.push(`${path}: unknown metric "${metric}"`); return; }
  const kind = spec?.type ?? (typeof value === 'boolean' ? 'boolean' : 'number');
  if (kind === 'boolean') {
    if (typeof value !== 'boolean') out.push(`${path}: "${metric}" is true/false`);
    else if (op !== '==' && op !== '!=') out.push(`${path}: "${metric}" only compares with == or !=`);
    return;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > LIMITS.number) { out.push(`${path}: value must be a finite number`); return; }
  if (spec?.integer && !Number.isInteger(value)) out.push(`${path}: "${metric}" is a whole number`);
  if (spec?.min !== undefined && value < spec.min) out.push(`${path}: "${metric}" is at least ${spec.min}`);
  if (spec?.max !== undefined && value > spec.max) out.push(`${path}: "${metric}" is at most ${spec.max}`);
}

const outcomeOk = (v: unknown, allowed?: readonly Outcome[]): v is Outcome =>
  allowed ? allowed.includes(v as Outcome)
    : typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= LIMITS.number) || (typeof v === 'string' && v.length > 0 && v.length <= LIMITS.text);

/**
 * Problems with a rule set (empty = valid). Always checks the shape and the size limits. With `metrics` every metric must be listed
 * (and in its range / whole-number rule); with `outcomes` every outcome must be one of them. The Worker has no registry, so it checks the shape only.
 */
export function validateRuleSet(set: unknown, opts: { metrics?: readonly MetricSpec[]; outcomes?: readonly Outcome[] } = {}): string[] {
  const out: string[] = [];
  if (!isObj(set)) return ['rule set must be an object'];
  if (Object.keys(set).some((k) => k !== 'rules' && k !== 'otherwise')) out.push('unknown field');
  if (!Array.isArray(set.rules) || set.rules.length > LIMITS.rules) return [...out, `rules: needs a list of at most ${LIMITS.rules}`];
  if (!outcomeOk(set.otherwise, opts.outcomes)) out.push('otherwise: bad outcome');
  const specs = opts.metrics ? new Map(opts.metrics.map((m) => [m.id, m])) : null;
  set.rules.forEach((r, i) => {
    if (!isObj(r) || Object.keys(r).some((k) => k !== 'when' && k !== 'then')) { out.push(`rules[${i}]: needs { when, then }`); return; }
    checkCond(r.when, `rules[${i}].when`, 0, specs, out);
    if (!outcomeOk(r.then, opts.outcomes)) out.push(`rules[${i}].then: bad outcome`);
  });
  return out;
}

export const sameRuleSet = (a: RuleSet, b: RuleSet): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Flat list of leaf comparisons of a condition (groups are walked, not kept). For previews and the editor. */
export function leaves(c: Cond): { metric: string; op: Op; value: Value }[] {
  return isGroup(c) ? ('all' in c ? c.all : c.any).flatMap(leaves) : [c];
}
