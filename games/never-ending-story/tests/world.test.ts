// world 0.1.0: the shared world library (characters, places, props, style) as YAML-LD, its validator and id helpers.
import { parseYaml } from '../src/modules/case-flow/yaml.ts';
import { loadWorld, indexWorld, validateWorld, hasErrors, worldStats, composeGeneration, viewFile, hasFile, iri, resolveContext, regenList, coverage } from '../src/modules/world/index.ts';
import type { WorldFile } from '../src/modules/world/index.ts';
import { CHARACTERS } from '../src/modules/character/registry.ts';

declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): string; readdirSync(p: URL): string[]; existsSync(p: URL): boolean } };
const fs = process.getBuiltinModule('node:fs');
let failed = 0;
function ok(cond: unknown, msg: string) { if (!cond) { failed++; console.error('FAIL', msg); } }
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const ROOT = new URL('../../', import.meta.url);
const WORLD = new URL('../../src/modules/world/', import.meta.url);
const files: WorldFile[] = loadWorld({ list: (d) => fs.readdirSync(new URL(d + '/', WORLD)), read: (p) => fs.readFileSync(new URL(p, WORLD), 'utf8') }, parseYaml);
const exists = (p: string) => fs.existsSync(new URL(p, ROOT));
const issues = validateWorld(files, { assetExists: exists });
const w = indexWorld(files);
const st = worldStats(w);

// --- the shipped library
ok(!hasErrors(issues), 'world library has no errors: ' + JSON.stringify(issues.filter((i) => i.level === 'error').slice(0, 5)));
ok(issues.every((i) => i.level === 'warning' && /no gen prompt|floor-plan camera|no cameraId|plate is not a room view/.test(i.message)), 'the only warnings are "no gen prompt" and missing floor-plan cameras');
ok(issues.filter((i) => /floor-plan camera/.test(i.message)).length === 3, 'three room views have no floor-plan camera yet (two exterior views, the player room)');
ok(issues.filter((i) => /no gen prompt/.test(i.message)).length > 0 && issues.filter((i) => /no gen prompt/.test(i.message)).length <= st.byStatus.missing, 'there is one no-prompt warning per entity that has pictures without prompts');
ok(files.length >= 30 && st.characters === 7 && st.houses === 2 && st.rooms === 8 && st.props === 22 && st.styles === 1, 'expected library size: ' + JSON.stringify({ n: files.length, ...st, missing: undefined }));
ok(st.assets === st.byStatus.original + st.byStatus.reconstructed + st.byStatus.derived + st.byStatus.missing, 'every asset has exactly one prompt status');
ok(st.byStatus.original === 5 && st.byStatus.missing === 9, 'prompt coverage is as recorded (5 original nightstand pictures, 9 story pages without prompt): ' + JSON.stringify(st.byStatus));
const base = 'https://games.itio.space/never/id/';
ok(iri('character/grandma-mali', base) === base + 'character/grandma-mali', 'ids resolve as IRIs under the shared @base');
const ctx = resolveContext('./context.yaml', (r) => parseYaml(fs.readFileSync(new URL(r, WORLD), 'utf8')));
ok(ctx['@base'] === base && ctx.id === '@id' && ctx.kind === '@type', 'shared context declares @base, id and kind');
ok(files.every((f) => (f.doc as Record<string, unknown>)['@context'] === (f.path.includes('/') ? '../context.yaml' : './context.yaml')), 'every world file points at the one shared context');

// same room / same house is readable from the ids
const ids = [...w.entries.keys()];
ok(ids.filter((i) => i.startsWith('place/grandma-house/living/')).length > 8 && w.entries.get('place/grandma-house/living/empty')?.chain.at(-2)?.id === 'place/grandma-house/living', 'Case 02 empty living room is a variant of the same room as the Case 01 living room');
ok(w.entries.get('place/grandma-house/living/now/wide')?.chain.map((n) => n.id).join('>') === 'place/grandma-house>place/grandma-house/living>place/grandma-house/living/now>place/grandma-house/living/now/wide', 'a view knows house > room > variant > view');
ok(ids.every((i) => /^(character|place|prop|style|shot)\//.test(i)) && new Set(ids).size === ids.length, 'ids are unique and type-prefixed');
ok(viewFile(w, 'place/grandma-house/exterior/case02/comic') === 'public/img/case02/s03-comic-car.webp', 'a linked view resolves to the file at its home');

// registry parity: every shipped portrait and every case picture is catalogued, characters keep their registry ids as aliases
for (const c of CHARACTERS) {
  const e = [...w.entries.values()].find((x) => x.kind === 'character' && ((x.node.aliases as string[] | undefined) ?? []).includes(c.id));
  ok(!!e, 'registry character ' + c.id + ' exists in the world library');
  for (const p of c.portraits) ok(hasFile(w, 'public/img/' + p) || [...w.entries.values()].some((x) => x.kind === 'illustration' && x.node.assets?.some((a) => a.file === 'public/img/' + p)), 'registry portrait ' + p + ' is catalogued');
}
for (const f of fs.readdirSync(new URL('public/img/case02/', ROOT))) ok(hasFile(w, 'public/img/case02/' + f), 'case02 picture is catalogued: ' + f);
const flow = JSON.parse(fs.readFileSync(new URL('public/data/case-flow.json', ROOT), 'utf8')) as { pages: { image?: string }[]; scenes: { image?: string; images?: Record<string, string> }[] };
const flowImages = new Set<string>();
for (const p of flow.pages) if (p.image) flowImages.add(p.image);
for (const sc of flow.scenes) { if (sc.image) flowImages.add(sc.image); for (const v of Object.values(sc.images ?? {})) flowImages.add(v); }
for (const n of flowImages) ok(hasFile(w, 'public/img/' + n), 'Case 01 picture is catalogued: ' + n);

// prompts: style first, then entity > variant > view; derived and original statuses
const zs = w.assets.find((a) => a.asset.file === 'public/img/case02/08-star-z08.webp')!;
const zg = composeGeneration(w, zs);
ok(zg.prompt.startsWith('Stylized low-poly 3D storybook render') && /golden five-pointed/.test(zg.prompt) && /Leo symbol/.test(zg.prompt) && zg.source === 'reconstructed', 'prompt composes style + entity + view, source reconstructed');
const ns = w.assets.find((a) => a.asset.file === 'public/models/nightstand.glb')!;
ok(composeGeneration(w, ns).source === 'original' && /61 cm wide/.test(composeGeneration(w, ns).prompt), 'nightstand keeps its original prompt text');
const cut = w.assets.find((a) => a.asset.file === 'public/img/ending-01.jpg')!;
ok(composeGeneration(w, cut).source === 'missing', 'an ending page has no prompt and is reported as missing');
ok(w.entries.get('character/grandma-mali/elder')?.node.generation?.prompt?.includes('never a bun') === true && w.entries.get('character/grandma-mali')?.node.generation?.negative?.includes('hair bun') === true, 'Grandma keeps her no-bun canon in the prompt and the negative');

// --- the validator catches broken data
const mut = (fn: (f: WorldFile[]) => void, expect: RegExp, level = 'error', what = '') => {
  const f = clone(files); fn(f);
  const got = validateWorld(f, { assetExists: exists });
  ok(got.some((i) => i.level === level && expect.test(i.message)), (what || String(expect)) + ' is a ' + level + ': ' + JSON.stringify(got.filter((i) => i.level === level).slice(0, 3)));
};
const doc = (f: WorldFile[], p: string) => f.find((x) => x.path === p)!.doc as any;
mut((f) => { doc(f, 'props/star-disc.yaml').variants[0].views[0].assets[0].file = 'public/img/case02/nope.webp'; }, /file not found/, 'error', 'missing asset file');
mut((f) => { doc(f, 'props/star-disc.yaml').variants[0].views[1].assets[0].file = doc(f, 'props/star-disc.yaml').variants[0].views[0].assets[0].file; }, /already listed/, 'error', 'a file listed twice');
mut((f) => { doc(f, 'characters/player.yaml').variants[0].views[0].assets[0].ref = 'place/grandma-house/nowhere'; }, /unknown linked view/, 'error', 'link to an unknown view');
mut((f) => { doc(f, 'places/grandma-house.yaml').rooms[0].variants[0].views[0].depicts = ['character/nobody']; }, /unknown depicted entity/, 'error', 'depicts an unknown character');
mut((f) => { doc(f, 'places/grandma-house.yaml').rooms[0].variants[0].views[0].depicts = ['place/grandma-house']; }, /expected character or prop/, 'error', 'depicts a place');
mut((f) => { doc(f, 'places/grandma-house.yaml').rooms[0].variants[0].state.occupants = ['prop/star-disc']; }, /expected character/, 'error', 'a prop as occupant');
mut((f) => { doc(f, 'places/grandma-house.yaml').rooms[0].variants[0].id = 'place/grandma-house/kitchen/now'; }, /must start with its parent id/, 'error', 'a variant id outside its room');
mut((f) => { doc(f, 'places/grandma-house.yaml').rooms[1].id = doc(f, 'places/grandma-house.yaml').rooms[0].id; }, /duplicate id/, 'error', 'a duplicate id');
mut((f) => { doc(f, 'props/star-disc.yaml').id = 'prop/star-discs'; }, /file must be props\/star-discs\.yaml/, 'error', 'file name that does not match the id');
mut((f) => { doc(f, 'props/star-disc.yaml').id = 'Prop/Star Disc'; }, /id must be lower-case/, 'error', 'a malformed id');
mut((f) => { doc(f, 'props/star-disc.yaml').generation.style = 'style/none'; }, /unknown style/, 'error', 'an unknown style');
mut((f) => { doc(f, 'props/star-disc.yaml').generation.promptSource = 'guess'; }, /must be one of original, reconstructed/, 'error', 'a bad promptSource');
mut((f) => { delete doc(f, 'props/star-disc.yaml').name; }, /name must be/, 'error', 'a missing name');
mut((f) => { doc(f, 'props/wall-clock.yaml').variants[0].views[0].assets[0].crop = { x: 1 }; }, /numeric x, y, w, h/, 'error', 'a bad crop box');
mut((f) => { delete doc(f, 'props/star-disc.yaml')['@context']; }, /missing top-level "@context"/, 'error', 'a missing @context');
mut((f) => { doc(f, 'props/star-disc.yaml').schema = 'nes-world/9'; }, /expected "nes-world\/0.1"/, 'error', 'a wrong schema');
mut((f) => { delete doc(f, 'props/star-disc.yaml').generation; delete doc(f, 'props/star-disc.yaml').variants[0].views[0].generation; delete doc(f, 'props/star-disc.yaml').variants[0].views[1].generation; }, /2 of 2 asset\(s\) have no gen prompt/, 'warning', 'pictures without any gen prompt');
{
  const f = clone(files);
  const ctxOnly = validateWorld(f, {});
  ok(!hasErrors(ctxOnly), 'validation without a file-system callback skips the existence check');
  ok(!hasErrors(validateWorld([], {})), 'an empty library is valid');
  ok(validateWorld([{ path: 'props/x.yaml', doc: null }]).some((i) => i.level === 'error'), 'a non-mapping file is an error');
}

// --- canon flags, references, floor-plan cameras, layers and shots
{
  const regen = regenList(w);
  const files2 = regen.map((r) => r.file);
  for (const f of ['public/img/case02/kitchen-grandma.webp', 'public/img/case02/s06-kitchen-evening.webp', 'public/img/case02/s15-kitchen-disc.webp', 'public/img/case02/s21a-dinner.webp', 'public/img/case02/s04-comic-arrive.webp']) ok(files2.includes(f), 'bun picture is listed for regeneration: ' + f);
  for (const f of ['public/img/case02/porch-mek.webp', 'public/img/case02/s17-stirfry-win.webp', 'public/img/case02/telescope-mek.webp']) ok(files2.includes(f), 'Case 02 child picture is listed for regeneration: ' + f);
  for (const f of ['public/img/case02/study-frontal.webp', 'public/img/case02/s08-study-evening.webp', 'public/img/case02/s09-study-night.webp', 'public/img/case02/s42-study-night.webp']) ok(files2.includes(f), 'library-look study picture is listed for regeneration: ' + f);
  for (const f of ['public/img/case02/s03-comic-car.webp', 'public/img/case02/s04-comic-arrive.webp']) ok(files2.includes(f), 'wooden-house exterior is listed for regeneration: ' + f);
  ok(w.entries.get('character/grandma-mali/elder-bun')?.node.canon === false && w.entries.get('character/player/case02')?.node.needsRegen === true, 'off-canon variants are flagged');
  ok(/girl/.test(String(w.entries.get('character/player')?.node.visual?.summary)), 'the player is described as a girl');
  ok(![...w.entries.values()].some((e) => e.kind === 'variant' && e.chain.some((c) => c.kind === 'room') && e.node.state && 'occupants' in e.node.state), 'room variants have no occupants');
  ok([...w.entries.values()].filter((e) => e.kind === 'shot' && e.id.startsWith('shot/case-02/')).length === 13, 'thirteen Case 02 shots');
  ok([...w.entries.values()].filter((e) => e.kind === 'shot' && e.id.startsWith('shot/case-01/')).length === 22, 'twenty-two Case 01 shots (nes-case01-flow)');
  const shot = w.entries.get('shot/case-02/grandma-ask')!.node as any;
  ok(typeof shot.view === 'string' && shot.characters.length === 2 && shot.characters.every((c: any) => typeof c.x === 'number' && typeof c.z === 'number'), 'a shot names its plate view and character placements');
  const rows = coverage(w);
  ok(rows.some((r) => r.kind === 'room' && r.entity === 'place/grandma-house/study') && rows.filter((r) => r.kind === 'character').every((r) => r.cells.length === 32), 'coverage has room matrices and 32-cell character sprite matrices');
  const st2 = rows.find((r) => r.entity === 'place/grandma-house/study')!;
  ok(st2.cells.some((c) => c.angle === 'south-shelf-wall' && c.time === 'day' && c.status === 'missing'), 'the bookshelf-wall angle has no canonical day picture yet');
  ok(st2.cells.some((c) => c.angle === 'east-wide' && c.time === 'day' && c.status === 'canonical'), 'the Case 01 study wide view is canonical');
  const fp = w.entries.get('place/grandma-house/study/day/wide')!.node.floorPlan as any;
  ok(fp && fp.facing === 90 && fp.floor === 2, 'the Case 01 study view looks east on floor 2');
  ok((w.entries.get('place/grandma-house/study/shelf-wall/frontal')!.node.floorPlan as any).facing === 180, 'the bookshelf-wall view looks south');
  const mutX = (fn: (f: WorldFile[]) => void, expect: RegExp, level = 'error', what = '') => { const f = clone(files); fn(f); const got = validateWorld(f, { assetExists: exists }); ok(got.some((i) => i.level === level && expect.test(i.message)), (what || String(expect)) + ' is a ' + level + ': ' + JSON.stringify(got.filter((i) => i.level === level).slice(0, 3))); };
  const docX = (f: WorldFile[], p: string) => f.find((x) => x.path === p)!.doc as any;
  const room = (f: WorldFile[], id: string) => docX(f, 'places/grandma-house.yaml').rooms.find((r: any) => r.id === id);
  mutX((f) => { room(f, 'place/grandma-house/living').variants[0].views[0].floorPlan.facing = 400; }, /degrees 0\.\.360/, 'error', 'a facing outside 0..360');
  mutX((f) => { room(f, 'place/grandma-house/living').variants[0].views[0].floorPlan.x = 140; }, /percent of the plan/, 'error', 'a camera x outside the plan');
  mutX((f) => { room(f, 'place/grandma-house/living').variants[0].views[0].floorPlan.floor = 2; }, /differs from the room floor/, 'error', 'a camera on the wrong floor');
  mutX((f) => { delete room(f, 'place/grandma-house/living').variants[0].views[0].floorPlan; }, /floor-plan camera/, 'warning', 'a room view without a floor-plan camera');
  mutX((f) => { room(f, 'place/grandma-house/living').variants[0].views[0].cameraId = 'nope'; }, /not declared in cameras/, 'error', 'an undeclared camera id');
  mutX((f) => { room(f, 'place/grandma-house/living').variants[0].state = { time: 'day', occupants: ['character/mom'] }; }, /occupants/, 'error', 'occupants on a room variant');
  mutX((f) => { docX(f, 'characters/player.yaml').references[0].ref = 'character/nobody/x'; }, /unknown reference/, 'error', 'a reference to an unknown picture');
  mutX((f) => { docX(f, 'shots/case-02.yaml').shots[0].view = 'place/grandma-house/nowhere'; }, /plate view/, 'error', 'a shot with an unknown plate');
  mutX((f) => { docX(f, 'shots/case-02.yaml').shots[0].characters[0].character = 'character/nobody'; }, /unknown character/, 'error', 'a shot with an unknown character');
  mutX((f) => { docX(f, 'shots/case-02.yaml').shots[0].characters[0].x = 120; }, /percent/, 'error', 'a placement outside the plate');
}

if (failed) { console.error('world: ' + failed + ' failure(s)'); process.exitCode = 1; } else console.log('world: all checks passed');
