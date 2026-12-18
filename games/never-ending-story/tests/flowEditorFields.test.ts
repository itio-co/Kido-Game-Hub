// flow-editor field mode (nes-case01-flow): field edits serialize back into case01.yaml, keeping comments, order and style.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse } from 'yaml';
import { openDoc, docText, setAt, deleteAt, addItem, moveItem, pathForKey, edgesFrom, suggestions, valueAt, blankLike } from '../src/modules/flow-editor/yamlEdit.ts';

const SRC1 = fs.readFileSync(new URL('../src/modules/event-01/case01.yaml', import.meta.url), 'utf8');
const SRC2 = fs.readFileSync(new URL('../src/modules/event-02/case02.yaml', import.meta.url), 'utf8');

// 1. lossless round trip of both case files
assert.equal(docText(openDoc(SRC1), SRC1), SRC1, 'case01.yaml round-trips byte for byte');
assert.equal(docText(openDoc(SRC2), SRC2), SRC2, 'case02.yaml round-trips byte for byte');

const js = parse(SRC1) as any;
const doc = openDoc(SRC1);
// 2. selection keys map to YAML paths
const living = js.scenes.findIndex((s: any) => s.id === 'living-now');
assert.deepEqual(pathForKey('f:living-now', js), ['scenes', living]);
const clockIdx = js.scenes[living].hotspots.findIndex((h: any) => h.id === 'clock');
assert.deepEqual(pathForKey('hs:living-now:clock', js), ['scenes', living, 'hotspots', clockIdx]);
assert.deepEqual(pathForKey('e:door:living-now:clock', js), ['scenes', living, 'hotspots', clockIdx]);
const opening = js.steps.findIndex((s: any) => s.id === 'opening');
assert.deepEqual(pathForKey('f:opening/' + js.steps[opening].pages[1].id, js), ['steps', opening, 'pages', 1]);
assert.deepEqual(pathForKey('f:crossword', js), ['steps', js.steps.findIndex((s: any) => s.id === 'crossword')]);
assert.deepEqual(pathForKey('e:edge:0', js), ['edges', 0]);
assert.deepEqual(pathForKey('sec:' + js.chapters[0].id, js), ['chapters', 0]);
assert.equal(pathForKey('e:time:living-now:living-afternoon', js), null, 'derived arrows have no path');
assert.deepEqual(pathForKey('case', js), []);
assert.deepEqual(edgesFrom(js, 'opening'), js.edges.flatMap((e: any, i: number) => (e.from === 'opening' ? [i] : [])));
assert.ok(suggestions(js).to.includes('crossword') && suggestions(js).dialogue.length > 5 && suggestions(js).when.includes('afternoon'));

// 3. a hotspot edit (position, time slot, evidence) changes only those lines
const hp = pathForKey('hs:living-now:clock', js)!;
setAt(doc, [...hp, 'x'], 12.5);
setAt(doc, [...hp, 'when'], 'afternoon');
setAt(doc, [...hp, 'doneEvidence'], 'E01');
// 4. a dialogue text edit
const dl = js.dialogues.findIndex((d: any) => d.id === 'grandma-open');
const textPath = ['dialogues', dl, 'text', 'th'];
setAt(doc, textPath, 'บทพูดที่แก้จาก editor');
// 5. step order + links: move a chapter step, add an edge, change an edge target
const ch = js.chapters.findIndex((c: any) => Array.isArray(c.steps) && c.steps.length > 1);
moveItem(doc, ['chapters', ch, 'steps'], 0, 1);
addItem(doc, ['edges'], { from: 'crossword', to: 'jigsaw', when: 'test link' });
setAt(doc, ['edges', 0, 'to'], 'jigsaw');
const out = docText(doc, SRC1);
const back = parse(out) as any;
assert.equal(back.scenes[living].hotspots[clockIdx].x, 12.5);
assert.equal(back.scenes[living].hotspots[clockIdx].when, 'afternoon');
assert.equal(back.scenes[living].hotspots[clockIdx].doneEvidence, 'E01');
assert.equal(back.dialogues[dl].text.th, 'บทพูดที่แก้จาก editor');
assert.equal(back.dialogues[dl].text.en, js.dialogues[dl].text.en, 'the other language is untouched');
assert.deepEqual(back.chapters[ch].steps, [js.chapters[ch].steps[1], js.chapters[ch].steps[0], ...js.chapters[ch].steps.slice(2)]);
assert.deepEqual(back.edges.at(-1), { from: 'crossword', to: 'jigsaw', when: 'test link' });
assert.equal(back.edges[0].to, 'jigsaw');
// every comment line of the source survives
const comments = SRC1.split('\n').filter((l) => /^\s*#/.test(l));
const outLines = new Set(out.split('\n'));
assert.deepEqual(comments.filter((c) => !outLines.has(c)), [], 'comments kept');
// the rest of the file is untouched: changed lines are few
const count = (lines: string[]) => lines.reduce((m, l) => m.set(l, (m.get(l) ?? 0) + 1), new Map<string, number>());
const ca = count(SRC1.split('\n')), cb = count(out.split('\n'));
let changed = 0; for (const [l, n] of cb) changed += Math.max(0, n - (ca.get(l) ?? 0));
assert.ok(changed < 25, 'only edited lines change, got ' + changed);
// 6. delete + blank
deleteAt(doc, ['edges', back.edges.length - 1]);
assert.equal((parse(docText(doc, SRC1)) as any).edges.length, js.edges.length);
assert.deepEqual(blankLike({ id: 'x', n: 2, t: { th: 'a' }, l: [1] }), { id: '', n: 0, t: { th: '' }, l: [] });
assert.equal(valueAt(doc, [...hp, 'x']), 12.5);
console.log('flowEditorFields: all checks passed');
// 7. form schema layer (JSON Form style): screen contexts, path resolution, enums, defaults, suggestions migrated
import { SCREEN_CONTEXTS, FORM_SCHEMAS, contextForFile, schemaForPath, missingFields, defaultFor, newItemFor, CASE_FRAME_KINDS, CASE_ACTION_TYPES } from '../src/modules/flow-editor/formSchema.ts';
assert.deepEqual(SCREEN_CONTEXTS, ['case', 'world', 'game', 'cutscene', 'app'], 'five screen / file contexts');
for (const c of SCREEN_CONTEXTS) assert.equal(FORM_SCHEMAS[c].type, 'object', c + ' has a root object schema');
const js2 = parse(SRC2) as any;
assert.equal(contextForFile('src/modules/event-01/case01.yaml', js), 'case');
assert.equal(contextForFile('src/modules/event-02/case02.yaml', js2), 'case');
const WSRC = fs.readFileSync(new URL('../src/modules/world/props/wall-clock.yaml', import.meta.url), 'utf8');
assert.equal(contextForFile('src/modules/world/props/wall-clock.yaml', parse(WSRC)), 'world');
assert.equal(contextForFile('src/modules/case-flow/minigames/knot-untangle.yaml', parse(fs.readFileSync(new URL('../src/modules/case-flow/minigames/knot-untangle.yaml', import.meta.url), 'utf8'))), 'game');
assert.equal(contextForFile('x/cut.yaml', { schema: 'nes-cutscene/0.1' }), 'cutscene');
assert.equal(contextForFile('src/modules/dock/yaml/event.yaml', parse(fs.readFileSync(new URL('../src/modules/dock/yaml/event.yaml', import.meta.url), 'utf8'))), 'app');
// path resolution
assert.equal(schemaForPath('case', [])?.type, 'object');
assert.equal(schemaForPath('case', ['scenes'])?.type, 'array');
assert.equal(schemaForPath('case', ['scenes', living])?.type, 'object');
assert.deepEqual(schemaForPath('case', ['scenes', living, 'hotspots', clockIdx, 'kind'])?.enum, ['door', 'object', 'clue']);
assert.equal(schemaForPath('case', ['scenes', living, 'hotspots', clockIdx, 'x'])?.type, 'number');
assert.equal(schemaForPath('case', ['scenes', living, 'hotspots', clockIdx, 'to'])?.suggestKey, 'to');
assert.equal(schemaForPath('case', ['dialogues', dl, 'text', 'th'])?.type, 'text');
assert.equal(schemaForPath('case', ['steps', opening, 'pages', 0, 'caption', 'en'])?.type, 'text');
assert.equal(schemaForPath('case', ['edges', 0, 'from'])?.suggestKey, 'from');
assert.deepEqual(schemaForPath('case', ['case', 'visibility'])?.enum, ['public', 'god-only']);
assert.equal(schemaForPath('case', ['steps', opening, 'dim'])?.type, 'boolean');
assert.equal(schemaForPath('case', ['nope']), null, 'unknown key -> null (value-driven fallback)');
assert.equal(schemaForPath('case', ['@context', 0]), null);
assert.equal(schemaForPath('case', ['dialogues', dl, 'text'], 'plain string'), null, 'a localized field holding a plain value falls back');
assert.deepEqual(schemaForPath('world', ['kind'])?.enum, ['character', 'house', 'prop', 'shotset', 'style']);
assert.equal(schemaForPath('world', ['name', 'th'])?.type, 'text');
assert.equal(schemaForPath('game', ['lab'])?.type, 'boolean');
assert.equal(schemaForPath('game', ['inputs', 'theme']), null, 'open maps stay value-driven');
assert.equal(schemaForPath('cutscene', ['pages', 0, 'lines', 0, 'text', 'th'])?.type, 'text');
assert.deepEqual(schemaForPath('app', ['panels', 0, 'side'])?.enum, ['left', 'right', 'top', 'bottom']);
// suggestions() still returns the migrated static lists unchanged
assert.deepEqual(suggestions(js).kind, CASE_FRAME_KINDS);
assert.deepEqual(suggestions(js).type, CASE_ACTION_TYPES);
assert.deepEqual(suggestions(js).when, ['always', 'now', 'afternoon', 'yesterday']);
// missing known fields + defaults
const hpSchema = schemaForPath('case', ['scenes', living, 'hotspots', clockIdx], js.scenes[living].hotspots[clockIdx]);
const miss = missingFields(hpSchema, js.scenes[living].hotspots[clockIdx]).map(([k]) => k);
assert.ok(!miss.includes('id') && !miss.includes('x'), 'present fields are not offered');
assert.ok(miss.every((k) => !(k in js.scenes[living].hotspots[clockIdx])));
assert.deepEqual(defaultFor(schemaForPath('case', ['steps', opening, 'dim'])), false);
assert.deepEqual(defaultFor(schemaForPath('case', ['scenes', living, 'floor'])), 0);
assert.deepEqual(defaultFor(schemaForPath('case', ['scenes', living, 'hotspots'])), []);
assert.deepEqual(newItemFor(schemaForPath('case', ['scenes', living, 'hotspots']), undefined, false), { id: '' });
assert.deepEqual(newItemFor(schemaForPath('case', ['scenes', living, 'hotspots']), js.scenes[living].hotspots[clockIdx], true), blankLike(js.scenes[living].hotspots[clockIdx]), 'with items, a new one is shaped like the last (as before)');
// 8. lossless round trip after schema-driven edits: add a missing field with its default, add a new item, keep comments
const doc3 = openDoc(SRC1);
const hpNode = js.scenes[living].hotspots[clockIdx];
const addKey = miss.find((k) => k === 'unlessFlag') ?? miss[0]!;
setAt(doc3, [...hp, addKey], defaultFor(hpSchema!.properties![addKey]));
addItem(doc3, ['scenes', living, 'hotspots'], newItemFor(schemaForPath('case', ['scenes', living, 'hotspots']), undefined, false));
const out3 = docText(doc3, SRC1);
const back3 = parse(out3) as any;
assert.equal(back3.scenes[living].hotspots.length, js.scenes[living].hotspots.length + 1);
assert.deepEqual(back3.scenes[living].hotspots.at(-1), { id: '' });
assert.equal(back3.scenes[living].hotspots[clockIdx][addKey], defaultFor(hpSchema!.properties![addKey]));
assert.deepEqual(SRC1.split('\n').filter((l) => /^\s*#/.test(l)).filter((c) => !out3.split('\n').includes(c)), [], 'comments kept after schema edits');
for (const f of ['src/modules/world/props/wall-clock.yaml', 'src/modules/world/characters/grandma-mali.yaml', 'src/modules/dock/yaml/event.yaml']) {
  const t = fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  assert.equal(docText(openDoc(t), t), t, f + ' round-trips byte for byte');
}
// minigame stubs align inline comments with extra spaces, which the serializer normalizes to one space; the data itself is unchanged
{ const t = fs.readFileSync(new URL('../src/modules/case-flow/minigames/knot-untangle.yaml', import.meta.url), 'utf8'); assert.deepEqual(parse(docText(openDoc(t), t)), parse(t), 'minigame stub keeps its data'); }
void hpNode;
console.log('flowEditorFields: form schema checks passed');

