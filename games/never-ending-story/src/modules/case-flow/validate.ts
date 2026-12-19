import { hasFile, hasId, kindOf, viewFile, type WorldIndex } from '../world/index.ts';
import { CASE_SCHEMAS, ACTION_TYPES, TIME_SLOTS, HOTSPOT_KINDS, LONG_LINE_CHARS, SCENE_KINDS, STEP_KINDS, type CaseDoc, type Issue, type Line, type Page } from './schema.ts';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const ID = /^[a-z0-9][a-z0-9._-]*$/i;

/**
 * YAML-LD: the document carries one top-level "@context" (quoted, because "@" starts a reserved YAML indicator).
 * Only its presence and shape are checked; the context itself is metadata for linked data and is ignored by validation and later compilation.
 */
function checkContext(doc: Obj, err: (path: string, message: string) => void): void {
  const ctx = doc['@context'];
  if (ctx == null) { err('"@context"', 'missing top-level "@context" (YAML-LD)'); return; }
  const parts: unknown[] = Array.isArray(ctx) ? ctx : [ctx];
  if (!parts.every((p) => isObj(p) || typeof p === 'string')) { err('"@context"', '"@context" must be a mapping, a context file reference or a list of those'); return; }
  // A reference to a shared context file (../world/context.yaml) supplies @vocab, id and kind; only a self-contained context must declare them.
  if (parts.some((p) => typeof p === 'string')) return;
  const merged = Object.assign({}, ...(parts as Obj[])) as Obj;
  if (typeof merged['@vocab'] !== 'string') err('"@context"."@vocab"', 'missing "@vocab"');
  if (merged.id !== '@id') err('"@context".id', '"id" must be declared as "@id"');
}
/**
 * Validate a parsed case document. Never throws: returns every problem found.
 * errors = the document cannot be trusted; warnings = design smells (long lines, orphan nodes).
 */
export function validateCase(doc: unknown, world?: WorldIndex): Issue[] {
  const out: Issue[] = [];
  const err = (path: string, message: string) => out.push({ level: 'error', path, message });
  const warn = (path: string, message: string) => out.push({ level: 'warning', path, message });

  if (!isObj(doc)) { err('', 'document must be a mapping'); return out; }
  checkContext(doc, err);
  if (!(CASE_SCHEMAS as readonly unknown[]).includes(doc.schema)) err('schema', 'expected one of ' + CASE_SCHEMAS.join(', '));
  const v2 = doc.schema === 'nes-case/0.2';
  if (!isObj(doc.case) || !isStr(doc.case.id)) err('case.id', 'missing case id');
  else checkText(doc.case.title, 'case.title');

  const list = (key: string, required = false): Obj[] => {
    const v = doc[key];
    if (v == null) { if (required) err(key, 'missing'); return []; }
    if (!Array.isArray(v)) { err(key, 'must be a list'); return []; }
    return v.filter((x, i) => { if (!isObj(x)) { err(`${key}[${i}]`, 'must be a mapping'); return false; } return true; }) as Obj[];
  };
  function checkText(v: unknown, path: string, needEn = false): void {
    if (!isObj(v) || !isStr(v.th)) { err(path, 'text must be { th, en } with a non-empty th'); return; }
    if (v.en !== undefined && typeof v.en !== 'string') err(path + '.en', 'en must be a string');
    if (needEn && !isStr(v.en)) warn(path, 'no English text');
  }
  const ids = (items: Obj[], key: string, idKey = 'id'): Set<string> => {
    const seen = new Set<string>();
    items.forEach((it, i) => {
      const id = it[idKey] ?? it.slug ?? it.id;
      if (!isStr(id)) { err(`${key}[${i}]`, 'missing id'); return; }
      if (!ID.test(id) && idKey === 'id') warn(`${key}.${id}`, 'id is not a plain slug');
      if (seen.has(id)) err(`${key}.${id}`, 'duplicate id');
      seen.add(id);
    });
    return seen;
  };

  const characters = list('characters');
  const questions = list('questions');
  const flags = list('flags');
  const clues = list('clues');
  const minigames = list('minigames');
  const rooms = list('rooms', true);
  const steps = list('steps', true);
  const edges = list('edges', true);

  const charIds = ids(characters, 'characters');
  ids(questions, 'questions');
  const flagIds = ids(flags, 'flags');
  const clueIds = ids(clues, 'clues');
  const mgIds = ids(minigames, 'minigames');
  const roomIds = ids(rooms, 'rooms');
  const stepIds = ids(steps, 'steps');

  const scenes = list('scenes');
  const chapters = list('chapters');
  const sceneIds = ids(scenes, 'scenes');
  // hotspots belong to the frame that shows them (a scene, a step or a page), never to a room
  // 0.2 sections, filled in below; declared here so hotspot actions can refer to dialogues and minigames
  const dialogues = list('dialogues');
  const dialogueIds = ids(dialogues, 'dialogues');
  const sceneIdsEarly = new Set(list('scenes').map((x) => String(x.id)));
  const checkAction = (a: unknown, at: string): void => {
    if (a == null || !v2) return;
    if (!isObj(a)) { err(at, 'action must be a mapping'); return; }
    if (!(ACTION_TYPES as readonly unknown[]).includes(a.type)) { err(at + '.type', 'action type must be one of ' + ACTION_TYPES.join(', ')); return; }
    if (a.type === 'go' && a.scene !== undefined && (!isStr(a.scene) || !sceneIdsEarly.has(a.scene))) err(at + '.scene', 'go leads to unknown scene "' + String(a.scene) + '"');
    if (a.type === 'dialogue' && (!isStr(a.dialogue) || !dialogueIds.has(a.dialogue))) err(at + '.dialogue', 'unknown dialogue "' + String(a.dialogue) + '"');
    if (a.type === 'minigame' && (!isStr(a.minigame) || !mgIds.has(a.minigame))) err(at + '.minigame', 'unknown minigame "' + String(a.minigame) + '"');
    if (a.type === 'evidence' && (!isStr(a.evidence) || !clueIds.has(a.evidence))) err(at + '.evidence', 'unknown clue "' + String(a.evidence) + '"');
    if (a.type === 'open-event' && !isStr(a.event)) err(at + '.event', 'open-event needs an event id');
  };
  const checkHotspots = (v: unknown, at: string): void => {
    if (v == null) return;
    if (!Array.isArray(v)) { err(at + '.hotspots', 'must be a list'); return; }
    const hs = new Set<string>();
    (v as unknown[]).forEach((h, i) => {
      if (!isObj(h)) { err(at + '.hotspots[' + i + ']', 'must be a mapping'); return; }
      const hp = at + '.hotspots.' + String(h.id ?? i);
      if (!isStr(h.id)) err(hp, 'missing id');
      else if (hs.has(h.id)) err(hp, 'duplicate hotspot id in this frame');
      else hs.add(h.id);
      if (!(HOTSPOT_KINDS as readonly unknown[]).includes(h.kind)) err(hp + '.kind', 'kind must be one of ' + HOTSPOT_KINDS.join(', '));
      for (const ax of ['x', 'y'] as const) {
        const n = h[ax];
        if (typeof n !== 'number' || n < 0 || n > 100) err(hp + '.' + ax, 'must be a percent between 0 and 100');
      }
      if (h.kind === 'door' && (!isStr(h.to) || !roomIds.has(h.to))) err(hp + '.to', 'door leads to unknown room "' + String(h.to) + '"');
      if (v2) {
        if (h.when !== undefined && h.when !== 'always' && !(TIME_SLOTS as readonly unknown[]).includes(h.when)) err(hp + '.when', 'when must be always, ' + TIME_SLOTS.join(', '));
        if (h.doneEvidence != null && (!isStr(h.doneEvidence) || !clueIds.has(h.doneEvidence))) err(hp + '.doneEvidence', 'unknown clue "' + String(h.doneEvidence) + '"');
        if (h.toEvent !== undefined && !isStr(h.toEvent)) err(hp + '.toEvent', 'toEvent must be an event id');
        checkAction(h.action, hp + '.action');
      }
    });
  };

  // rooms: links to the world library, no picture and no hotspots of their own
  rooms.forEach((r) => {
    const rp = 'rooms.' + String(r.id);
    if (r.place !== undefined) {
      if (!world) warn(rp + '.place', 'world library not loaded: place and view are not checked');
      for (const k of ['title', 'floor', 'image', 'map'] as const) if (r[k] !== undefined) err(rp + '.' + k, k + ' comes from the world library (place ' + String(r.place) + '); remove it from the case');
    } else checkText(r.title, rp + '.title');
    if (r.hotspots !== undefined) err(rp + '.hotspots', 'hotspots belong to a scene, step or page (the frame whose picture shows them), not to a room');
    if (r.view !== undefined) err(rp + '.view', 'a room has no picture; the picture of its free-roam screen is scenes[].view');
  });
  // scenes: free-roam screens, one picture each
  // 0.1: one scene per room. 0.2: a room may have several frames, one per (screen, time slot, floor).
  const roomOfScene = new Map<string, string>();
  const roomsWithScene = new Set<string>();
  scenes.forEach((sc) => {
    const at = 'scenes.' + String(sc.id);
    if (!(SCENE_KINDS as readonly unknown[]).includes(sc.kind)) err(at + '.kind', 'kind must be one of ' + SCENE_KINDS.join(', '));
    if (!isStr(sc.room) || !roomIds.has(sc.room)) err(at + '.room', 'unknown room "' + String(sc.room) + '"');
    else {
      roomsWithScene.add(sc.room);
      const key = v2 ? [sc.room, isStr(sc.screen) ? sc.screen : '', isStr(sc.time) ? sc.time : '', sc.floor ?? ''].join('|') : sc.room;
      if (roomOfScene.has(key)) err(at + '.room', v2 ? 'room ' + sc.room + ' already has scene ' + roomOfScene.get(key) + ' for the same screen, time slot and floor' : 'room ' + sc.room + ' already has scene ' + roomOfScene.get(sc.room));
      else roomOfScene.set(key, String(sc.id));
    }
    if (sc.time !== undefined && !(TIME_SLOTS as readonly unknown[]).includes(sc.time)) err(at + '.time', 'time must be one of ' + TIME_SLOTS.join(', '));
    if (sc.time !== undefined && !v2) err(at + '.time', 'time needs schema nes-case/0.2');
    if (sc.title !== undefined) checkText(sc.title, at + '.title');
    const room = rooms.find((r) => r.id === sc.room);
    if (!isStr(sc.view)) err(at + '.view', 'missing view (the picture of this scene)');
    else if (room && isStr(room.place) && !sc.view.startsWith(room.place + '/')) {
      // 0.2: a close-up frame may use a character portrait or prop picture from the world library
      const k = world && hasId(world, sc.view) ? kindOf(world, sc.view) : undefined;
      if (!(v2 && k === 'view' && /^(character|prop)\//.test(sc.view))) err(at + '.view', 'view ' + sc.view + ' does not belong to the room place ' + String(room.place));
    }
    checkHotspots(sc.hotspots, at);
  });
  rooms.forEach((r) => { if (!r.locked && isStr(r.id) && !roomsWithScene.has(r.id) && scenes.length) warn('rooms.' + r.id, 'room has no explore scene and is not locked: a door to it shows nothing'); });

  // reference helpers
  const ref = (v: unknown, set: Set<string>, path: string, what: string) => { if (!isStr(v) || !set.has(v)) err(path, `unknown ${what} "${String(v)}"`); };
  /** "clue:E30" / "item:x" / "library:x" style tokens in gives/requires/produces. */
  const token = (v: unknown, path: string) => {
    if (!isStr(v)) { err(path, 'must be a string'); return; }
    const m = /^clue:(\S+)/.exec(v);
    if (m && !clueIds.has(m[1]!)) err(path, `unknown clue "${m[1]}"`);
  };
  const lines = (ls: unknown, path: string) => {
    if (ls == null) return;
    if (!Array.isArray(ls)) { err(path, 'lines must be a list'); return; }
    ls.forEach((l, i) => {
      const lp = `${path}[${i}]`;
      if (!isObj(l)) { err(lp, 'line must be a mapping'); return; }
      const line = l as unknown as Line;
      if (characters.length && (!isStr(line.who) || !charIds.has(line.who))) err(lp + '.who', `unknown speaker "${String(line.who)}"`);
      checkText(line.text, lp + '.text');
      if (isObj(line.text) && isStr(line.text.th) && line.text.th.length > LONG_LINE_CHARS) warn(lp, `line is long (${line.text.th.length} chars > ${LONG_LINE_CHARS})`);
    });
  };

  steps.forEach((s) => {
    const sp = `steps.${String(s.id)}`;
    checkText(s.title, sp + '.title');
    if (!(STEP_KINDS as readonly unknown[]).includes(s.kind)) err(sp + '.kind', `kind must be one of ${STEP_KINDS.join(', ')}`);
    if (s.room !== null && s.room !== undefined && (!isStr(s.room) || !roomIds.has(s.room))) err(sp + '.room', `unknown room "${String(s.room)}"`);
    lines(s.lines, sp + '.lines');
    checkHotspots(s.hotspots, sp);
    if (s.pages !== undefined) {
      if (!Array.isArray(s.pages)) err(sp + '.pages', 'must be a list');
      else (s.pages as unknown as Page[]).forEach((p, i) => {
        const pp = `${sp}.pages[${i}]`;
        if (!isObj(p)) { err(pp, 'page must be a mapping'); return; }
        if (!isStr(p.id)) err(pp, 'missing page id');
        lines(p.lines, pp + '.lines');
        checkHotspots(p.hotspots, sp + '.pages.' + String(p.id));
        if (p.room !== undefined && (!isStr(p.room) || !roomIds.has(p.room))) err(pp + '.room', `unknown room "${p.room}"`);
        if (p.toRoom !== undefined && (!isStr(p.toRoom) || !roomIds.has(p.toRoom))) err(pp + '.toRoom', `unknown room "${p.toRoom}"`);
      });
    }
    if (s.kind === 'minigame') {
      if (!isStr(s.minigame) || !mgIds.has(s.minigame)) err(sp + '.minigame', `unknown minigame "${String(s.minigame)}"`);
      if (s.onFailBack !== undefined) ref(s.onFailBack, stepIds, sp + '.onFailBack', 'step');
    } else if (s.minigame !== undefined) warn(sp, 'minigame set on a step that is not kind minigame');
    for (const k of ['gives', 'requires'] as const) {
      const v = s[k];
      if (v === undefined) continue;
      if (!Array.isArray(v)) err(`${sp}.${k}`, 'must be a list');
      else v.forEach((t, i) => token(t, `${sp}.${k}[${i}]`));
    }
  });

  minigames.forEach((m) => {
    const mp = `minigames.${String(m.id)}`;
    if (!isStr(m.module)) err(mp + '.module', 'missing module id');
    if (m.playedAtStep !== undefined) ref(m.playedAtStep, stepIds, mp + '.playedAtStep', 'step');
    if (Array.isArray(m.produces)) m.produces.forEach((t, i) => token(t, `${mp}.produces[${i}]`));
  });
  clues.forEach((c) => { if (c.foundAt !== undefined) ref(c.foundAt, stepIds, `clues.${String(c.id)}.foundAt`, 'step'); });
  flags.forEach((f) => {
    if (typeof f.set === 'string') {
      const step = f.set.split('/')[0]!;
      if (!stepIds.has(step)) err(`flags.${String(f.id)}.set`, `unknown step "${step}"`);
    }
  });
  questions.forEach((q) => {
    const qp = `questions.${String(q.id)}`;
    checkText(q.prompt, qp + '.prompt');
    if (q.revealedBy !== undefined) ref(q.revealedBy, stepIds, qp + '.revealedBy', 'step');
    if (q.reveals !== undefined) ref(q.reveals, stepIds, qp + '.reveals', 'step');
    if (Array.isArray(q.solvedBy)) q.solvedBy.forEach((s, i) => ref(s, stepIds, `${qp}.solvedBy[${i}]`, 'step'));
  });

  // edges
  const outAdj = new Map<string, string[]>();
  const inDeg = new Map<string, number>();
  edges.forEach((e, i) => {
    const ep = `edges[${i}]`;
    if (!isStr(e.from) || !stepIds.has(e.from)) err(ep + '.from', `unknown step "${String(e.from)}"`);
    if (!isStr(e.to) || !stepIds.has(e.to)) err(ep + '.to', `unknown step "${String(e.to)}"`);
    if (!isStr(e.when)) warn(ep + '.when', 'edge has no condition');
    if (isStr(e.from) && isStr(e.to)) {
      outAdj.set(e.from, [...(outAdj.get(e.from) ?? []), e.to]);
      if (e.from !== e.to) inDeg.set(e.to, (inDeg.get(e.to) ?? 0) + 1);
    }
  });

  // reachability from the first step
  if (steps.length) {
    const start = String(steps[0]!.id);
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length) for (const n of outAdj.get(queue.shift()!) ?? []) if (!seen.has(n)) { seen.add(n); queue.push(n); }
    for (const s of steps) if (!seen.has(String(s.id))) warn(`steps.${String(s.id)}`, 'not reachable from the first step');
    const ends = steps.filter((s) => s.kind === 'end');
    if (!ends.length) warn('steps', 'no step of kind "end"');
    for (const s of steps) if (s.kind !== 'end' && !(outAdj.get(String(s.id)) ?? []).length) warn(`steps.${String(s.id)}`, 'dead end: no outgoing edge');
  }

  // scene ids must not collide with step ids (both are frames of the flow canvas)
  for (const id of sceneIds) if (stepIds.has(id)) err('scenes.' + id, 'id is also a step id');
  // chapters: every step in exactly one chapter
  if (chapters.length) {
    ids(chapters, 'chapters');
    const placed = new Map<string, string>();
    chapters.forEach((c) => {
      const cp = 'chapters.' + String(c.id);
      checkText(c.title, cp + '.title');
      if (!Array.isArray(c.steps) || !c.steps.length) { err(cp + '.steps', 'must be a non-empty list of step ids'); return; }
      (c.steps as unknown[]).forEach((st, i) => {
        if (!isStr(st) || !stepIds.has(st)) { err(cp + '.steps[' + i + ']', 'unknown step "' + String(st) + '"'); return; }
        if (placed.has(st)) err(cp + '.steps[' + i + ']', 'step "' + st + '" is already in chapter ' + placed.get(st));
        else placed.set(st, String(c.id));
      });
    });
    for (const st of stepIds) if (!placed.has(st)) err('chapters', 'step "' + st + '" is in no chapter');
    const order = steps.map((x) => String(x.id)).filter((x) => placed.has(x));
    const chOrder = chapters.flatMap((c) => (Array.isArray(c.steps) ? (c.steps as unknown[]).map(String) : [])).filter((x) => placed.has(x));
    if (order.join() !== chOrder.join()) warn('chapters', 'chapters do not list the steps in the order of steps[]');
  } else if (steps.length) warn('chapters', 'no chapters: the flow editor shows every step in one section');

  // 0.2: dialogues, goals, time slots
  dialogues.forEach((dl) => {
    const dp = 'dialogues.' + String(dl.id);
    if (characters.length && (!isStr(dl.who) || !charIds.has(dl.who))) err(dp + '.who', 'unknown speaker "' + String(dl.who) + '"');
    checkText(dl.text, dp + '.text');
    if (dl.choices !== undefined) {
      if (!Array.isArray(dl.choices)) err(dp + '.choices', 'must be a list');
      else (dl.choices as unknown[]).forEach((c, i) => {
        if (!isObj(c)) { err(dp + '.choices[' + i + ']', 'must be a mapping'); return; }
        const cp = dp + '.choices.' + String(c.id ?? i);
        checkText(c.label, cp + '.label');
        if (c.next !== undefined) ref(c.next, dialogueIds, cp + '.next', 'dialogue');
        checkAction(c.action, cp + '.action');
      });
    }
  });
  scenes.forEach((sc) => { for (const k of ['enter', 'enterWhenSolved'] as const) if (sc[k] !== undefined) ref(sc[k], dialogueIds, 'scenes.' + String(sc.id) + '.' + k, 'dialogue'); });
  const goals = list('goals');
  ids(goals, 'goals');
  goals.forEach((g) => {
    const gp = 'goals.' + String(g.id);
    checkText(g.title, gp + '.title');
    if (Array.isArray(g.doneWhen)) g.doneWhen.forEach((t, i) => token(t, gp + '.doneWhen[' + i + ']'));
  });
  const slots = list('timeSlots');
  ids(slots, 'timeSlots');
  slots.forEach((t) => {
    const tp = 'timeSlots.' + String(t.id);
    if (!(TIME_SLOTS as readonly unknown[]).includes(t.id)) err(tp, 'time slot must be one of ' + TIME_SLOTS.join(', '));
    checkText(t.title, tp + '.title');
    if (Array.isArray(t.unlockBy)) t.unlockBy.forEach((c, i) => token(c, tp + '.unlockBy[' + i + ']'));
  });

  // deduction and twist
  if (isObj(doc.deduction)) {
    const d = doc.deduction;
    if (Array.isArray(d.unlockWhen)) d.unlockWhen.forEach((f, i) => { if (!isStr(f) || !flagIds.has(f)) err(`deduction.unlockWhen[${i}]`, `unknown flag "${String(f)}"`); });
    if (Array.isArray(d.digits)) d.digits.forEach((g, i) => { if (isObj(g)) token(g.from, `deduction.digits[${i}].from`); });
    if (isObj(d.onSolve) && d.onSolve.goto !== undefined) ref(d.onSolve.goto, stepIds, 'deduction.onSolve.goto', 'step');
  }
  if (isObj(doc.twist)) {
    for (const k of ['setup', 'reveal'] as const) if (doc.twist[k] !== undefined) ref(doc.twist[k], stepIds, 'twist.' + k, 'step');
  }
  // references into the world library (character, place, view, prop) and pictures that the library does not know
  if (world) {
    const want: Record<string, string[]> = { place: ['house', 'room'], view: ['view', 'illustration'], prop: ['prop'], shot: ['shot'] };
    const walk = (v: unknown, path: string, key: string): void => {
      if (Array.isArray(v)) { v.forEach((x, i) => walk(x, path + '[' + i + ']', key)); return; }
      if (isObj(v)) { for (const [k, x] of Object.entries(v)) walk(x, path ? path + '.' + k : k, k); return; }
      if (typeof v !== 'string') return;
      const kinds = key === 'ref' && path.startsWith('characters[') ? ['character'] : want[key];
      if (!kinds) return;
      if (!hasId(world, v)) err(path, 'unknown world entity "' + v + '"');
      else if (!kinds.includes(kindOf(world, v) ?? '')) err(path, '"' + v + '" is a ' + String(kindOf(world, v)) + ', expected ' + kinds.join(' or '));
    };
    for (const key of ['characters', 'rooms', 'scenes', 'items', 'steps', 'case'] as const) walk(doc[key], key, key);
    scenes.forEach((sc) => { if (isStr(sc.view) && hasId(world, sc.view) && viewFile(world, sc.view) === null) warn('scenes.' + String(sc.id), 'view has no picture file'); });
    const imgs = new Set<string>();
    const pick = (v: unknown, key = ''): void => { if (Array.isArray(v)) v.forEach((x) => pick(x, key)); else if (isObj(v)) for (const [k, x] of Object.entries(v)) pick(x, k); else if (key === 'image' && typeof v === 'string' && !v.startsWith('dynamic:')) imgs.add(v); };
    pick(doc.steps);
    for (const n of imgs) if (!hasFile(world, 'public/img/case02/' + n) && !hasFile(world, 'public/img/' + n)) warn('steps', 'image "' + n + '" is not catalogued in the world library');
  }
  return out;
}

export const hasErrors = (issues: Issue[]): boolean => issues.some((i) => i.level === 'error');
export type { CaseDoc };

/** Validate a nes-minigame/0.1 document (inputs/outputs stub). Never throws. */
export function validateMinigame(doc: unknown): Issue[] {
  const out: Issue[] = [];
  const err = (path: string, message: string) => out.push({ level: 'error', path, message });
  if (!isObj(doc)) { err('', 'document must be a mapping'); return out; }
  checkContext(doc, err);
  if (doc.schema !== 'nes-minigame/0.1') err('schema', 'expected "nes-minigame/0.1"');
  for (const k of ['id', 'module']) if (!isStr(doc[k])) err(k, 'missing');
  if (!isObj(doc.inputs)) err('inputs', 'missing inputs mapping');
  if (!isObj(doc.outputs)) err('outputs', 'missing outputs mapping');
  return out;
}
