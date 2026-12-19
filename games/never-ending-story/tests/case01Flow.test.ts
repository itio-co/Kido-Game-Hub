// nes-case01-flow: src/modules/event-01/case01.yaml (nes-case/0.2, the Case 01 source of truth going forward) must match the
// runtime data the game still plays, public/data/case-flow.json: scenes, hotspots, evidence, minigames, dialogues, goals, time slots and comics.
import { parseYaml } from '../src/modules/case-flow/yaml.ts';
import { validateCase, hasErrors } from '../src/modules/case-flow/validate.ts';
import { loadWorld, indexWorld } from '../src/modules/world/index.ts';

declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): string; readdirSync(p: URL): string[] } };
const fs = process.getBuiltinModule('node:fs');
let failed = 0;
function ok(cond: unknown, msg: string) { if (!cond) { failed++; console.error('FAIL', msg); } }
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

type Any = Record<string, any>;
const flow = JSON.parse(fs.readFileSync(new URL('../public/data/case-flow.json', import.meta.url), 'utf8')) as Any;
const doc = parseYaml(fs.readFileSync(new URL('../src/modules/event-01/case01.yaml', import.meta.url), 'utf8')) as Any;
const WORLD = new URL('../src/modules/world/', import.meta.url);
const world = indexWorld(loadWorld({ list: (d) => fs.readdirSync(new URL(d + '/', WORLD)), read: (p) => fs.readFileSync(new URL(p, WORLD), 'utf8') }, parseYaml));
const thL = JSON.parse(fs.readFileSync(new URL('../src/locales/th.json', import.meta.url), 'utf8')) as Record<string, string>;
const enL = JSON.parse(fs.readFileSync(new URL('../src/locales/en.json', import.meta.url), 'utf8')) as Record<string, string>;
const loc = (s: string | undefined, en?: string) => (s !== undefined && s in thL ? { th: thL[s], en: enL[s] } : en !== undefined ? { th: s, en } : { th: s });
const txt = (t: Any | undefined) => (t ? (t.en !== undefined ? { th: t.th, en: t.en } : { th: t.th }) : undefined);

const issues = validateCase(doc, world);
ok(doc.schema === 'nes-case/0.2', 'case01.yaml uses nes-case/0.2');
ok(doc.case.id === 'case-01' && doc.case.event === 'event-01', 'case01.yaml is case-01 / event-01');
ok(!hasErrors(issues), 'case01.yaml has no validation errors: ' + JSON.stringify(issues.filter((i) => i.level === 'error')));

// scenes: every case-flow scene is covered; time-slot rooms get one frame per slot, the house map one per floor
const SLOT_ROOMS = ['living-room', 'kitchen'];
const expectedIds: string[] = [];
for (const s of flow.scenes) {
  if (s.screen === 'house-map') expectedIds.push('house-map-1f', 'house-map-2f');
  else if (SLOT_ROOMS.includes(s.screen)) for (const t of ['now', 'afternoon', 'yesterday']) expectedIds.push((s.screen === 'living-room' ? 'living' : 'kitchen') + '-' + t);
  else expectedIds.push(s.screen);
}
ok(same(doc.scenes.map((s: Any) => s.id), expectedIds), 'scene frames ' + JSON.stringify(doc.scenes.map((s: Any) => s.id)) + ' = ' + JSON.stringify(expectedIds));
const covered = new Set(doc.scenes.map((s: Any) => s.source));
ok(flow.scenes.every((s: Any) => covered.has(s.slug)) && doc.scenes.every((s: Any) => flow.scenes.some((f: Any) => f.slug === s.source)), 'every case-flow scene is in case01.yaml and every frame comes from one');

// pictures: the frame picture is the case-flow image of that screen and time slot
const fileOfView = (id: string): string | null => { const e = world.entries.get(id); const f = e?.node.assets?.find((a: Any) => a.file)?.file; return f ? String(f).split('/').pop()! : null; };
for (const sc of doc.scenes) {
  const src = flow.scenes.find((s: Any) => s.slug === sc.source);
  const want = sc.floor === 2 ? 'house-map-2f.jpg' : sc.time && src.images ? src.images[sc.time] : src.image;
  ok(fileOfView(sc.view) === want, 'scene ' + sc.id + ' view ' + sc.view + ' -> ' + fileOfView(sc.view) + ', case-flow shows ' + want);
}

// hotspots: same ids, positions, time slot, done evidence, flags and action type, per frame
const slugTail = (s: string) => s.split('/').pop();
let spotCount = 0;
for (const sc of doc.scenes) {
  const src = flow.scenes.find((s: Any) => s.slug === sc.source);
  const want = src.spots.filter((sp: Any) => (!sc.floor || sp.floor === sc.floor) && (!sc.time || sp.when === 'always' || sp.when === sc.time));
  ok(same((sc.hotspots ?? []).map((h: Any) => h.source), want.map((sp: Any) => sp.slug)), 'scene ' + sc.id + ' hotspots match case-flow (' + want.length + ')');
  for (const h of sc.hotspots ?? []) {
    const sp = src.spots.find((x: Any) => x.slug === h.source);
    if (!sp) continue;
    spotCount++;
    ok(h.id === slugTail(sp.slug), 'hotspot id ' + h.id);
    ok(h.x === sp.x && h.y === sp.y, 'hotspot ' + sc.id + '/' + h.id + ' position ' + h.x + ',' + h.y + ' = ' + sp.x + ',' + sp.y);
    ok((h.when ?? 'always') === sp.when, 'hotspot ' + sc.id + '/' + h.id + ' when');
    ok((h.doneEvidence ?? null) === (sp.doneEvidence ?? null), 'hotspot ' + sc.id + '/' + h.id + ' doneEvidence');
    ok((h.flag ?? null) === (sp.flag ?? null) && (h.unlessFlag ?? null) === (sp.unlessFlag ?? null), 'hotspot ' + sc.id + '/' + h.id + ' flags');
    ok(same(txt(h.label), loc(sp.title, sp.titleEn)), 'hotspot ' + sc.id + '/' + h.id + ' label');
    ok(h.action?.type === sp.action.type, 'hotspot ' + sc.id + '/' + h.id + ' action ' + h.action?.type + ' = ' + sp.action.type);
    if (sp.action.type === 'evidence') ok(h.action.evidence === sp.action.evidence, 'hotspot ' + h.id + ' evidence');
    if (sp.action.type === 'minigame') ok(h.action.minigame === sp.action.screen, 'hotspot ' + h.id + ' minigame');
    if (sp.action.type === 'open-event') ok(h.toEvent === sp.action.eventId && h.action.event === sp.action.eventId, 'hotspot ' + h.id + ' links to ' + sp.action.eventId);
    if (sp.action.type === 'go') ok(doc.scenes.some((x: Any) => x.id === h.action.scene && x.screen === sp.action.screen), 'hotspot ' + sc.id + '/' + h.id + ' go -> ' + sp.action.screen);
  }
}
const allSpots = flow.scenes.reduce((n: number, s: Any) => n + s.spots.length, 0);
ok(spotCount >= allSpots, 'every case-flow hotspot appears (' + spotCount + ' placements for ' + allSpots + ' spots)');

// evidence
ok(same(doc.clues.map((c: Any) => c.id), flow.evidence.map((e: Any) => e.code)), 'clues = evidence codes ' + JSON.stringify(flow.evidence.map((e: Any) => e.code)));
for (const e of flow.evidence) { const c = doc.clues.find((x: Any) => x.id === e.code); ok(c && same(txt(c.title), loc(e.title, e.titleEn)), 'clue ' + e.code + ' title'); }

// minigames: the 3 Case 01 games, each a minigame step
ok(same(doc.minigames.map((m: Any) => m.id), flow.games.map((g: Any) => g.game)), 'minigames = case-flow games');
for (const g of flow.games) ok(doc.steps.some((s: Any) => s.kind === 'minigame' && s.minigame === g.game), 'minigame step for ' + g.game);
const jig = doc.minigames.find((m: Any) => m.id === 'jigsaw');
ok(same(jig?.produces, ['clue:' + flow.games.find((g: Any) => g.game === 'jigsaw').unlocksHouseMap]), 'jigsaw produces the house-map unlock evidence');

// dialogues
ok(same(doc.dialogues.map((x: Any) => x.source), flow.dialogues.map((x: Any) => x.slug)), 'dialogues match case-flow');
for (const g of flow.dialogues) {
  const x = doc.dialogues.find((y: Any) => y.source === g.slug);
  if (!x) continue;
  ok(same(txt(x.text), loc(g.text, g.textEn)), 'dialogue ' + x.id + ' text');
  ok(same(x.choices.map((c: Any) => c.id), g.choices.map((c: Any) => slugTail(c.slug))), 'dialogue ' + x.id + ' choices');
}

// goals, time slots, questions
ok(same(doc.goals.map((g: Any) => g.id), flow.goals.map((g: Any) => g.code)), 'goals match case-flow');
ok(same(doc.timeSlots.map((t: Any) => t.id), flow.slots.map((t: Any) => t.slot)), 'time slots match case-flow');
ok(doc.calendarTravel === flow.calendarTravel, 'calendarTravel matches');
ok(same(doc.questions.map((q: Any) => q.source), flow.questions.map((q: Any) => q.slug)), 'questions match case-flow');

// comics: opening 3 pages, ending 5 pages
const opening = doc.steps.find((s: Any) => s.id === 'opening');
const ending = doc.steps.find((s: Any) => s.id === 'ending');
ok(same(opening.pages.map((p: Any) => p.image), flow.pages.filter((p: Any) => p.eventId === 'case-01').map((p: Any) => p.image)), 'opening comic pages');
ok(same(ending.pages.map((p: Any) => p.image), flow.pages.filter((p: Any) => p.eventId === 'case-01-ending').map((p: Any) => p.image)), 'ending comic pages');
for (const p of [...opening.pages, ...ending.pages]) {
  const src = flow.pages.find((x: Any) => x.slug === p.source);
  ok(src && same(txt(p.caption), loc(src.caption, src.captionEn)), 'comic page ' + p.id + ' caption');
  ok(src && same(p.lines.map((l: Any) => txt(l.text)), src.lines.map((l: Any) => loc(l.text, l.textEn))), 'comic page ' + p.id + ' lines');
}

if (failed) { console.error(failed + ' failure(s)'); process.exitCode = 1; } else console.log('case01Flow: case01.yaml matches public/data/case-flow.json');
