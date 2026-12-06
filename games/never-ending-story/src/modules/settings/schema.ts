/**
 * Settings schema (module `settings`): what a game or module lets God tune, as data. Field types: number, enum, boolean, text and
 * rules (a rule set of the `rules` module). Pure TS, no i18n runtime: the Worker, tests and the God page all use `fieldErrors`.
 * The Worker has no registry, so `wireSchema` turns a definition into the plain JSON the page posts with every save.
 */
import { validateRuleSet, type Labels, type MetricSpec, type Outcome, type RuleSet } from '../rules/engine.ts';

export type Locale = 'th' | 'en';
/** Inline `{ th, en }` (no locale-file change for a new game) or an i18n key the page translates. */
export type Text = Labels | string;
export type Value = number | string | boolean | null | RuleSet;
export type Values = Record<string, Value>;

type Base = { id: string; label?: Text; help?: Text };
export type NumberField = Base & { type: 'number'; min?: number; max?: number; step?: number; integer?: boolean; /** Editor hint only. */ better?: 'lower' | 'higher'; unit?: Text; /** Empty = null allowed. */ nullable?: boolean };
export type EnumField = Base & { type: 'enum'; options: readonly { value: string; label?: Text }[] };
export type BooleanField = Base & { type: 'boolean' };
export type TextField = Base & { type: 'text'; maxLength?: number; /** RegExp source, checked on page and Worker. */ pattern?: string };
/** Tier view of a rule set: outcomes strictest first (e.g. 3, 2), one limit per number metric per tier, then `otherwise`. */
export type TierSpec = { outcomes: readonly Outcome[]; otherwise: Outcome; /** Tier whose rule also needs the chosen yes/no metrics. Default: the first. */ flagsAt?: Outcome; label?: (o: Outcome, locale: Locale) => string };
/** Value lives in the `rules` store (`rules:<ruleSet>[@scope]`); metrics and outcomes come from the rules registry. */
export type RulesField = Base & { type: 'rules'; ruleSet: string; tiers?: TierSpec };
export type Field = NumberField | EnumField | BooleanField | TextField | RulesField;

export type Problem = { field?: string; code: string; message?: Text; vars?: Record<string, string | number> };

export type SettingsDef<V extends Values = Values> = {
  ns: string;
  id: string;
  label?: Text;
  /** God page section / filter (e.g. `stars`, `lab`). Free text. */
  group?: string;
  /** Owning game / module id. Defaults to `id`. Use `shared` for a rule not owned by one game (e.g. stars:hints). */
  owner?: string;
  fields: readonly Field[];
  defaults: V | ((scope?: string) => V);
  /** Scope ids God can set separately ("per level"). '' in the picker = all scopes (the default). */
  scopes?: readonly string[];
  scopeLabel?: (scope: string, locale: Locale) => string;
  /** false: God-only, never sent by GET /api/settings. Default true (players' devices need the value). */
  public?: boolean;
  /** Cross-field checks, on the page and on every read (a stored set that fails falls back to the defaults). */
  validate?: (values: V, scope?: string) => Problem[];
  /** Live example lines for the God form (values are valid when called). */
  preview?: (values: V, scope: string | undefined, locale: Locale) => string[];
  /** One more note under the form, e.g. "applies to new results only". */
  note?: Text;
};

export const NAME_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;
export const FIELD_RE = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
export const SCOPE_RE = /^[A-Za-z0-9_.-]{1,48}$/;
export const LIMITS = { fields: 32, text: 200, options: 32, number: 1_000_000_000 } as const;
export const settingsKey = (ns: string, id: string, scope?: string | null): string => `${ns}:${id}${scope ? `@${scope}` : ''}`;

export const textOf = (x: Text | undefined, locale: Locale, fallback: string, translate?: (key: string) => string): string =>
  x === undefined ? fallback : typeof x === 'string' ? (translate ? translate(x) : x) : x[locale] || x.en || fallback;

// ---- wire form: what the Worker sees ----
export type WireMetric = Pick<MetricSpec, 'id' | 'type' | 'better' | 'min' | 'max' | 'integer'>;
export type WireField =
  | Omit<NumberField, 'label' | 'help' | 'unit'>
  | { id: string; type: 'enum'; options: string[] }
  | { id: string; type: 'boolean' }
  | Omit<TextField, 'label' | 'help'>
  | { id: string; type: 'rules'; ruleSet: string; metrics: WireMetric[]; outcomes: Outcome[]; tiers?: { outcomes: Outcome[]; otherwise: Outcome; flagsAt?: Outcome } };
export type WireSchema = { fields: WireField[]; public?: boolean };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= LIMITS.number;

/** Problems with a posted schema (shape and limits only). */
export function wireSchemaErrors(s: unknown): string[] {
  if (!isObj(s) || !Array.isArray(s.fields)) return ['schema: needs { fields: [] }'];
  if (s.public !== undefined && typeof s.public !== 'boolean') return ['schema.public: true/false'];
  const fields = s.fields as unknown[];
  if (fields.length < 1 || fields.length > LIMITS.fields) return [`schema: 1 to ${LIMITS.fields} fields`];
  const out: string[] = [];
  const seen = new Set<string>();
  fields.forEach((f, i) => {
    if (!isObj(f) || typeof f.id !== 'string' || !FIELD_RE.test(f.id)) { out.push(`fields[${i}]: bad id`); return; }
    if (seen.has(f.id)) out.push(`fields[${i}]: duplicate id`);
    seen.add(f.id);
    switch (f.type) {
      case 'number':
        for (const k of ['min', 'max', 'step'] as const) if (f[k] !== undefined && !finite(f[k])) out.push(`${f.id}.${k}: a number`);
        break;
      case 'enum':
        if (!Array.isArray(f.options) || !f.options.length || f.options.length > LIMITS.options || f.options.some((o) => typeof o !== 'string' || !o || o.length > 64)) out.push(`${f.id}.options: 1 to ${LIMITS.options} strings`);
        break;
      case 'boolean': break;
      case 'text':
        if (f.maxLength !== undefined && (!Number.isInteger(f.maxLength) || (f.maxLength as number) < 1 || (f.maxLength as number) > LIMITS.text)) out.push(`${f.id}.maxLength: 1 to ${LIMITS.text}`);
        if (f.pattern !== undefined) { try { if (typeof f.pattern !== 'string' || f.pattern.length > 100) throw new Error(); new RegExp(f.pattern); } catch { out.push(`${f.id}.pattern: bad (a RegExp of at most 100 characters)`); } }
        break;
      case 'rules':
        if (typeof f.ruleSet !== 'string' || !/^[a-z0-9][a-z0-9:_.-]{0,63}$/.test(f.ruleSet)) out.push(`${f.id}.ruleSet: bad id`);
        if (!Array.isArray(f.metrics) || !f.metrics.length || f.metrics.length > 16 || f.metrics.some((m) => !isObj(m) || typeof m.id !== 'string' || (m.better !== undefined && m.better !== 'lower' && m.better !== 'higher'))) out.push(`${f.id}.metrics: bad list`);
        if (!Array.isArray(f.outcomes) || !f.outcomes.length || f.outcomes.length > 16) out.push(`${f.id}.outcomes: bad list`);
        if (f.tiers !== undefined && (!isObj(f.tiers) || !Array.isArray(f.tiers.outcomes) || !f.tiers.outcomes.length)) out.push(`${f.id}.tiers: bad`);
        break;
      default: out.push(`${f.id}: unknown type`);
    }
  });
  return out;
}

/**
 * Problems with one value (empty = valid), as codes the page turns into text: type, range, integer, option, length, pattern, rules.
 * `rules` fields check the rule set against the metrics and outcomes (tier order is checked by tiers.ts).
 */
export function fieldErrors(f: Field | WireField, v: unknown): Problem[] {
  const p = (code: string, vars?: Problem['vars']): Problem[] => [{ field: f.id, code, vars }];
  switch (f.type) {
    case 'number': {
      if (v === null) return (f as NumberField).nullable ? [] : p('required');
      if (!finite(v)) return p('type');
      if (f.integer && !Number.isInteger(v)) return p('integer');
      if ((f.min !== undefined && v < f.min) || (f.max !== undefined && v > f.max)) return p('range', { min: f.min ?? '-', max: f.max ?? '-' });
      return [];
    }
    case 'enum': {
      const opts = (f.options as readonly (string | { value: string })[]).map((o) => (typeof o === 'string' ? o : o.value));
      return typeof v === 'string' && opts.includes(v) ? [] : p('option');
    }
    case 'boolean': return typeof v === 'boolean' ? [] : p('type');
    case 'text': {
      if (typeof v !== 'string') return p('type');
      const max = Math.min(f.maxLength ?? LIMITS.text, LIMITS.text);
      if (v.length > max) return p('length', { max });
      if (f.pattern && !new RegExp(`^(?:${f.pattern})$`).test(v)) return p('pattern');
      return [];
    }
    case 'rules': {
      const wire = f as Extract<WireField, { type: 'rules' }>;
      const bad = validateRuleSet(v, wire.metrics ? { metrics: wire.metrics as MetricSpec[], outcomes: wire.outcomes } : {});
      return bad.length ? [{ field: f.id, code: 'rules', vars: { detail: bad[0] } }] : [];
    }
  }
}
