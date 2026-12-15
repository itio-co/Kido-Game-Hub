// case-flow 0.1.0: YAML reader, nes-case/0.1 validator, markdown generator, and the Case 02 authoring file src/modules/event-02/case02.yaml (which refers to the world library by id).
import { parseYaml, YamlError } from '../src/modules/case-flow/yaml.ts';
import { validateCase, validateMinigame, hasErrors } from '../src/modules/case-flow/validate.ts';
import { generateCaseMarkdown, spliceGenerated, GEN_START, GEN_END } from '../src/modules/case-flow/docs.ts';
import { STEPS, ROOMS, MAP_FLOORS } from '../src/modules/event-02/code.ts';
import { loadWorld, indexWorld, resolveContext, viewFile } from '../src/modules/world/index.ts';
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

// --- Case 02 authoring file (rooms, characters, props are links into the world library)
const WORLD = new URL('../../src/modules/world/', import.meta.url);
const world = indexWorld(loadWorld({ list: (d) => fs.readdirSync(new URL(d + '/', WORLD)), read: (p) => fs.readFileSync(new URL(p, WORLD), 'utf8') }, parseYaml));
const src = fs.readFileSync(new URL('../../src/modules/event-02/case02.yaml', import.meta.url), 'utf8');
const doc = parseYaml(src) as CaseDoc;
const issues = validateCase(doc, world);
ok(!hasErrors(issues), 'case02.yaml has no validation errors: ' + JSON.stringify(issues.filter((i) => i.level === 'error')));
ok(issues.every((i) => i.level === 'warning' && /line is long/.test(i.message)), 'only long-line warnings on case02.yaml');
ok(doc.steps.length === STEPS.length, `case02.yaml steps (${doc.steps.length}) match code STEPS (${STEPS.length})`);
ok(doc.steps.every((s, i) => s.id === STEPS[i]), 'case02.yaml step ids and order match code STEPS');
ok(doc.rooms.length === ROOMS.length && doc.rooms.every((r) => ROOMS.some((c) => c.id === r.id)), 'case02.yaml rooms match code ROOMS');
for (const r of doc.rooms) {
  const c = ROOMS.find((x) => x.id === r.id)!;
  const doors = r.hotspots.filter((h) => h.kind === 'door');
  ok(doors.length === c.doors.length && doors.every((h) => c.doors.some((d) => d.to === h.to && d.x === h.x && d.y === h.y)), `doors of ${r.id} match code`);
  ok(typeof r.place === 'string' && r.title === undefined && r.image === undefined && r.floor === undefined, 'room ' + r.id + ' is a link: place and view only');
  const pf = r.view ? viewFile(world, r.view) : null;
  ok((pf ? pf.replace(/^public\/img\//, '') : '') === c.image, 'view picture of ' + r.id + ' matches the code image (' + c.image + ')');
  const place = world.entries.get(r.place!)?.node as { floor?: number; plan?: { x: number; y: number } } | undefined;
  ok(place?.floor === c.floor && place?.plan?.x === c.map.x && place?.plan?.y === c.map.y, 'floor and plan position of ' + r.id + ' in the world match the code');
}
ok(((doc.case as any).houseMapFloors as { floor: number; view: string }[]).every((f, i) => viewFile(world, f.view) === 'public/img/' + MAP_FLOORS[i]!.image && f.floor === MAP_FLOORS[i]!.floor), 'house map floors point at the plan views whose pictures are the code MAP_FLOORS');
ok((doc.characters ?? []).every((c) => typeof c.ref === 'string' && world.entries.get(c.ref)?.kind === 'character' && c.name === undefined), 'case characters are links to world characters');
// images named in the file exist
const imgs = new Set(fs.readdirSync(new URL('../../public/img/case02/', import.meta.url)));
const named = new Set<string>();
const walk = (v: unknown, key = '') => { if (Array.isArray(v)) v.forEach((x) => walk(x, key)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k); else if (key === 'image' && typeof v === 'string') named.add(v); };
walk(doc.steps);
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
  // YAML-LD context: a reference to the shared world context plus case terms; resolved, it declares id and kind
  const ctxRef = (r: string) => parseYaml(fs.readFileSync(new URL(r, new URL('../../src/modules/event-02/', import.meta.url)), 'utf8'));
  const merged = resolveContext((doc as any)['@context'], ctxRef) as Record<string, unknown>;
  const shared = resolveContext('../world/context.yaml', ctxRef) as Record<string, unknown>;
  ok(Array.isArray((doc as any)['@context']) && (doc as any)['@context'][0] === '../world/context.yaml', 'case02.yaml @context starts with the shared world context');
  ok(merged.id === '@id' && merged.kind === '@type' && merged['@base'] === shared['@base'] && merged.room !== undefined, 'resolved @context declares id as @id, kind as @type, the shared @base and the case terms');
  ok(Object.entries(shared).every(([k, v]) => JSON.stringify(merged[k]) === JSON.stringify(v)), 'the case context does not redefine any shared term');
  const noctx = clone(doc) as any; delete noctx['@context'];
  ok(validateCase(noctx).some((i) => i.level === 'error' && i.path === '"@context"'), 'missing @context is an error');
  const badctx = clone(doc) as any; badctx['@context'] = 5;
  ok(validateCase(badctx).some((i) => i.level === 'error' && i.path === '"@context"'), 'non-mapping @context is an error');
  const stripped = clone(doc) as any; delete stripped['@context'];
  ok(validateCase(stripped, world).filter((i) => i.path !== '"@context"').length === issues.length, '@context does not change any other validation result');
  // links into the world library
  const has = (c: unknown, level: string, re: RegExp) => (c as { level: string; message: string }[]).some((i) => i.level === level && re.test(i.message));
  const rp = clone(doc) as any; rp.rooms[0].place = 'place/grandma-house/attic';
  ok(has(validateCase(rp, world), 'error', /unknown world entity "place\/grandma-house\/attic"/), 'room place that is not in the library is an error');
  const rv = clone(doc) as any; rv.rooms[0].view = 'place/grandma-house/kitchen/now/wide';
  ok(has(validateCase(rv, world), 'error', /does not belong to place/), 'view of another room is an error');
  const rk = clone(doc) as any; rk.rooms[0].view = 'prop/star-disc';
  ok(has(validateCase(rk, world), 'error', /expected view or illustration/), 'a prop id used as a view is an error');
  const rt = clone(doc) as any; rt.rooms[0].title = { th: 'x' };
  ok(has(validateCase(rt, world), 'error', /comes from the world library/), 'a linked room that also carries its own title is an error');
  const cr = clone(doc) as any; cr.characters[0].ref = 'character/nobody';
  ok(has(validateCase(cr, world), 'error', /unknown world entity "character\/nobody"/), 'character ref that is not in the library is an error');
  const ck = clone(doc) as any; ck.characters[0].ref = 'prop/star-disc';
  ok(has(validateCase(ck, world), 'error', /expected character/), 'character ref to a prop is an error');
  const ip = clone(doc) as any; ip.items[0].prop = 'prop/nope';
  ok(has(validateCase(ip, world), 'error', /unknown world entity "prop\/nope"/), 'item prop that is not in the library is an error');
  const im = clone(doc) as any; im.steps[0].image = 'brand-new.webp';
  ok(has(validateCase(im, world), 'warning', /not catalogued in the world library/), 'a step picture missing from the library is a warning');
  ok(has(validateCase(clone(doc)), 'warning', /world library not loaded/), 'without a world, links are only a warning');
}

// --- markdown generator
{
  const md = generateCaseMarkdown(doc, world);
  ok(md.includes('```mermaid') && md.includes('#### Steps') && md.includes('#### Long dialogue lines'), 'generated markdown has flow, steps and long-line sections');
  ok(md === generateCaseMarkdown(doc, world), 'generation is deterministic');
  ok(md.includes('| ห้องนั่งเล่น (living) | 1 | living-wide-empty.webp |'), 'the room table takes title, floor and picture from the world library');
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
