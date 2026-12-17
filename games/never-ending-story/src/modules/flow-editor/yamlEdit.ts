/**
 * flow-editor field mode (nes-case01-flow): edit case01.yaml through form fields without losing the file's comments,
 * key order or quoting. Field edits change the parsed YAML Document (eemeli/yaml) in place and serialize it back, so the
 * text mode and the field mode always produce the same file. Pure: no DOM.
 * Round trip: an unedited case01.yaml / case02.yaml serializes back byte-for-byte (tests/flowEditorFields.test.ts).
 */
import { parseDocument, isMap, isSeq, isScalar, type Document, type YAMLSeq } from 'yaml';

export type YPath = (string | number)[];
export type YDoc = Document.Parsed;
/** What the field form may do to the document. */
export type FieldOps = { set(path: YPath, value: unknown): void; del(path: YPath): void; add(listPath: YPath, value: unknown): void; move(listPath: YPath, from: number, to: number): void };

/** Parse; errors are in doc.errors (the caller keeps the last good document). */
export function openDoc(text: string): YDoc {
  return parseDocument(text, { uniqueKeys: true });
}

/** Sequences under a key: indented ("key:\n  - a") or not ("key:\n- a"); keep the file's own style. */
const seqIndented = (src: string) => { const m = /^([ \t]*)[^\s#-][^\n]*:[ \t]*\n([ \t]*)- /m.exec(src); return m ? m[2]!.length > m[1]!.length : true; };

export function docText(doc: YDoc, source?: string): string {
  return doc.toString({ lineWidth: 0, indentSeq: source === undefined ? true : seqIndented(source) });
}

export function valueAt(doc: YDoc, path: YPath): unknown {
  const node = path.length ? doc.getIn(path, true) : doc.contents;
  return node && typeof (node as { toJSON?: unknown }).toJSON === 'function' ? (node as { toJSON(): unknown }).toJSON() : node;
}

/** Set a value. A scalar replacing a scalar keeps that node (its comment and quoting style). */
export function setAt(doc: YDoc, path: YPath, value: unknown): void {
  const node = doc.getIn(path, true);
  if (isScalar(node) && (value === null || typeof value !== 'object')) { node.value = value; return; }
  doc.setIn(path, isScalar(value) ? value : doc.createNode(value));
}

export function deleteAt(doc: YDoc, path: YPath): void {
  doc.deleteIn(path);
}

/** Append to a sequence (created when missing). */
export function addItem(doc: YDoc, listPath: YPath, value: unknown): void {
  const list = doc.getIn(listPath, true);
  if (isSeq(list)) list.items.push(doc.createNode(value));
  else doc.setIn(listPath, doc.createNode([value]));
}

export function moveItem(doc: YDoc, listPath: YPath, from: number, to: number): void {
  const list = doc.getIn(listPath, true) as YAMLSeq | undefined;
  if (!isSeq(list) || to < 0 || to >= list.items.length || from === to) return;
  const [it] = list.items.splice(from, 1);
  list.items.splice(to, 0, it);
}

/** An empty item shaped like an existing one (strings blank, numbers 0, lists empty), for "+ add". */
export function blankLike(v: unknown): unknown {
  if (Array.isArray(v)) return [];
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, blankLike(x)]));
  if (typeof v === 'number') return 0;
  if (typeof v === 'boolean') return false;
  return '';
}

type J = Record<string, unknown>;
const arr = (v: unknown): J[] => (Array.isArray(v) ? (v as J[]) : []);

/** The YAML path of what the editor selected (tree / canvas key), or null when it is derived (time arrows, minigame arrows). */
export function pathForKey(key: string, js: unknown): YPath | null {
  const d = (js ?? {}) as J;
  const scenes = arr(d.scenes), steps = arr(d.steps), chapters = arr(d.chapters), edges = arr(d.edges);
  const frame = (id: string): YPath | null => {
    const si = scenes.findIndex((s) => s.id === id);
    if (si >= 0) return ['scenes', si];
    const ti = steps.findIndex((s) => s.id === id);
    if (ti >= 0) return ['steps', ti];
    const slash = id.indexOf('/');
    if (slash > 0) {
      const st = steps.findIndex((s) => s.id === id.slice(0, slash));
      const pi = st >= 0 ? arr(steps[st]!.pages).findIndex((p) => p.id === id.slice(slash + 1)) : -1;
      if (pi >= 0) return ['steps', st, 'pages', pi];
    }
    return null;
  };
  const hotspot = (rest: string): YPath | null => {
    const c = rest.indexOf(':');
    if (c < 0) return null;
    const fp = frame(rest.slice(0, c));
    if (!fp || fp[0] !== 'scenes') return null;
    const hi = arr(scenes[fp[1] as number]!.hotspots).findIndex((h) => h.id === rest.slice(c + 1));
    return hi >= 0 ? [...fp, 'hotspots', hi] : null;
  };
  if (key === 'case') return [];
  if (key.startsWith('f:')) return frame(key.slice(2));
  if (key.startsWith('hs:')) return hotspot(key.slice(3));
  if (key.startsWith('sec:')) { const i = chapters.findIndex((c) => c.id === key.slice(4)); return i >= 0 ? ['chapters', i] : key === 'sec:scenes' ? ['scenes'] : null; }
  if (key.startsWith('e:edge:')) { const i = Number(key.slice(7)); return Number.isInteger(i) && edges[i] ? ['edges', i] : null; }
  if (/^e:(door|go|event):/.test(key)) return hotspot(key.replace(/^e:(door|go|event):/, ''));
  if (key.startsWith('e:page:')) return frame(key.slice(7));
  return null;
}

/** Indexes of the step-level arrows (edges[]) that leave a step: the "links between steps" of a step frame. */
export function edgesFrom(js: unknown, stepId: string): number[] {
  return arr((js as J | null)?.edges).flatMap((e, i) => (e.from === stepId ? [i] : []));
}

/** Suggestions for id-like fields, by key name (datalists in the field form). */
export function suggestions(js: unknown): Record<string, string[]> {
  const d = (js ?? {}) as J;
  const ids = (v: unknown) => arr(v).map((x) => String(x.id ?? '')).filter(Boolean);
  const frames = [...ids(d.steps), ...ids(d.scenes)];
  const rooms = ids(d.rooms), dialogues = ids(d.dialogues), clues = ids(d.clues), minigames = ids(d.minigames);
  const flags = new Set<string>();
  for (const s of arr(d.scenes)) for (const h of arr(s.hotspots)) for (const k of ['flag', 'unlessFlag']) if (typeof h[k] === 'string') flags.add(h[k] as string);
  const out: Record<string, string[]> = {
    from: frames, to: [...frames, ...rooms], scene: frames, enterWhenSolved: frames, onFailBack: frames, steps: frames,
    room: rooms, toRoom: rooms, dialogue: dialogues, enter: dialogues, evidence: clues, doneEvidence: clues, gives: clues, clue: clues,
    minigame: minigames, toEvent: ['case-02'], when: ['always', 'now', 'afternoon', 'yesterday'], time: ['now', 'afternoon', 'yesterday'],
    flag: [...flags], unlessFlag: [...flags],
    kind: ['door', 'object', 'clue', 'explore', 'dialogue', 'comic', 'inspect', 'input', 'minigame', 'walk', 'card', 'choice', 'end'],
    type: ['go', 'toast', 'locked', 'floor', 'evidence', 'dialogue', 'lines', 'inspect-note', 'clock', 'calendar', 'minigame', 'box-lock', 'home', 'take-poster', 'show-photo', 'ending-comic', 'egg-fan', 'open-event'],
  };
  for (const k of Object.keys(out)) out[k] = [...new Set(out[k])];
  return out;
}

export const isCollection = (v: unknown) => isMap(v) || isSeq(v);

/** World files: the path of the node whose id (or @id) is the given id, depth first; null when there is none. */
export function findIdPath(js: unknown, id: string, at: YPath = []): YPath | null {
  if (Array.isArray(js)) {
    for (let i = 0; i < js.length; i++) { const p = findIdPath(js[i], id, [...at, i]); if (p) return p; }
    return null;
  }
  if (js && typeof js === 'object') {
    const o = js as Record<string, unknown>;
    if (o.id === id || o['@id'] === id) return at;
    for (const [k, v] of Object.entries(o)) { if (v && typeof v === 'object') { const p = findIdPath(v, id, [...at, k]); if (p) return p; } }
  }
  return null;
}
