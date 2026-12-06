/**
 * Star rules (module `star-rules`): a thin layer over `rules`. A game declares what its stars are measured by (metrics such as trips,
 * hints, score, steps; optional yes/no conditions such as "full cover") and the default thresholds, and calls `computeStars`.
 * A star rule is a rule set `stars:<gameId>` whose outcomes are 1 / 2 / 3, built from per-metric thresholds:
 *   3 stars: every metric is at its 3-star limit (and every required condition holds)
 *   2 stars: every metric is at its 2-star limit
 *   1 star:  otherwise (never 0, never a fail)
 * A threshold of `null` means no limit for that star level. God can replace the thresholds (all levels, or one level / difficulty)
 * without a deploy; nothing here knows any game.
 */
import { labelOf, type Cond, type Labels, type MetricSpec, type RuleSet } from '../rules/engine.ts';
import { evaluateRuleSet, registerRuleSet, overrideFor, type RuleSetDef } from '../rules/registry.ts';
import { describeSet } from '../rules/describe.ts';
import { registerSettings } from '../settings/registry.ts';
import type { TierSpec } from '../settings/schema.ts';

export type Stars = 1 | 2 | 3;
export type StarMetric = Omit<MetricSpec, 'type' | 'better'> & { better: 'lower' | 'higher' };
export type StarFlag = { id: string; label?: Labels };
/** Per metric: the limit for 3 stars and for 2 stars. `null` = no limit. `lower` metrics: result must be <= the limit; `higher`: >=. */
export type StarThresholds = { three: number | null; two: number | null };
export type StarSettings = { metrics: Record<string, StarThresholds>; /** Flag ids that must be true for 3 stars. */ flags?: string[] };
export type StarRuleDef = {
  metrics: StarMetric[];
  /** Yes/no facts a game may require for 3 stars (e.g. `fullCover`). */
  flags?: StarFlag[];
  defaults: StarSettings | ((scope?: string) => StarSettings);
  /** Level / difficulty ids God can set separately. Omit when one rule covers the game. */
  scopes?: string[];
  /** Another game id whose stored rule applies when this game has none (e.g. `hints`, the shared hint rule). */
  fallback?: string;
  label?: Labels;
};
export type StarContext = { level?: string | null; difficulty?: string | null };

export const STAR_PREFIX = 'stars:';
export const starId = (gameId: string): string => `${STAR_PREFIX}${gameId}`;
export const GAME_ID_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;
export const STAR_LIMIT_MAX = 1_000_000;
const STAR_OUTCOMES = [3, 2, 1] as const;
const starLabel = (n: number | string | boolean, locale: 'th' | 'en') => (locale === 'th' ? `${n} ดาว` : `${n} star${n === 1 ? '' : 's'}`);

/** Tier view for the generic settings form: columns "3-star limit", "2-star limit", otherwise 1; yes/no conditions belong to 3 stars. */
export const STAR_TIERS: TierSpec = { outcomes: [3, 2], otherwise: 1, flagsAt: 3, label: (o, locale) => (locale === 'th' ? `เกณฑ์ ${o} ดาว` : `${o}-star limit`) };

const leaf = (m: StarMetric, value: number): Cond => ({ metric: m.id, op: m.better === 'lower' ? '<=' : '>=', value });

/** Thresholds → rule set (the only place the 3 / 2 / 1 shape is written). */
export function buildStarRuleSet(metrics: readonly StarMetric[], s: StarSettings): RuleSet<number> {
  const three: Cond[] = [
    ...metrics.filter((m) => s.metrics[m.id]?.three != null).map((m) => leaf(m, s.metrics[m.id].three as number)),
    ...(s.flags ?? []).map((id): Cond => ({ metric: id, op: '==', value: true })),
  ];
  const two: Cond[] = metrics.filter((m) => s.metrics[m.id]?.two != null).map((m) => leaf(m, s.metrics[m.id].two as number));
  return { rules: [{ when: { all: three }, then: 3 }, { when: { all: two }, then: 2 }], otherwise: 1 };
}

const asLeaves = (c: Cond): Extract<Cond, { metric: string }>[] | null => {
  const list = 'all' in c ? c.all : [c];
  return 'any' in c || !list.every((x) => 'metric' in x) ? null : (list as Extract<Cond, { metric: string }>[]);
};

/** Rule set → thresholds, or null when it is not the 3 / 2 / 1 shape `buildStarRuleSet` writes (a hand-made rule set). */
export function parseStarRuleSet(set: RuleSet, metrics: readonly StarMetric[], flags: readonly StarFlag[] = []): StarSettings | null {
  if (set.rules.length !== 2 || set.otherwise !== 1 || set.rules[0].then !== 3 || set.rules[1].then !== 2) return null;
  const three = asLeaves(set.rules[0].when), two = asLeaves(set.rules[1].when);
  if (!three || !two) return null;
  const out: StarSettings = { metrics: Object.fromEntries(metrics.map((m) => [m.id, { three: null, two: null } as StarThresholds])), flags: [] };
  const take = (list: typeof three, key: 'three' | 'two') => {
    for (const c of list) {
      const m = metrics.find((x) => x.id === c.metric);
      if (m) {
        if (c.op !== (m.better === 'lower' ? '<=' : '>=') || typeof c.value !== 'number' || out.metrics[m.id][key] !== null) return false;
        out.metrics[m.id][key] = c.value;
      } else if (key === 'three' && flags.some((f) => f.id === c.metric) && c.op === '==' && c.value === true) out.flags!.push(c.metric);
      else return false;
    }
    return true;
  };
  return take(three, 'three') && take(two, 'two') ? out : null;
}

/** Problems with a settings object (empty = valid): known metrics, sane numbers, monotonic limits. Same check on the page and the Worker. */
export function starSettingsErrors(metrics: readonly Pick<StarMetric, 'id' | 'better'>[], s: unknown, flagIds?: readonly string[]): string[] {
  const out: string[] = [];
  if (!s || typeof s !== 'object') return ['settings must be an object'];
  const { metrics: byId, flags } = s as StarSettings;
  if (!byId || typeof byId !== 'object') return ['metrics missing'];
  for (const m of metrics) {
    const t = byId[m.id];
    if (!t || typeof t !== 'object') { out.push(`${m.id}: missing`); continue; }
    for (const k of ['three', 'two'] as const) {
      const v = t[k];
      if (v !== null && (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > STAR_LIMIT_MAX)) out.push(`${m.id}.${k}: a number from 0 to ${STAR_LIMIT_MAX}, or empty for no limit`);
    }
    if (typeof t.three === 'number' && typeof t.two === 'number' && (m.better === 'lower' ? t.three > t.two : t.three < t.two)) out.push(`${m.id}: the 3-star limit must be ${m.better === 'lower' ? 'at most' : 'at least'} the 2-star limit`);
    if (t.three === null && t.two !== null) out.push(`${m.id}: a 2-star limit needs a 3-star limit too`);
  }
  if (Object.keys(byId).some((k) => !metrics.some((m) => m.id === k))) out.push('unknown metric');
  if (flags !== undefined && (!Array.isArray(flags) || flags.some((f) => typeof f !== 'string' || (flagIds && !flagIds.includes(f))))) out.push('flags: unknown condition');
  return out;
}

type Registered = { gameId: string; def: StarRuleDef; set: RuleSetDef };
const games = new Map<string, Registered>();

const settingsFor = (def: StarRuleDef, scope?: string): StarSettings => (typeof def.defaults === 'function' ? def.defaults(scope) : def.defaults);

/** Declare a game's star rule. Returns a handle: `const stars = registerStarRule('river-crossing', {...}); stars.compute({ trips }, { level })`. */
export function registerStarRule(gameId: string, def: StarRuleDef) {
  if (!GAME_ID_RE.test(gameId)) throw new Error(`bad star rule game id "${gameId}"`);
  const metrics: MetricSpec[] = [
    ...def.metrics.map((m): MetricSpec => ({ min: 0, max: STAR_LIMIT_MAX, ...m, type: 'number' })),
    ...(def.flags ?? []).map((f): MetricSpec => ({ id: f.id, type: 'boolean', label: f.label })),
  ];
  const set = registerRuleSet({
    id: starId(gameId), metrics, outcomes: STAR_OUTCOMES, scopes: def.scopes, label: def.label, group: 'stars',
    fallback: def.fallback ? starId(def.fallback) : undefined,
    outcomeLabel: starLabel,
    defaults: (scope) => buildStarRuleSet(def.metrics, settingsFor(def, scope)),
  });
  games.set(gameId, { gameId, def, set });
  // settings 0.1.0: the same rule as a generic setting (one `rules` field, tier view), so the God Settings form edits it. Storage stays rules:stars:<gameId>.
  registerSettings({
    ns: 'stars', id: gameId, group: 'stars', owner: gameId === 'hints' ? 'shared' : gameId, label: def.label, scopes: def.scopes,
    fields: [{ id: 'rule', type: 'rules', ruleSet: set.id, label: { th: 'เงื่อนไขดาว', en: 'Star rule' }, tiers: STAR_TIERS }],
    defaults: (scope?: string) => ({ rule: buildStarRuleSet(def.metrics, settingsFor(def, scope)) }),
    preview: (v, _scope, locale) => describeStarRule(gameId, v.rule as RuleSet, locale),
    note: 'stars.appliesNew',
  });
  return { id: set.id, gameId, compute: (result: Record<string, number | boolean | null | undefined>, ctx: StarContext = {}) => computeStars(gameId, result, ctx) };
}

export const registeredStarGames = (): Registered[] => [...games.values()];
export const starGame = (gameId: string): Registered | undefined => games.get(gameId);

/** Stars (1-3) for a result. `result` holds the metric values (and yes/no facts) the game declared. Level wins over difficulty as the scope. */
export function computeStars(gameId: string, result: Record<string, number | boolean | null | undefined>, ctx: StarContext = {}): Stars {
  if (!games.has(gameId)) throw new Error(`no star rule registered for "${gameId}"`);
  return evaluateRuleSet<number>(starId(gameId), result, ctx.level ?? ctx.difficulty ?? null) as Stars;
}

/** The thresholds in force for a game / scope: God's stored rule when it has the 3 / 2 / 1 shape, else the code defaults. `custom` = a hand-made rule set. */
export function effectiveSettings(gameId: string, scope?: string | null): { settings: StarSettings | null; stored: boolean } {
  const g = games.get(gameId);
  if (!g) throw new Error(`no star rule registered for "${gameId}"`);
  const o = overrideFor(starId(gameId), scope);
  if (!o) return { settings: settingsFor(g.def, scope ?? undefined), stored: false };
  return { settings: parseStarRuleSet(o, g.def.metrics, g.def.flags), stored: true };
}

/** Plain text of thresholds, e.g. ["ไม่เกิน 3 เที่ยว = 3 ดาว", "ไม่เกิน 4 เที่ยว = 2 ดาว", "นอกนั้น = 1 ดาว"]. */
export function previewStars(def: Pick<StarRuleDef, 'metrics' | 'flags'>, s: StarSettings, locale: 'th' | 'en'): string[] {
  const th = locale === 'th';
  const part = (m: StarMetric, v: number) => `${m.better === 'lower' ? (th ? 'ไม่เกิน' : 'at most') : (th ? 'ตั้งแต่' : 'at least')} ${v}${m.unit ? ` ${labelOf(m.unit, locale, '')}` : ''}`;
  const line = (n: 3 | 2) => {
    const parts = def.metrics.filter((m) => s.metrics[m.id]?.[n === 3 ? 'three' : 'two'] != null).map((m) => `${labelOf(m.label, locale, m.id)} ${part(m, s.metrics[m.id][n === 3 ? 'three' : 'two'] as number)}`);
    if (n === 3) for (const id of s.flags ?? []) parts.push(labelOf(def.flags?.find((f) => f.id === id)?.label, locale, id));
    return `${parts.length ? parts.join(th ? ' และ ' : ' and ') : th ? 'ทุกกรณี' : 'any result'} = ${starLabel(n, locale)}`;
  };
  return [line(3), line(2), `${th ? 'นอกนั้น' : 'otherwise'} = ${starLabel(1, locale)}`];
}

/** Text for any star rule set, including hand-made ones (falls back to the generic rule text). */
export function describeStarRule(gameId: string, set: RuleSet, locale: 'th' | 'en'): string[] {
  const g = games.get(gameId);
  if (!g) return [];
  const friendly = parseStarRuleSet(set, g.def.metrics, g.def.flags);
  if (friendly) return previewStars(g.def, friendly, locale);
  const d = describeSet(set, g.set, locale);
  return [...d.lines, d.otherwise];
}

// ---- the shared hint rule: 0 hints = 3 stars, 1 = 2, 2 or more = 1 (what every hint game used before star rules) ----
const HINT_METRIC: StarMetric = { id: 'hints', better: 'lower', integer: true, label: { th: 'คำใบ้ที่ใช้', en: 'Hints used' }, unit: { th: 'ครั้ง', en: 'hints' } };
/** Spread into a game's registration: `registerStarRule('connecting-star', { ...HINT_STAR_RULE, fallback: 'hints', label })`. */
export const HINT_STAR_RULE: StarRuleDef = { metrics: [HINT_METRIC], defaults: { metrics: { hints: { three: 0, two: 1 } } } };
const hintsHandle = registerStarRule('hints', { ...HINT_STAR_RULE, label: { th: 'ดาวจากคำใบ้ (กติกากลาง)', en: 'Stars from hints (shared rule)' } });
/** The shared hint rule as a function: 0 hints → 3, 1 → 2, more → 1. */
export const starsFromHintCount = (hints: number): Stars => hintsHandle.compute({ hints: Math.max(0, hints) });
