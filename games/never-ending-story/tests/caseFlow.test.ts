// case-flow 0.1.0: YAML reader, nes-case/0.1 validator, markdown generator, and the Case 02 authoring file src/modules/event-02/case02.yaml.
import { parseYaml, YamlError } from '../src/modules/case-flow/yaml.ts';
import { validateCase, validateMinigame, hasErrors } from '../src/modules/case-flow/validate.ts';
import { generateCaseMarkdown, spliceGenerated, GEN_START, GEN_END } from '../src/modules/case-flow/docs.ts';
import { STEPS, ROOMS } from '../src/modules/event-02/code.ts';
import type { CaseDoc } from '../src/modules/case-flow/schema.ts';

declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): string; readdirSync(p: URL): string[] } };
const fs = process.getBuiltinModule('node:fs');
let failed = 0;
function ok(cond: unknown, msg: string) { if (!cond) { failed++; console.error('FAIL', msg); } }
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

// --- YAML reader
{
  const d = parseYaml('# c\na: 1\nb: text\nc: "q: x"\nd: \'it\'\'s\'\nf:\n  - 1\n  - two\ng:\n  - id: x\n    n: 2.5\n    sub:\n      k: null\n  - id: y\nh: []\ni: {}\nj: true\nk: ~\n') as Record<string, unknown>;
  ok(d.a === 1 && d.b === 'text' && d.c === 'q: x' && d.d === "it's", 'scalars, quoted values, escaped single quote');
}
// standard YAML: flow collections, block scalars and anchors are ordinary YAML and must parse
{
  const f = parseYaml('e: [x, 2]\nm: {a: 1}\nb: |\n  line1\n  line2\nanchor: &x 1\nalias: *x\n') as Record<string, any>;
  ok(JSON.stringify(f.e) === '["x",2]' && f.m.a === 1, 'flow list and flow mapping parse');
  ok(f.b === 'line1\nline2\n', 'block scalar parses');
  ok(f.alias === 1, 'anchor and alias resolve');
  ok(parseYaml('') === null, 'empty document is null');
}
{
  const d = parseYaml('f:\n  - 1\n  - two\ng:\n  - id: x\n    n: 2.5\n    sub:\n      k: null\n  - id: y\nh: []\ni: {}\nj: true\nk: ~\nl: a # trailing comment\n') as Record<string, any>;
  ok(JSON.stringify(d.f) === '[1,"two"]', 'sequence of scalars');
  ok(d.g.length === 2 && d.g[0].id === 'x' && d.g[0].n === 2.5 && d.g[0].sub.k === null && d.g[1].id === 'y', 'sequence of mappings with nested mapping');
  ok(Array.isArray(d.h) && d.h.length === 0 && typeof d.i === 'object' && d.j === true && d.k === null, 'empty collections, booleans, null');
  ok(d.l === 'a', 'trailing comment stripped');
  const q = parseYaml('a: "say \\"hi\\" # not a comment"\n') as Record<string, unknown>;
  ok(q.a === 'say "hi" # not a comment', 'hash inside quotes is kept');
}
for (const [src, why] of [['a: 1\na: 2\n', 'duplicate key'], ['a: "open\n', 'unterminated quote'], ['a: [1, 2\n', 'unclosed flow list']] as const) {
  try { parseYaml(src); ok(false, why + ' must be rejected'); } catch (e) { ok(e instanceof YamlError, why + ' rejected'); }
}

// --- Case 02 authoring file
const src = fs.readFileSync(new URL('../../src/modules/event-02/case02.yaml', import.meta.url), 'utf8');
const doc = parseYaml(src) as CaseDoc;
const issues = validateCase(doc);
ok(!hasErrors(issues), 'case02.yaml has no validation errors: ' + JSON.stringify(issues.filter((i) => i.level === 'error')));
ok(issues.every((i) => i.level === 'warning' && /line is long/.test(i.message)), 'only long-line warnings on case02.yaml');
ok(doc.steps.length === STEPS.length, `case02.yaml steps (${doc.steps.length}) match code STEPS (${STEPS.length})`);
ok(doc.steps.every((s, i) => s.id === STEPS[i]), 'case02.yaml step ids and order match code STEPS');
ok(doc.rooms.length === ROOMS.length && doc.rooms.every((r) => ROOMS.some((c) => c.id === r.id)), 'case02.yaml rooms match code ROOMS');
for (const r of doc.rooms) {
  const c = ROOMS.find((x) => x.id === r.id)!;
  const doors = r.hotspots.filter((h) => h.kind === 'door');
  ok(doors.length === c.doors.length && doors.every((h) => c.doors.some((d) => d.to === h.to && d.x === h.x && d.y === h.y)), `doors of ${r.id} match code`);
  ok('case02/' + (r.image ?? '') === c.image || (r.image ?? '') === c.image, `image of ${r.id} matches code`);
}
// images named in the file exist
const imgs = new Set(fs.readdirSync(new URL('../../public/img/case02/', import.meta.url)));
const named = new Set<string>();
const walk = (v: unknown, key = '') => { if (Array.isArray(v)) v.forEach((x) => walk(x, key)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k); else if (key === 'image' && typeof v === 'string') named.add(v); };
walk(doc.rooms); walk(doc.steps);
for (const n of named) if (!n.startsWith('dynamic:') && !n.startsWith('house-map')) ok(imgs.has(n), 'image exists: ' + n);

// --- validator catches broken data
{
  const bad = clone(doc) as any;
  bad.edges[0].to = 'nowhere';
  ok(validateCase(bad).some((i) => i.level === 'error' && /unknown step "nowhere"/.test(i.message)), 'edge to unknown step is an error');
  const dup = clone(doc) as any; dup.steps[1].id = dup.steps[0].id;
  ok(validateCase(dup).some((i) => /duplicate id/.test(i.message)), 'duplicate step id is an error');
  const door = clone(doc) as any; door.rooms[0].hotspots[0].to = 'attic';
  ok(validateCase(door).some((i) => /unknown room "attic"/.test(i.message)), 'door to unknown room is an error');
  const xy = clone(doc) as any; xy.rooms[0].hotspots[0].x = 140;
  ok(validateCase(xy).some((i) => /percent/.test(i.message)), 'hotspot outside 0..100 is an error');
  const mg = clone(doc) as any; mg.steps.find((s: any) => s.kind === 'minigame').minigame = 'nope';
  ok(validateCase(mg).some((i) => /unknown minigame/.test(i.message)), 'unknown minigame is an error');
  const clue = clone(doc) as any; clue.steps.find((s: any) => s.gives).gives = ['clue:E99'];
  ok(validateCase(clue).some((i) => /unknown clue "E99"/.test(i.message)), 'unknown clue is an error');
  const orph = clone(doc) as any; orph.steps.push({ id: 'lonely', title: { th: 'x' }, room: null, kind: 'dialogue' });
  ok(validateCase(orph).some((i) => i.level === 'warning' && i.path === 'steps.lonely'), 'unreachable step is a warning');
  ok(validateCase(null).some((i) => i.level === 'error'), 'non-mapping document is an error');
  ok(validateCase({ schema: 'other' }).some((i) => i.path === 'schema'), 'wrong schema is an error');
  // YAML-LD context
  ok((doc as any)['@context'] && (doc as any)['@context'].id === '@id' && (doc as any)['@context'].kind === '@type', 'case02.yaml has a top-level @context declaring id as @id and kind as @type');
  const noctx = clone(doc) as any; delete noctx['@context'];
  ok(validateCase(noctx).some((i) => i.level === 'error' && i.path === '"@context"'), 'missing @context is an error');
  const badctx = clone(doc) as any; badctx['@context'] = 'x';
  ok(validateCase(badctx).some((i) => i.level === 'error' && i.path === '"@context"'), 'non-mapping @context is an error');
  const stripped = clone(doc) as any; delete stripped['@context'];
  ok(validateCase(stripped).filter((i) => i.path !== '"@context"').length === issues.length, '@context does not change any other validation result');
}

// --- markdown generator
{
  const md = generateCaseMarkdown(doc);
  ok(md.includes('```mermaid') && md.includes('#### Steps') && md.includes('#### Long dialogue lines'), 'generated markdown has flow, steps and long-line sections');
  ok(md === generateCaseMarkdown(doc), 'generation is deterministic');
  const page = `# Doc\n\nkeep me\n\n${GEN_START}\nold\n${GEN_END}\n\nkeep me too\n`;
  const out = spliceGenerated(page, md);
  ok(out.startsWith('# Doc\n\nkeep me\n\n' + GEN_START) && out.endsWith(GEN_END + '\n\nkeep me too\n') && !out.includes('\nold\n'), 'splice replaces only the block between the markers');
  ok(spliceGenerated(out, md) === out, 'splice is idempotent');
  for (const bad of ['# no markers', `${GEN_END}\n${GEN_START}`, `${GEN_START}\n${GEN_START}\n${GEN_END}`]) {
    try { spliceGenerated(bad, md); ok(false, 'bad markers must throw: ' + bad); } catch { ok(true, 'bad markers throw'); }
  }
}

// --- minigame io stubs
for (const f of fs.readdirSync(new URL('../../src/modules/case-flow/minigames/', import.meta.url))) {
  const m = parseYaml(fs.readFileSync(new URL('../../src/modules/case-flow/minigames/' + f, import.meta.url), 'utf8')) as any;
  ok(!hasErrors(validateMinigame(m)), f + ' is a valid nes-minigame/0.1 stub');
  ok((doc.minigames ?? []).some((g) => g.module === m.id), f + ' is referenced by case02.yaml');
}

if (failed) { console.error(`caseFlow: ${failed} failure(s)`); process.exitCode = 1; } else console.log('caseFlow: all checks passed');
