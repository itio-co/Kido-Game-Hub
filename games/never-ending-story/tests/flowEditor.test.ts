// flow-editor 0.1.0: the pure editor model over case02.yaml + the world library (frames by chapter, labelled arrows, per-frame hotspots, name boxes, inspector) and the God gate.
import { parseYaml } from '../src/modules/case-flow/yaml.ts';
import { loadWorld } from '../src/modules/world/index.ts';
import type { CaseDoc } from '../src/modules/case-flow/schema.ts';
import { buildModel, frameOfKey, pathTo, canOpenEditor, EDITOR_FLAG, type TreeNode } from '../src/modules/flow-editor/index.ts';

declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): string; readdirSync(p: URL): string[] } };
const fs = process.getBuiltinModule('node:fs');
let failed = 0;
function ok(cond: unknown, msg: string) { if (!cond) { failed++; console.error('FAIL', msg); } }

const WORLD = new URL('../../src/modules/world/', import.meta.url);
const worldFiles = loadWorld({ list: (d) => fs.readdirSync(new URL(d + '/', WORLD)), read: (p) => fs.readFileSync(new URL(p, WORLD), 'utf8') }, parseYaml);
const caseDoc = parseYaml(fs.readFileSync(new URL('../../src/modules/event-02/case02.yaml', import.meta.url), 'utf8')) as CaseDoc;
const m = buildModel({ caseDoc, worldFiles });

// gate
ok(canOpenEditor(['admin:access', EDITOR_FLAG]), 'admin with the flag opens the editor');
ok(!canOpenEditor(['admin:access']) && !canOpenEditor([EDITOR_FLAG]) && !canOpenEditor(undefined), 'no flag or no admin:access = closed');

// sections = chapters + the explore scenes
const chapters = caseDoc.chapters ?? [];
ok(chapters.length === 6, 'case02 has 6 chapters');
ok(m.sections.length === chapters.length + 1, 'one canvas section per chapter plus the explore scenes');
for (const c of chapters) {
  const sec = m.sections.find((s) => s.id === c.id);
  ok(sec, 'section for chapter ' + c.id);
  const stepsInSec = new Set(sec!.frames.map((id) => m.byId.get(id)!.stepId));
  ok(c.steps.every((s) => stepsInSec.has(s)) && stepsInSec.size === c.steps.length, 'chapter ' + c.id + ' holds exactly its steps');
}
const sceneSec = m.sections[m.sections.length - 1]!;
ok(sceneSec.frames.length === (caseDoc.scenes ?? []).length && sceneSec.frames.every((id) => m.byId.get(id)!.kind === 'explore'), 'last section = the explore scenes');
ok(m.frames.every((f) => m.sections.some((s) => s.frames.includes(f.id))), 'every frame sits in a section');
ok(new Set(m.frames.map((f) => f.id)).size === m.frames.length, 'frame ids unique');
// steps with pages become one frame per page
for (const s of caseDoc.steps) if (s.pages?.length) ok(s.pages.every((p) => m.byId.has(s.id + '/' + p.id)), 'page frames for ' + s.id);

// arrows: every one labelled, both ends exist
ok(m.edges.length > 40, 'many arrows (' + m.edges.length + ')');
ok(m.edges.every((e) => e.label.trim().length > 0), 'every arrow has a label: ' + m.edges.filter((e) => !e.label.trim()).map((e) => e.id).join());
ok(m.edges.every((e) => m.byId.has(e.from) && m.byId.has(e.to)), 'arrow ends are frames');
ok(new Set(m.edges.map((e) => e.id)).size === m.edges.length, 'arrow ids unique');
for (const k of ['next', 'page', 'win', 'fail', 'door', 'walk'] as const) ok(m.edges.some((e) => e.kind === k), 'has a ' + k + ' arrow');
ok(m.edges.filter((e) => e.kind === 'door').every((e) => m.byId.get(e.from)!.kind === 'explore' && m.byId.get(e.to)!.kind === 'explore'), 'door arrows join explore scenes');

// hotspots belong to the frame that shows them (case02: only the explore scenes have any)
const withHs = m.frames.filter((f) => f.hotspots.length);
ok(withHs.length > 0 && withHs.every((f) => f.kind === 'explore'), 'hotspots only on scene frames in case02');
const study = m.byId.get('explore-study');
ok(study?.hotspots.some((h) => h.id === 'look-photo'), 'study scene keeps its look-photo hotspot');
ok(m.frames.filter((f) => f.kind !== 'explore').every((f) => !f.hotspots.some((h) => h.id === 'look-photo')), 'no hotspot copied onto story frames');

// characters: name boxes
const placed = m.frames.flatMap((f) => f.placements);
ok(placed.every((c) => c.name.trim().length > 0), 'every character placement has a name');

// inspector for each key kind
const keys: string[] = ['f:' + m.frames[0]!.id, 'sec:' + chapters[0]!.id, 'e:' + m.edges[0]!.id, 'hs:explore-study:look-photo'];
const fShot = m.frames.find((f) => f.shot);
if (fShot) { keys.push('shot:' + fShot.id); if (fShot.plate) keys.push('plate:' + fShot.id); if (fShot.placements[0]) keys.push('char:' + fShot.id + ':' + fShot.placements[0].character); if (fShot.propOverlays[0]) keys.push('prop:' + fShot.id + ':' + fShot.propOverlays[0]); }
const anyW = [...m.world.entries.keys()][0];
if (anyW) keys.push('w:' + anyW);
for (const k of keys) {
  const i = m.inspect(k);
  ok(i.kind !== '?' && i.title, 'inspect ' + k + ' -> ' + i.kind);
}
ok(m.inspect('nope:x').kind === '?', 'unknown key inspects as ?');
ok(frameOfKey(m, 'hs:explore-study:look-photo')?.id === 'explore-study', 'frameOfKey of a hotspot is its frame');
const firstLeaf = (n: TreeNode): TreeNode => (n.children?.length ? firstLeaf(n.children[0]!) : n);
const leaf = firstLeaf(m.caseTree[0]!);
ok(pathTo(m.caseTree, leaf.key).at(-1) === leaf.key, 'pathTo reaches a tree leaf');
ok(m.caseTree.length > 0 && !m.caseTree.some((n) => n.key.startsWith('w:')), 'Flow tree is the case only (world is its own tab)');
ok(m.worldTree.length > 0, 'world tree');
ok(m.floors.length === 2 && m.cameras(1).length > 0, 'two floor plans with cameras');

if (failed) { console.error(failed + ' flowEditor checks failed'); process.exitCode = 1; } else console.log('flowEditor: all checks passed');
