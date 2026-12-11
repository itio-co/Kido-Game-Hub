// Settings (module settings): schema registry with every field type, defaults and per-scope merge, bad stored data falls back,
// cross-field validation, tier view of rule sets (build / parse / order), the star-rules consumer (star settings mirror the rule
// set and keep rules:stars:<game> storage), the Connecting Star example (defaults unchanged), form draft round trip and the
// "new module needs no change" convention (every settings.ts registers through the module API).
import { registerSettings, resolveSettings, setSettingOverrides, settingsDef, listSettings, listOwners, listSettingsFor, ownerOf, SHARED_OWNER, validateValues, wireSchema, isStored, storedScopes } from '../src/modules/settings/registry.ts';
import { fieldErrors, wireSchemaErrors, type Problem } from '../src/modules/settings/schema.ts';
import { buildTiers, parseTiers, tierErrors, type TierValue } from '../src/modules/settings/tiers.ts';
import { toDraft, fromDraft, draftProblems, problemText, type TierDraft } from '../src/modules/settings/form.ts';
import { checkValues } from '../src/modules/settings/server.ts';
import { registerRuleSet, setRuleOverrides } from '../src/modules/rules/registry.ts';
import { buildStarRuleSet, STAR_TIERS } from '../src/modules/star-rules/api.ts';
import '../src/modules/lantern-shadow/ruleSets.ts';
import { RIVER_LEVELS } from '../src/modules/river-crossing/ruleSets.ts';
import { starsFor as riverStars } from '../src/modules/river-crossing/crossing.ts';
import { connectingStarSettings, CONNECTING_STAR_SETTINGS } from '../src/modules/connecting-star/settings.ts';
import type { RuleSet } from '../src/modules/rules/engine.ts';
declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL | string, enc?: 'utf8'): any; readdirSync(p: URL): string[]; existsSync(p: URL): boolean } };
const fs = process.getBuiltinModule('node:fs');

let failed = 0;
function test(name: string, fn: () => void): void {
  try { setRuleOverrides({}); setSettingOverrides({}); fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
  finally { setRuleOverrides({}); setSettingOverrides({}); }
}
function ok(c: boolean, msg: string): void { if (!c) throw new Error(msg); }
const eq = (a: unknown, b: unknown, msg: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
const rootOf = (rel: string) => new URL(rel, import.meta.url);

// a demo with every field type, scopes, a cross-field rule and a rules field with tiers
registerRuleSet({
  id: 'demo:grade', group: 'demo',
  metrics: [{ id: 'time', better: 'lower', min: 0, max: 600, integer: true }, { id: 'score', better: 'higher', min: 0, max: 10000 }, { id: 'perfect', type: 'boolean' }],
  outcomes: ['gold', 'silver', 'bronze'],
  defaults: { rules: [{ when: { all: [{ metric: 'time', op: '<=', value: 60 }] }, then: 'gold' }, { when: { all: [{ metric: 'time', op: '<=', value: 120 }] }, then: 'silver' }], otherwise: 'bronze' },
});
const TIERS = { outcomes: ['gold', 'silver'], otherwise: 'bronze', flagsAt: 'gold' };
type Demo = { hints: number; timer: number | null; mode: string; sound: boolean; title: string };
const demo = registerSettings<Demo & { grade?: RuleSet }>({
  ns: 'demo', id: 'game', group: 'demo', label: { th: 'เดโม', en: 'Demo' }, scopes: ['l1', 'l2'],
  fields: [
    { id: 'hints', type: 'number', min: 0, max: 5, integer: true, better: 'lower' },
    { id: 'timer', type: 'number', min: 10, max: 300, nullable: true },
    { id: 'mode', type: 'enum', options: [{ value: 'calm' }, { value: 'rush' }] },
    { id: 'sound', type: 'boolean' },
    { id: 'title', type: 'text', maxLength: 12, pattern: '[A-Za-z ]*' },
    { id: 'grade', type: 'rules', ruleSet: 'demo:grade', tiers: TIERS },
  ],
  defaults: (scope) => ({ hints: scope === 'l2' ? 1 : 3, timer: null, mode: 'calm', sound: true, title: 'Hi' }),
  validate: (v) => (v.mode === 'rush' && v.timer === null ? [{ field: 'timer', code: 'rushNeedsTimer', message: { th: 'โหมดเร่งต้องมีเวลา', en: 'Rush needs a timer' } }] : []),
});

test('registered, listed by group, wire schema has no labels or functions', () => {
  ok(settingsDef('demo', 'game') === demo.def, 'def');
  ok(listSettings('demo').length === 1, 'group filter');
  const w = wireSchema(demo.def);
  ok(!JSON.stringify(w).includes('label'), 'no labels on the wire');
  eq(wireSchemaErrors(w), [], 'wire schema valid');
  const g = w.fields.find((f) => f.id === 'grade') as any;
  eq(g.metrics.map((m: any) => m.id), ['time', 'score', 'perfect'], 'rules field carries its metrics');
});

test('defaults per scope, rules field from the rules registry', () => {
  eq(demo.value('hints'), 3, 'all-scope default');
  eq(demo.value('hints', 'l2'), 1, 'scope default');
  ok((demo.value('grade') as RuleSet).otherwise === 'bronze', 'rule set default');
});

test('stored values merge field by field: all scopes, then the scope', () => {
  setSettingOverrides({ 'demo:game': { values: { hints: 2, mode: 'rush', timer: 90 } }, 'demo:game@l1': { hints: 0 } });
  eq(demo.value('hints'), 2, 'all');
  eq(demo.value('hints', 'l1'), 0, 'scope wins');
  eq(demo.value('mode', 'l1'), 'rush', 'all-scope value reaches the scope');
  eq(demo.value('sound', 'l1'), true, 'unset field keeps the default');
  ok(isStored(demo.def) && isStored(demo.def, 'l1') && !isStored(demo.def, 'l2'), 'isStored');
  eq(storedScopes(demo.def), ['l1'], 'stored scopes');
});

test('bad stored data never breaks a read', () => {
  setSettingOverrides({ 'demo:game': { values: { hints: 99, mode: 'nope', sound: 'yes', title: 'x'.repeat(50) } } });
  const v = demo.get();
  eq([v.hints, v.mode, v.sound, v.title], [3, 'calm', true, 'Hi'], 'each bad field dropped');
  setSettingOverrides({ 'demo:game': { values: { mode: 'rush' } } }); // rush without a timer fails the cross-field rule
  eq(demo.value('mode'), 'calm', 'cross-field failure -> code defaults');
  setSettingOverrides({ 'demo:game': 'garbage' as any, 'other': null as any });
  eq(demo.value('hints'), 3, 'garbage ignored');
});

test('field checks: number, enum, boolean, text, rules', () => {
  const f = demo.def.fields;
  const code = (id: string, v: unknown) => fieldErrors(wireSchema(demo.def).fields.find((x) => x.id === id)!, v)[0]?.code ?? '';
  eq([code('hints', 2), code('hints', 6), code('hints', 1.5), code('hints', null), code('hints', 'a')], ['', 'range', 'integer', 'required', 'type'], 'number');
  eq([code('timer', null), code('timer', 5)], ['', 'range'], 'nullable number');
  eq([code('mode', 'rush'), code('mode', 'x')], ['', 'option'], 'enum');
  eq([code('sound', false), code('sound', 1)], ['', 'type'], 'boolean');
  eq([code('title', 'Hello'), code('title', 'Hello there you'), code('title', 'ไทย')], ['', 'length', 'pattern'], 'text');
  eq([code('grade', { rules: [], otherwise: 'bronze' }), code('grade', { rules: [], otherwise: 'platinum' })], ['', 'rules'], 'rules');
  ok(f.length === 6, 'six fields');
});

test('tiers: build, parse round trip, order and needStricter', () => {
  const metrics = wireSchema(demo.def).fields.find((x) => x.id === 'grade') as any;
  const v: TierValue = { limits: { time: [60, 120], score: [900, null] }, flags: ['perfect'] };
  const set = buildTiers(metrics.metrics, TIERS, v);
  eq(set.rules[0], { when: { all: [{ metric: 'time', op: '<=', value: 60 }, { metric: 'score', op: '>=', value: 900 }, { metric: 'perfect', op: '==', value: true }] }, then: 'gold' }, 'gold rule');
  eq(parseTiers(set, metrics.metrics, TIERS), v, 'round trip');
  ok(parseTiers({ rules: [{ when: { any: [] }, then: 'gold' }, { when: { all: [] }, then: 'silver' }], otherwise: 'bronze' }, metrics.metrics, TIERS) === null, 'any-group is not tier shape');
  const codes = (x: TierValue) => tierErrors(metrics.metrics, TIERS, x).map((p) => p.code);
  eq(codes({ limits: { time: [130, 120], score: [null, null] }, flags: [] }), ['tierOrder'], 'lower-better order');
  eq(codes({ limits: { time: [null, null], score: [100, 500] }, flags: [] }), ['tierOrder'], 'higher-better order');
  eq(codes({ limits: { time: [null, 120], score: [null, null] }, flags: [] }), ['tierNeedStricter'], 'needs the stricter tier');
  eq(codes({ limits: { time: [700, null], score: [null, null] }, flags: [] }), ['tierRange'], 'range');
});

test('star tiers produce exactly the star-rules rule set', () => {
  const m = [{ id: 'trips', better: 'lower' as const }, { id: 'score', better: 'higher' as const }];
  const s = { metrics: { trips: { three: 3, two: 4 }, score: { three: 100, two: null } }, flags: ['full'] };
  eq(buildTiers([...m, { id: 'full', type: 'boolean' }], STAR_TIERS, { limits: { trips: [3, 4], score: [100, null] }, flags: ['full'] }), buildStarRuleSet(m, s), 'same rule set');
});

test('star rules are settings: every star game listed, storage stays rules:stars:*', () => {
  const ids = listSettings('stars').map((d) => d.id);
  for (const g of ['hints', 'connecting-star', 'lantern-shadow', 'river-crossing']) ok(ids.includes(g), `${g} listed (${ids})`);
  const river = settingsDef('stars', 'river-crossing')!;
  eq(river.scopes, [...RIVER_LEVELS], 'river scopes are its levels');
  eq(river.preview!(resolveSettings('stars', 'river-crossing'), undefined, 'th'), ['จำนวนเที่ยว ไม่เกิน 3 เที่ยว = 3 ดาว', 'จำนวนเที่ยว ไม่เกิน 4 เที่ยว = 2 ดาว', 'นอกนั้น = 1 ดาว'], 'preview');
  // a save through the settings form writes rules:stars:river-crossing; the game follows it
  const draft = toDraft(river, resolveSettings('stars', 'river-crossing'));
  const t = draft.rule as TierDraft;
  eq(t.limits.trips, [3, 4], 'draft from the default');
  t.limits.trips = ['5', '7'];
  eq(draftProblems(river, draft), [], 'valid');
  const values = fromDraft(river, draft);
  eq(checkValues(wireSchema(river), values), [], 'the Worker check accepts it');
  setRuleOverrides({ 'stars:river-crossing': values.rule });
  eq(riverStars(5), 3, '5 trips = 3 stars with the custom rule');
  ok(isStored(river), 'marked changed');
});

test('form problems read as the old star screen did', () => {
  const river = settingsDef('stars', 'river-crossing')!;
  const draft = toDraft(river, resolveSettings('stars', 'river-crossing'));
  (draft.rule as TierDraft).limits.trips = [6, 4];
  const p = draftProblems(river, draft);
  const tr = (k: string, v?: Record<string, string | number>) => {
    const th: Record<string, string> = JSON.parse(fs.readFileSync(rootOf('../../src/modules/settings/locales/th.json'), 'utf8'));
    return (th[k] ?? k).replace(/\{(\w+)\}/g, (_m, n) => String(v?.[n] ?? `{${n}}`));
  };
  eq(problemText(river, p[0], 'th', tr), 'เกณฑ์ 3 ดาวต้องเข้มกว่าเกณฑ์ 2 ดาว', 'order message');
  (draft.rule as TierDraft).limits.trips = ['', 4];
  eq(problemText(river, draftProblems(river, draft)[0], 'th', tr), 'ถ้าตั้งเกณฑ์ 2 ดาว ต้องตั้งเกณฑ์ 3 ดาวด้วย', 'needStricter message');
  const dd = toDraft(demo.def, demo.get());
  dd.mode = 'rush';
  const cross: Problem[] = draftProblems(demo.def, dd);
  eq(problemText(demo.def, cross[0], 'en', tr), 'Rush needs a timer', 'cross-field message from the def');
});

test('hand-made star rule set is kept as a full rule set in the form', () => {
  const river = settingsDef('stars', 'river-crossing')!;
  const custom: RuleSet = { rules: [{ when: { any: [{ metric: 'trips', op: '<=', value: 3 }] }, then: 3 }], otherwise: 1 };
  setRuleOverrides({ 'stars:river-crossing': custom });
  const d = toDraft(river, resolveSettings('stars', 'river-crossing'));
  eq((d.rule as any).kind, 'set', 'set view');
  eq(fromDraft(river, d).rule, custom, 'kept as it is');
});

test('Connecting Star example: defaults are what the game did before', () => {
  eq(connectingStarSettings.get(), CONNECTING_STAR_SETTINGS, 'defaults');
  eq(CONNECTING_STAR_SETTINGS, { maxHints: 3, startDifficulty: 'easy' }, 'unchanged gameplay');
  setSettingOverrides({ 'lab:connecting-star': { maxHints: 1, startDifficulty: 'hard' } });
  eq(connectingStarSettings.get(), { maxHints: 1, startDifficulty: 'hard' }, 'override');
  setSettingOverrides({ 'lab:connecting-star': { maxHints: 9 } });
  eq(connectingStarSettings.value('maxHints'), 3, 'out of range ignored');
});

test('server check: unknown fields, missing values, tier shape', () => {
  const w = wireSchema(demo.def);
  const good = { ...demo.get() };
  eq(checkValues(w, good), [], 'defaults pass');
  eq(checkValues(w, { ...good, extra: 1 }).map((p) => p.code), ['unknownField'], 'unknown field');
  ok(checkValues(w, { ...good, hints: undefined as any }).some((p) => p.code === 'required'), 'missing value');
  ok(checkValues(w, { ...good, grade: { rules: [{ when: { any: [] }, then: 'gold' }], otherwise: 'bronze' } }).some((p) => p.code === 'tierShape' || p.code === 'rules'), 'tier shape');
  ok(wireSchemaErrors({ fields: [{ id: 'x', type: 'text', pattern: 'a'.repeat(101) }] }).length === 1, 'long pattern refused');
  ok(wireSchemaErrors({ fields: [{ id: 'x', type: 'colour' }] }).length === 1, 'unknown type refused');
});

test('owners group by owner (default id) so a new game needs no settings-module edit; hints live under shared', () => {
  ok(ownerOf(settingsDef('stars', 'hints')!) === SHARED_OWNER, 'hints owner is shared');
  ok(ownerOf(settingsDef('stars', 'river-crossing')!) === 'river-crossing', 'star rule owner is the game');
  ok(ownerOf(settingsDef('lab', 'connecting-star')!) === 'connecting-star', 'lab settings owner is the game id');
  const owners = listOwners();
  ok(owners.includes('connecting-star') && owners.includes('river-crossing') && owners.includes(SHARED_OWNER), `owners ${owners}`);
  ok(owners.at(-1) === SHARED_OWNER, 'shared is last on the directory');
  const cs = listSettingsFor('connecting-star').map((d) => `${d.ns}:${d.id}`);
  ok(cs.includes('lab:connecting-star') && cs.includes('stars:connecting-star'), `connecting-star has general + stars (${cs})`);
  const shared = listSettingsFor(SHARED_OWNER).map((d) => `${d.ns}:${d.id}`);
  ok(shared.includes('stars:hints') && shared.length === 1, `shared is just hints (${shared})`);
  ok(!listSettingsFor('connecting-star').some((d) => ownerOf(d) !== 'connecting-star'), 'listSettingsFor is exact');
});

test('convention: every module settings.ts registers through the settings API and has a GDD line', () => {
  const dir = rootOf('../../src/modules/');
  for (const m of fs.readdirSync(dir)) {
    const p = new URL(`${m}/settings.ts`, dir);
    if (!fs.existsSync(p)) continue;
    const src = fs.readFileSync(p, 'utf8');
    ok(src.includes("from '../settings/registry.ts'") && src.includes('registerSettings'), `${m}/settings.ts uses registerSettings`);
    const manifest = JSON.parse(fs.readFileSync(new URL(`${m}/module.json`, dir), 'utf8'));
    ok(!!manifest.dependsOn?.settings, `${m} depends on settings`);
  }
  ok(validateValues(demo.def, demo.get()).length === 0, 'demo defaults valid');
});

if (failed) { console.error(`${failed} failed`); process.exitCode = 1; } else console.log('settings ok');
