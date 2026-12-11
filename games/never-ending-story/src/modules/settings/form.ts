/**
 * Form model of the generic God settings page (module `settings`): values <-> editable draft, problems, and their text. Pure, so the
 * unit tests cover what the page does. A `rules` field with `tiers` is edited as a metric x tier grid when its rule set has the
 * tier shape, else (hand-made rule set, or no tiers) with the generic rule editor.
 */
import type { RuleSet } from '../rules/engine.ts';
import { labelOf } from '../rules/engine.ts';
import { ruleSetDef } from '../rules/registry.ts';
import { textOf, type Field, type Locale, type Problem, type SettingsDef, type Values } from './schema.ts';
import { buildTiers, parseTiers, type TierValue } from './tiers.ts';
import { validateValues, wireField } from './registry.ts';

type Cell = string | number | null | undefined;
export type TierDraft = { kind: 'tiers'; limits: Record<string, Cell[]>; flags: string[] };
export type SetDraft = { kind: 'set'; set: RuleSet };
export type DraftValue = Cell | boolean | TierDraft | SetDraft;
export type Draft = Record<string, DraftValue>;

const num = (v: Cell): number | null => (v === '' || v === null || v === undefined ? null : Number(v));

export function toDraft(def: SettingsDef<any>, values: Values): Draft {
  const out: Draft = {};
  for (const f of def.fields) {
    const v = values[f.id];
    if (f.type === 'rules') {
      const w = wireField(f);
      const t = f.tiers && w.type === 'rules' ? parseTiers(v as RuleSet, w.metrics, f.tiers) : null;
      out[f.id] = t ? { kind: 'tiers', limits: Object.fromEntries(Object.entries(t.limits).map(([k, l]) => [k, l.map((x) => (x === null ? '' : x))])), flags: [...t.flags] } : { kind: 'set', set: structuredClone(v as RuleSet) };
    } else if (f.type === 'number') out[f.id] = v === null ? '' : (v as number);
    else out[f.id] = v as DraftValue;
  }
  return out;
}

export function fromDraft(def: SettingsDef<any>, draft: Draft): Values {
  const out: Values = {};
  for (const f of def.fields) {
    const d = draft[f.id];
    if (f.type === 'rules') {
      const w = wireField(f);
      if (d && typeof d === 'object' && d.kind === 'tiers' && f.tiers && w.type === 'rules') {
        const tv: TierValue = { limits: Object.fromEntries(Object.entries(d.limits).map(([k, l]) => [k, l.map(num)])), flags: d.flags };
        out[f.id] = buildTiers(w.metrics, f.tiers, tv);
      } else out[f.id] = (d as SetDraft).set;
    } else if (f.type === 'number') out[f.id] = num(d as Cell);
    else if (f.type === 'text') out[f.id] = typeof d === 'string' ? d : '';
    else out[f.id] = d as Values[string];
  }
  return out;
}

export const draftProblems = (def: SettingsDef<any>, draft: Draft, scope?: string | null): Problem[] => validateValues(def, fromDraft(def, draft), scope);

/** Name of a field (or, for tier problems, the metric) in the page language. */
export function fieldName(def: SettingsDef<any>, p: Problem, locale: Locale, t: (k: string) => string): string {
  const f = def.fields.find((x) => x.id === p.field);
  if (f?.type === 'rules' && p.vars?.metric) {
    const m = ruleSetDef(f.ruleSet)?.metrics.find((x) => x.id === p.vars!.metric);
    return labelOf(m?.label, locale, String(p.vars.metric));
  }
  return f ? textOf(f.label, locale, f.id, t) : '';
}

/** Column title of tier `i` of a rules field (e.g. "เกณฑ์ 3 ดาว"). */
export function tierTitle(f: Field, i: number, locale: Locale, t: (k: string, v?: Record<string, string | number>) => string): string {
  if (f.type !== 'rules' || !f.tiers) return '';
  const o = f.tiers.outcomes[i];
  return f.tiers.label ? f.tiers.label(o, locale) : t('cfg.tier', { outcome: String(o) });
}

/** One problem as page text: the def's own message, else `cfg.err.<code>` with the field / tier names filled in. */
export function problemText(def: SettingsDef<any>, p: Problem, locale: Locale, t: (k: string, v?: Record<string, string | number>) => string): string {
  if (p.message) return textOf(p.message, locale, p.code, (k) => t(k, p.vars));
  const f = def.fields.find((x) => x.id === p.field);
  const vars: Record<string, string | number> = { ...(p.vars ?? {}), field: fieldName(def, p, locale, t) };
  if (f && typeof p.vars?.a === 'number') vars.a = tierTitle(f, p.vars.a, locale, t);
  if (f && typeof p.vars?.b === 'number') vars.b = tierTitle(f, p.vars.b, locale, t);
  const key = `cfg.err.${p.code}`;
  const s = t(key, vars);
  return s === key ? t('cfg.err.generic', { code: p.code }) : s;
}
