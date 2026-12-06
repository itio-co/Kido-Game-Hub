/**
 * Validation for the achievement admin API (gamification 1.2.0). Pure: no I/O, shared by the Worker and the tests.
 * It mirrors the CHECK constraints of `achievement_defs` (migration 020) so a bad request gets a clear field error
 * instead of a database failure: reward type and amount both set or both empty, unique winner only for the global scope,
 * threshold >= 1, tier >= 1, period / scope from their lists, and a known metric, operator and reward type.
 */
import { OPERATORS, metricKeys } from './metrics';
import { REWARD_CURRENCY, type AchievementRule } from './rules';

export type FieldIssue = { field: string; code: string };
export type Checked = { ok: true; rule: AchievementRule } | { ok: false; errors: FieldIssue[] };

/** Keys the router uses as path words. */
const RESERVED = ['stats', 'reward-types', 'metrics'];
export const KEY_RE = /^[a-z0-9][a-z0-9-]{1,47}$/;
export const SCOPE_KEY_RE = /^[A-Za-z0-9_-]{1,40}$/;
export const PERIODS = ['none', 'day', 'week', 'month'] as const;
export const SCOPES = ['player', 'global'] as const;
export const MAX_REWARD_AMOUNT = 10_000;
export const MAX_SORT = 9_999;
/** Fields a request body may carry. Anything else is rejected (`unknown-field`). `reason` goes to the audit row. */
const FIELDS = ['key', 'metricKey', 'operator', 'threshold', 'tier', 'scope', 'scopeKey', 'period', 'repeatable', 'uniqueWinner', 'reward', 'active', 'sort', 'reason'];

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/**
 * Merge `input` over `base` (or over defaults when creating) and check the result.
 * Create: `key`, `metricKey` and `threshold` are required (`tier` defaults to 1: the API picks the next free one). Update: `key` and
 * `metricKey` identify the rule and cannot change (`immutable`), because every grant is stored under the key and the metric decides
 * what reaches it.
 */
export function checkRule(input: unknown, base: AchievementRule | null): Checked {
  if (!isObj(input)) return { ok: false, errors: [{ field: 'body', code: 'bad-body' }] };
  const errors: FieldIssue[] = [];
  const bad = (field: string, code: string) => errors.push({ field, code });
  for (const k of Object.keys(input)) if (!FIELDS.includes(k)) bad(k, 'unknown-field');
  const has = (k: string) => Object.prototype.hasOwnProperty.call(input, k);

  let key = base?.key ?? '';
  if (has('key')) {
    if (base) { if (input.key !== base.key) bad('key', 'immutable'); }
    else if (typeof input.key !== 'string' || !KEY_RE.test(input.key) || RESERVED.includes(input.key)) bad('key', 'bad-key');
    else key = input.key;
  } else if (!base) bad('key', 'required');

  let metricKey = base?.metricKey ?? '';
  if (has('metricKey')) {
    if (base) { if (input.metricKey !== base.metricKey) bad('metricKey', 'immutable'); }
    else if (typeof input.metricKey !== 'string' || !metricKeys().includes(input.metricKey)) bad('metricKey', 'unknown-metric');
    else metricKey = input.metricKey;
  } else if (!base) bad('metricKey', 'required');

  let operator: AchievementRule['operator'] = base?.operator ?? '>=';
  if (has('operator')) {
    if (!(OPERATORS as readonly unknown[]).includes(input.operator)) bad('operator', 'bad-operator');
    else operator = input.operator as AchievementRule['operator'];
  }

  let threshold = base?.threshold ?? 1;
  if (has('threshold')) {
    if (!isInt(input.threshold) || input.threshold < 1 || input.threshold > 1_000_000) bad('threshold', 'bad-threshold');
    else threshold = input.threshold;
  } else if (!base) bad('threshold', 'required');

  let tier = base?.tier ?? 1;
  if (has('tier')) {
    if (!isInt(input.tier) || input.tier < 1 || input.tier > 999) bad('tier', 'bad-tier');
    else tier = input.tier;
  }

  let scope: AchievementRule['scope'] = base?.scope ?? 'player';
  if (has('scope')) {
    if (!SCOPES.includes(input.scope as never)) bad('scope', 'bad-scope');
    else scope = input.scope as AchievementRule['scope'];
  }

  let scopeKey: string | null = base?.scopeKey ?? null;
  if (has('scopeKey')) {
    if (input.scopeKey === null || input.scopeKey === '') scopeKey = null;
    else if (typeof input.scopeKey !== 'string' || !SCOPE_KEY_RE.test(input.scopeKey)) bad('scopeKey', 'bad-scope-key');
    else scopeKey = input.scopeKey;
  }

  let period: AchievementRule['period'] = base?.period ?? 'none';
  if (has('period')) {
    if (!PERIODS.includes(input.period as never)) bad('period', 'bad-period');
    else period = input.period as AchievementRule['period'];
  }

  const flag = (name: 'repeatable' | 'uniqueWinner' | 'active', fallback: boolean): boolean => {
    if (!has(name)) return fallback;
    if (typeof input[name] !== 'boolean') { bad(name, 'bad-flag'); return fallback; }
    return input[name] as boolean;
  };
  const repeatable = flag('repeatable', base?.repeatable ?? false);
  const uniqueWinner = flag('uniqueWinner', base?.uniqueWinner ?? false);
  const active = flag('active', base?.active ?? true);
  if (uniqueWinner && scope !== 'global') bad('uniqueWinner', 'unique-needs-global');

  let sort = base?.sort ?? 0;
  if (has('sort')) {
    if (!isInt(input.sort) || input.sort < 0 || input.sort > MAX_SORT) bad('sort', 'bad-sort');
    else sort = input.sort;
  }

  let reward: AchievementRule['reward'] = base?.reward ?? null;
  if (has('reward')) {
    if (input.reward === null) reward = null;
    else if (!isObj(input.reward)) bad('reward', 'bad-reward');
    else {
      const { type, amount } = input.reward;
      const empty = (type === undefined || type === null) && (amount === undefined || amount === null);
      if (empty) reward = null;
      else if (type === undefined || type === null || amount === undefined || amount === null) bad('reward', 'reward-incomplete');
      else if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(REWARD_CURRENCY, type)) bad('reward.type', 'unknown-reward-type');
      else if (!isInt(amount) || amount < 1 || amount > MAX_REWARD_AMOUNT) bad('reward.amount', 'bad-reward-amount');
      else reward = { type, amount };
    }
  }

  if (has('reason') && !reasonOf(input.reason).ok) bad('reason', 'bad-reason');
  if (errors.length) return { ok: false, errors };
  return { ok: true, rule: { key, metricKey, operator, threshold, tier, scope, scopeKey, period, repeatable, uniqueWinner, reward, active, sort } };
}

/** The audit reason: optional, 3..500 characters (the `gam_audit.reason` CHECK). Absent = a default text. */
export function reasonOf(v: unknown, fallback = 'achievement admin'): { ok: true; reason: string } | { ok: false } {
  if (v === undefined || v === null) return { ok: true, reason: fallback };
  if (typeof v !== 'string') return { ok: false };
  const t = v.trim();
  return t.length >= 3 && t.length <= 500 ? { ok: true, reason: t } : { ok: false };
}

/** Reward types the admin can pick: the wallet currency each one pays into. */
export function rewardTypes(): { type: string; currency: string }[] {
  return Object.entries(REWARD_CURRENCY).map(([type, currency]) => ({ type, currency }));
}
