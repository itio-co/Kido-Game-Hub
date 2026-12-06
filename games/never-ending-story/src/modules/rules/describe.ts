/** Plain-language text of a rule set (for God previews). Pure: no i18n runtime, so tests and the Worker can use it. */
import { labelOf, type Cond, type Op, type Outcome, type RuleSet } from './engine.ts';
import type { RuleSetDef } from './registry.ts';

type Locale = 'th' | 'en';
const WORDS = {
  th: { and: 'และ', or: 'หรือ', yes: 'ใช่', no: 'ไม่ใช่', otherwise: 'นอกนั้น', always: 'ทุกกรณี', then: 'ได้' },
  en: { and: 'and', or: 'or', yes: 'yes', no: 'no', otherwise: 'otherwise', always: 'always', then: 'gives' },
};
export const OP_TEXT: Record<Op, string> = { '<=': '≤', '<': '<', '>=': '≥', '>': '>', '==': '=', '!=': '≠' };

export function describeCond(c: Cond, def: Pick<RuleSetDef, 'metrics'>, locale: Locale, top = true): string {
  const w = WORDS[locale];
  if ('all' in c || 'any' in c) {
    const list = 'all' in c ? c.all : c.any;
    if (!list.length) return 'all' in c ? w.always : '—';
    const text = list.map((x) => describeCond(x, def, locale, false)).join(` ${'all' in c ? w.and : w.or} `);
    return top || list.length < 2 ? text : `(${text})`;
  }
  const spec = def.metrics.find((m) => m.id === c.metric);
  const name = labelOf(spec?.label, locale, c.metric);
  if (typeof c.value === 'boolean') return `${name}: ${(c.op === '==') === c.value ? w.yes : w.no}`;
  const unit = spec?.unit ? ` ${labelOf(spec.unit, locale, '')}` : '';
  return `${name} ${OP_TEXT[c.op]} ${c.value}${unit}`;
}

export const outcomeText = (def: Pick<RuleSetDef, 'outcomeLabel'>, o: Outcome, locale: Locale): string => def.outcomeLabel?.(o, locale) ?? String(o);

/** One line per rule, then the fallback: `{ lines: ['trips ≤ 3 → 3 stars', ...], otherwise: '...' }`. */
export function describeSet(set: RuleSet, def: Pick<RuleSetDef, 'metrics' | 'outcomeLabel'>, locale: Locale): { lines: string[]; otherwise: string } {
  return {
    lines: set.rules.map((r) => `${describeCond(r.when, def, locale)} → ${outcomeText(def, r.then, locale)}`),
    otherwise: `${WORDS[locale].otherwise} → ${outcomeText(def, set.otherwise, locale)}`,
  };
}
