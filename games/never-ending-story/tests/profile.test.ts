// Profiles (module profile): schema + default profile registration, selection by condition, God overrides and added
// profiles merged per field, bad stored data falls back, wire schema checks, and the example schema (not wired into any game).
import { registerProfiles, listProfiles, selectProfile, setProfileOverrides, wireSchema, validateProfile, listProfileSchemas } from '../src/modules/profile/registry.ts';
import { profileWireSchemaErrors, profileValueErrors, profileMetaErrors } from '../src/modules/profile/schema.ts';
import { exampleProfiles } from '../src/modules/profile/profiles.ts';
declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL | string, enc?: 'utf8'): any; readdirSync(p: URL): string[]; existsSync(p: URL): boolean } };
const fs = process.getBuiltinModule('node:fs');

let failed = 0;
function test(name: string, fn: () => void): void {
  try { setProfileOverrides({}); fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
  finally { setProfileOverrides({}); }
}
function ok(c: boolean, msg: string): void { if (!c) throw new Error(msg); }
const eq = (a: unknown, b: unknown, msg: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
const throws = (fn: () => void, msg: string) => { let t = false; try { fn(); } catch { t = true; } ok(t, msg); };

const fields = [
  { id: 'mistakes', type: 'enum', options: [{ value: 'off' }, { value: '3' }, { value: '5' }] },
  { id: 'hints', type: 'number', min: 0, max: 9, integer: true },
  { id: 'undo', type: 'boolean' },
] as const;
const demo = registerProfiles({
  ns: 'test', id: 'demo', fields,
  profiles: [
    { id: 'demo-easy', when: ['easy', 'level-1'], values: { mistakes: 'off', hints: 3, undo: true } },
    { id: 'demo-hard', when: ['hard'], values: { mistakes: '3', hints: 1, undo: false } },
  ],
});

test('example schema is registered and not read by any game', () => {
  eq(exampleProfiles.select('hard').id, 'example-hard', 'example hard');
  const mods = new URL('../src/modules/', import.meta.url);
  const users = fs.readdirSync(mods).filter((m: string) => m !== 'profile' && m !== 'god').filter((m: string) => {
    const dir = new URL(`${m}/`, mods);
    return fs.readdirSync(dir).some((f: string) => /\.(ts|svelte)$/.test(f) && /modules\/profile\/|\.\.\/profile['/]/.test(String(fs.readFileSync(new URL(f, dir)))));
  });
  eq(users, [], 'no game module imports profile');
});

test('defaults: selection by condition, fallback = first profile', () => {
  eq(demo.list().map((p) => p.id), ['demo-easy', 'demo-hard'], 'code order');
  eq(demo.select('hard').id, 'demo-hard', 'hard');
  eq(demo.select('level-1').id, 'demo-easy', 'second condition');
  eq(demo.select('unknown').id, 'demo-easy', 'no match -> first');
  eq(demo.select(null).values, { mistakes: 'off', hints: 3, undo: true }, 'no condition');
  eq(selectProfile('test', 'missing', 'x'), { id: '', when: [], values: {}, source: 'default' }, 'unknown schema');
});

test('explicit fallback', () => {
  const h = registerProfiles({ ns: 'test', id: 'fb', fields, fallback: 'b', profiles: [
    { id: 'a', values: { mistakes: 'off', hints: 0, undo: true } }, { id: 'b', values: { mistakes: '5', hints: 0, undo: true } }] });
  eq(h.select('nothing').id, 'b', 'fallback b');
  throws(() => registerProfiles({ ns: 'test', id: 'bad-fb', fields, fallback: 'zz', profiles: [{ id: 'a', values: { mistakes: 'off', hints: 0, undo: true } }] }), 'bad fallback rejected');
});

test('registration rejects bad schemas and defaults', () => {
  throws(() => registerProfiles({ ns: 'Bad', id: 'x', fields, profiles: [] }), 'bad ns');
  throws(() => registerProfiles({ ns: 'test', id: 'nofield', fields: [{ id: 'note', type: 'text' }] as never, profiles: [{ id: 'a', values: {} }] }), 'text field rejected');
  throws(() => registerProfiles({ ns: 'test', id: 'baddef', fields, profiles: [{ id: 'a', values: { mistakes: 'off', hints: 99, undo: true } }] }), 'out of range default');
  throws(() => registerProfiles({ ns: 'test', id: 'dup', fields, profiles: [{ id: 'a', values: { mistakes: 'off', hints: 1, undo: true } }, { id: 'a', values: { mistakes: 'off', hints: 1, undo: true } }] }), 'duplicate profile');
});

test('God override: per-field merge, label and conditions', () => {
  setProfileOverrides({ 'test:demo:demo-hard': { values: { mistakes: '5', hints: 'x' }, label: 'ยากมาก', when: ['hard', 'expert'] } });
  const p = demo.get('demo-hard')!;
  eq(p.values, { mistakes: '5', hints: 1, undo: false }, 'bad stored field dropped, others kept');
  eq([p.label, p.when, p.source], ['ยากมาก', ['hard', 'expert'], 'override'], 'label / when from stored row');
  eq(demo.select('expert').id, 'demo-hard', 'God can change which condition picks a profile');
});

test('added profiles: new ids, listed after defaults, selectable', () => {
  setProfileOverrides({
    'test:demo:demo-copy': { values: { mistakes: '5', hints: 2, undo: true }, label: 'สำเนา', when: ['level-9'] },
    'test:demo:broken': { values: { mistakes: 'nope', hints: 2, undo: true } },
    'other:demo:x': { values: {} },
  });
  eq(demo.list().map((p) => [p.id, p.source]), [['demo-easy', 'default'], ['demo-hard', 'default'], ['broken', 'added'], ['demo-copy', 'added']], 'added after defaults');
  eq(demo.get('broken')!.values.mistakes, 'off', 'added profile starts from the fallback values');
  eq(demo.select('level-9').id, 'demo-copy', 'added profile picked by its condition');
});

test('cross-field validate: failing override falls back, failing added profile skipped', () => {
  registerProfiles({ ns: 'test', id: 'cross', fields, validate: (v) => (v.mistakes === 'off' && v.hints === 0 ? [{ code: 'cross' }] : []),
    profiles: [{ id: 'c1', when: ['easy'], values: { mistakes: 'off', hints: 2, undo: true } }] });
  setProfileOverrides({ 'test:cross:c1': { values: { hints: 0 } }, 'test:cross:c2': { values: { mistakes: 'off', hints: 0, undo: true } } });
  eq(listProfiles('test', 'cross').map((p) => [p.id, p.values.hints, p.source]), [['c1', 2, 'default']], 'fallback');
});

test('validateProfile and wire schema', () => {
  ok(validateProfile(demo.def, { mistakes: 'off', hints: 1.5, undo: true }).some((p) => p.code === 'integer'), 'integer');
  const w = wireSchema(demo.def);
  eq(w, { fields: [{ id: 'mistakes', type: 'enum', options: ['off', '3', '5'] }, { id: 'hints', type: 'number', min: 0, max: 9, integer: true }, { id: 'undo', type: 'boolean' }], defaults: ['demo-easy', 'demo-hard'] }, 'wire');
  eq(profileWireSchemaErrors(w), [], 'wire ok');
  ok(profileWireSchemaErrors({ fields: [{ id: 'note', type: 'text' }], defaults: [] }).length > 0, 'text not a profile field');
  ok(profileWireSchemaErrors({ fields: w.fields, defaults: ['Bad Id'] }).length > 0, 'bad default id');
  ok(profileValueErrors(w.fields, { mistakes: 'off', hints: 1, undo: true, extra: 1 }).some((p) => p.code === 'unknownField'), 'unknown field');
  ok(profileMetaErrors({ when: ['a b'] }).length > 0 && profileMetaErrors({ label: 'x'.repeat(81) }).length > 0, 'meta');
  ok(listProfileSchemas().length >= 2, 'schemas listed');
});

test('convention: every profiles.ts registers through the module API', () => {
  const mods = new URL('../src/modules/', import.meta.url);
  for (const m of fs.readdirSync(mods)) {
    const f = new URL(`${m}/profiles.ts`, mods);
    if (fs.existsSync(f)) ok(String(fs.readFileSync(f)).includes('registerProfiles('), `${m}/profiles.ts registers`);
  }
});

if (failed) { console.error(`${failed} failed`); process.exitCode = 1; } else console.log('profile unit ok');
