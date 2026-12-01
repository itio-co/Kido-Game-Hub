import { depsBad, filterModules, groupOf, newIn, usedBy } from '../src/modules/god/modulesView.ts';

declare const process: { exitCode?: number };
let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
}
function eq(a: unknown, b: unknown): void { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} !== ${JSON.stringify(b)}`); }

const mods = [
  { id: 'core', name: 'Core', kind: 'core', version: '0.8.3', dependsOn: [], history: [{ version: '0.8.3', app: '0.8.3' }] },
  { id: 'theme', name: 'Theme', kind: 'shell', version: '1.1.0', dependsOn: [{ id: 'core', ok: true }], history: [{ version: '1.1.0', app: '0.8.1' }] },
  { id: 'stirfry', name: 'Stir-fry', kind: 'edition', version: '1.3.3', dependsOn: [{ id: 'rhythm', ok: false }], history: [] },
  { id: 'god', name: 'God admin', kind: 'admin', version: '2.10.0', dependsOn: [{ id: 'core', ok: true }], history: [{ version: '2.10.0', app: '0.8.3' }] },
];

test('groups fold 12 kinds into 5', () => { eq(['core', 'shell', 'edition', 'event-core', 'feature', 'admin', 'unknown'].map(groupOf), ['base', 'base', 'games', 'story', 'feature', 'admin', 'feature']); });
test('new in release reads history of the current version', () => { eq(mods.filter((m) => newIn(m, '0.8.3')).map((m) => m.id), ['core', 'god']); });
test('deps problem flag', () => { eq(mods.filter(depsBad).map((m) => m.id), ['stirfry']); });
test('used by is reverse deps', () => { eq(usedBy(mods, 'core'), ['theme', 'god']); });
test('filter by query, group, new, bad', () => {
  eq(filterModules(mods, 'STIR', 'all', '0.8.3').map((m) => m.id), ['stirfry']);
  eq(filterModules(mods, '', 'base', '0.8.3').map((m) => m.id), ['core', 'theme']);
  eq(filterModules(mods, '', 'new', '0.8.3').map((m) => m.id), ['core', 'god']);
  eq(filterModules(mods, '', 'bad', '0.8.3').map((m) => m.id), ['stirfry']);
  eq(filterModules(mods, 'หน้าตา', 'all', '0.8.3', (k) => (k === 'shell' ? 'หน้าตา' : k)).map((m) => m.id), ['theme']);
});
if (failed) process.exitCode = 1;
