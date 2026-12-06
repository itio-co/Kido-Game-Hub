// Generic rules module: engine (first match wins, structured conditions, missing metric), validation limits, registry
// (defaults, per-scope and fallback overrides, a bad override is ignored), plain-language text. Nothing here is about stars.
import { evaluate, leaves, matches, validateRuleSet, LIMITS, type RuleSet } from '../src/modules/rules/engine.ts';
import { describeSet } from '../src/modules/rules/describe.ts';
import { evaluateRuleSet, keyOf, listRuleSets, overrideFor, registerRuleSet, resolve, setRuleOverrides, ID_RE } from '../src/modules/rules/registry.ts';
declare const process: { exitCode?: number };

let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
}
function ok(c: boolean, msg: string): void { if (!c) throw new Error(msg); }
const throws = (fn: () => unknown, msg: string) => { let t = false; try { fn(); } catch { t = true; } ok(t, msg); };

const grade: RuleSet<string> = {
  rules: [
    { when: { all: [{ metric: 'score', op: '>=', value: 90 }, { metric: 'cheated', op: '==', value: false }] }, then: 'gold' },
    { when: { any: [{ metric: 'score', op: '>=', value: 50 }, { metric: 'tries', op: '<', value: 3 }] }, then: 'silver' },
  ],
  otherwise: 'none',
};

test('first matching rule wins, otherwise is the fallback', () => {
  ok(evaluate(grade, { score: 95, cheated: false, tries: 9 }) === 'gold', 'gold');
  ok(evaluate(grade, { score: 95, cheated: true, tries: 9 }) === 'silver', 'cheated falls to silver by score');
  ok(evaluate(grade, { score: 10, cheated: false, tries: 2 }) === 'silver', 'any: one side is enough');
  ok(evaluate(grade, { score: 10, cheated: false, tries: 5 }) === 'none', 'nothing matches');
});

test('every operator, and booleans only compare with == and !=', () => {
  const m = (op: '<=' | '<' | '>=' | '>' | '==' | '!=', v: number, x: number) => matches({ metric: 'n', op, value: v }, { n: x });
  ok(m('<=', 3, 3) && !m('<=', 3, 4) && m('<', 3, 2) && !m('<', 3, 3), '<= and <');
  ok(m('>=', 3, 3) && !m('>=', 3, 2) && m('>', 3, 4) && !m('>', 3, 3), '>= and >');
  ok(m('==', 3, 3) && !m('==', 3, 4) && m('!=', 3, 4) && !m('!=', 3, 3), '== and !=');
  ok(!matches({ metric: 'b', op: '<=', value: 1 }, { b: true }), 'a boolean never passes <=');
  ok(matches({ metric: 'b', op: '!=', value: true }, { b: false }), 'boolean !=');
});

test('a metric that is missing fails every comparison, including !=; empty all is true, empty any is false', () => {
  for (const op of ['<=', '<', '>=', '>', '==', '!='] as const) ok(!matches({ metric: 'x', op, value: 1 }, {}), `missing ${op}`);
  ok(!matches({ metric: 'x', op: '==', value: 1 }, { x: null }), 'null counts as missing');
  ok(matches({ all: [] }, {}) && !matches({ any: [] }, {}), 'empty groups');
  ok(leaves(grade.rules[0].when).length === 2 && leaves({ any: [{ all: [{ metric: 'a', op: '<', value: 1 }] }, { metric: 'b', op: '<', value: 2 }] }).length === 2, 'leaves walks groups');
});

test('validateRuleSet checks shape, size limits and (when given) metrics and outcomes', () => {
  ok(validateRuleSet(grade).length === 0, 'good set');
  ok(validateRuleSet(null).length > 0 && validateRuleSet([]).length > 0 && validateRuleSet({}).length > 0, 'not a rule set');
  ok(validateRuleSet({ ...grade, extra: 1 }).length > 0, 'unknown field');
  ok(validateRuleSet({ rules: Array.from({ length: LIMITS.rules + 1 }, () => ({ when: { all: [] }, then: 1 })), otherwise: 0 }).length > 0, 'too many rules');
  ok(validateRuleSet({ rules: [{ when: { all: Array.from({ length: LIMITS.conds + 1 }, () => ({ metric: 'a', op: '<', value: 1 })) }, then: 1 }], otherwise: 0 }).length > 0, 'too many conditions');
  ok(validateRuleSet({ rules: [{ when: { metric: 'a', op: '<', value: Infinity }, then: 1 }], otherwise: 0 }).length > 0, 'infinite value');
  ok(validateRuleSet({ rules: [{ when: { metric: 'a', op: '<', value: 1 }, then: 1 }], otherwise: 'x'.repeat(41) }).length > 0, 'outcome text too long');
  const metrics = [{ id: 'trips', integer: true, min: 0, max: 50 }, { id: 'full', type: 'boolean' as const }];
  const one = (c: unknown) => validateRuleSet({ rules: [{ when: c, then: 1 }], otherwise: 0 }, { metrics, outcomes: [0, 1] });
  ok(one({ metric: 'trips', op: '<=', value: 3 }).length === 0, 'known metric');
  ok(one({ metric: 'nope', op: '<=', value: 3 }).length > 0, 'unknown metric');
  ok(one({ metric: 'trips', op: '<=', value: 2.5 }).length > 0, 'integer metric');
  ok(one({ metric: 'trips', op: '<=', value: 51 }).length > 0 && one({ metric: 'trips', op: '>=', value: -1 }).length > 0, 'range');
  ok(one({ metric: 'full', op: '==', value: true }).length === 0 && one({ metric: 'full', op: '<=', value: true }).length > 0 && one({ metric: 'full', op: '==', value: 1 }).length > 0, 'boolean metric');
  ok(validateRuleSet({ rules: [{ when: { all: [] }, then: 7 }], otherwise: 0 }, { metrics, outcomes: [0, 1] }).length > 0, 'outcome not allowed');
});

test('registry: defaults, per-scope default function, overrides by scope, id and fallback; bad override ignored', () => {
  registerRuleSet({ id: 'demo:base', metrics: [{ id: 'n', min: 0, max: 100 }], outcomes: [1, 2], defaults: { rules: [{ when: { metric: 'n', op: '>=', value: 5 }, then: 2 }], otherwise: 1 } });
  registerRuleSet({
    id: 'demo:child', metrics: [{ id: 'n', min: 0, max: 100 }], outcomes: [1, 2], fallback: 'demo:base', scopes: ['a', 'b'],
    defaults: (scope) => ({ rules: [{ when: { metric: 'n', op: '>=', value: scope === 'b' ? 9 : 7 }, then: 2 }], otherwise: 1 }),
  });
  setRuleOverrides({});
  ok(evaluateRuleSet('demo:base', { n: 5 }) === 2 && evaluateRuleSet('demo:base', { n: 4 }) === 1, 'code default');
  ok(evaluateRuleSet('demo:child', { n: 7 }) === 2 && evaluateRuleSet('demo:child', { n: 7 }, 'b') === 1 && evaluateRuleSet('demo:child', { n: 9 }, 'b') === 2, 'default depends on scope');
  const rule = (v: number): RuleSet => ({ rules: [{ when: { metric: 'n', op: '>=', value: v }, then: 2 }], otherwise: 1 });
  setRuleOverrides({ 'demo:base': rule(50) });
  ok(evaluateRuleSet('demo:base', { n: 5 }) === 1, 'override replaces the default');
  ok(evaluateRuleSet('demo:child', { n: 50 }) === 2 && evaluateRuleSet('demo:child', { n: 49 }) === 1, 'child follows the fallback override');
  setRuleOverrides({ 'demo:base': rule(50), 'demo:child': rule(20), [keyOf('demo:child', 'b')]: rule(30) });
  ok(evaluateRuleSet('demo:child', { n: 20 }) === 2 && evaluateRuleSet('demo:child', { n: 20 }, 'a') === 2, 'own id beats the fallback');
  ok(evaluateRuleSet('demo:child', { n: 25 }, 'b') === 1 && evaluateRuleSet('demo:child', { n: 30 }, 'b') === 2, 'scope beats own id');
  ok(overrideFor('demo:child', 'zzz') !== null, 'unknown scope uses the id override');
  setRuleOverrides({ 'demo:base': { rules: [{ when: { metric: 'ghost', op: '>=', value: 1 }, then: 2 }], otherwise: 1 }, 'demo:child': { rules: [{ when: { metric: 'n', op: '>=', value: 1 }, then: 9 }], otherwise: 1 } });
  ok(overrideFor('demo:base') === null && evaluateRuleSet('demo:base', { n: 5 }) === 2, 'unknown metric in an override: ignored, default stays');
  ok(overrideFor('demo:child') === null, 'outcome not allowed: ignored (falls through to nothing valid)');
  setRuleOverrides({ 'demo:base': 'nope' as unknown as RuleSet, x: null as unknown as RuleSet });
  ok(resolve('demo:base').otherwise === 1, 'junk overrides are dropped');
  ok(listRuleSets().some((d) => d.id === 'demo:child'), 'listed');
  setRuleOverrides({});
});

test('registry refuses a bad id, an unknown id, and defaults that do not validate', () => {
  throws(() => registerRuleSet({ id: 'Bad Id', metrics: [], outcomes: [1], defaults: { rules: [], otherwise: 1 } }), 'bad id');
  throws(() => registerRuleSet({ id: 'demo:bad', metrics: [{ id: 'n' }], outcomes: [1], defaults: { rules: [{ when: { metric: 'm', op: '<', value: 1 }, then: 1 }], otherwise: 1 } }), 'unknown metric in defaults');
  throws(() => resolve('demo:nothing'), 'unknown id');
  ok(ID_RE.test('stars:river-crossing') && !ID_RE.test('Stars') && !ID_RE.test('a@b'), 'id shape');
});

test('plain-language text of a rule set (th and en)', () => {
  const def = { metrics: [{ id: 'score', label: { th: 'คะแนน', en: 'Score' }, unit: { th: 'แต้ม', en: 'pts' } }, { id: 'cheated', type: 'boolean' as const, label: { th: 'โกง', en: 'Cheated' } }, { id: 'tries' }], outcomeLabel: (o: unknown) => `<${o}>` };
  const en = describeSet(grade, def, 'en');
  ok(en.lines[0] === 'Score ≥ 90 pts and Cheated: no → <gold>', en.lines[0]);
  ok(en.lines[1] === 'Score ≥ 50 pts or tries < 3 → <silver>' && en.otherwise === 'otherwise → <none>', en.lines[1]);
  ok(describeSet({ rules: [{ when: { all: [] }, then: 'x' }], otherwise: 'y' }, def, 'en').lines[0] === 'always → <x>', 'empty all reads as always');
  ok(describeSet(grade, def, 'th').lines[0] === 'คะแนน ≥ 90 แต้ม และ โกง: ไม่ใช่ → <gold>', describeSet(grade, def, 'th').lines[0]);
});

if (failed) process.exitCode = 1;
