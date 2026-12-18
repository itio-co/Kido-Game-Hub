/**
 * flow-editor form schema (nes-case01-flow): a small JSON Form-style layer on top of the value-driven field form.
 * Each screen / file context (case, world, game, cutscene, app) has a root FieldSchema; schemaForPath() walks a YAML path
 * to the FieldSchema of the selected node. FieldEditor uses it for controls (textarea, number, checkbox, select / datalist),
 * labels and defaults. Anything the schema does not describe falls back to rendering from the YAML value itself, and
 * unknown keys stay editable through "+ ช่อง". Pure: no DOM, no YAML writes (yamlEdit.ts still owns the Document).
 */

export type ScreenContext = 'case' | 'world' | 'game' | 'cutscene' | 'app';
export const SCREEN_CONTEXTS: ScreenContext[] = ['case', 'world', 'game', 'cutscene', 'app'];

export type FieldType = 'string' | 'text' | 'number' | 'boolean' | 'enum' | 'object' | 'array';
export interface FieldSchema {
  type: FieldType;
  label?: string;
  default?: unknown;
  /** fixed choices: rendered as a <select> */
  enum?: string[];
  /** key into suggestions(js) (yamlEdit.ts): rendered as an input with a datalist */
  suggestKey?: string;
  properties?: Record<string, FieldSchema>;
  items?: FieldSchema;
  placeholder?: string;
}

/** Static choice lists that used to be written inline in yamlEdit.ts suggestions(). */
export const CASE_FRAME_KINDS = ['door', 'object', 'clue', 'explore', 'dialogue', 'comic', 'inspect', 'input', 'minigame', 'walk', 'card', 'choice', 'end'];
export const CASE_ACTION_TYPES = ['go', 'toast', 'locked', 'floor', 'evidence', 'dialogue', 'lines', 'inspect-note', 'clock', 'calendar', 'minigame', 'box-lock', 'home', 'take-poster', 'show-photo', 'ending-comic', 'egg-fan', 'open-event'];
export const CASE_WHEN = ['always', 'now', 'afternoon', 'yesterday'];
export const CASE_TIME = ['now', 'afternoon', 'yesterday'];
export const CASE_EVENTS = ['case-02'];
export const WORLD_KINDS = ['character', 'house', 'prop', 'shotset', 'style'];

const str = (label?: string, suggestKey?: string): FieldSchema => ({ type: 'string', ...(label ? { label } : {}), ...(suggestKey ? { suggestKey } : {}) });
const text = (label?: string): FieldSchema => ({ type: 'text', ...(label ? { label } : {}) });
const num = (label?: string): FieldSchema => ({ type: 'number', ...(label ? { label } : {}) });
const bool = (label?: string): FieldSchema => ({ type: 'boolean', ...(label ? { label } : {}) });
const en = (label: string | undefined, values: string[]): FieldSchema => ({ type: 'enum', ...(label ? { label } : {}), enum: values });
const arr = (items: FieldSchema, label?: string): FieldSchema => ({ type: 'array', items, ...(label ? { label } : {}), default: [] });
const obj = (properties: Record<string, FieldSchema>, label?: string): FieldSchema => ({ type: 'object', properties, ...(label ? { label } : {}) });
/** { th, en } localized text */
const loc = (label?: string): FieldSchema => obj({ th: text('ไทย'), en: text('English') }, label);
const strings = (label?: string): FieldSchema => arr(str(), label);
const id = str('id');

const hotspotAction = obj({
  type: { ...str('type', 'type'), enum: CASE_ACTION_TYPES }, scene: str('scene', 'scene'), dialogue: str('dialogue', 'dialogue'),
  evidence: str('evidence', 'evidence'), minigame: str('minigame', 'minigame'), floor: num('floor'), view: str('view'),
  overlay: str('overlay'), who: str('who'), whoLabel: loc('whoLabel'), text: loc('text'), front: loc('front'), lines: arr(loc(), 'lines'),
}, 'action');

const hotspot = obj({
  id, kind: { ...str('kind', 'kind'), enum: ['door', 'object', 'clue'] }, label: loc('label'), x: num('x'), y: num('y'),
  when: str('when', 'when'), to: str('to', 'to'), toEvent: str('toEvent', 'toEvent'), flag: str('flag', 'flag'),
  unlessFlag: str('unlessFlag', 'unlessFlag'), doneEvidence: str('doneEvidence', 'doneEvidence'), action: hotspotAction, source: str('source'),
}, 'hotspot');

const scene = obj({
  id, kind: { ...str('kind', 'kind'), enum: ['explore'] }, title: loc('title'), room: str('room', 'room'), screen: str('screen'),
  time: str('time', 'time'), floor: num('floor'), view: str('view'), shot: str('shot'), enter: str('enter', 'enter'),
  enterWhenSolved: str('enterWhenSolved', 'enterWhenSolved'), hotspots: arr(hotspot, 'hotspots'), source: str('source'),
}, 'scene');

const line = obj({ who: str('who'), text: loc('text') }, 'line');
const stepAction = obj({ label: loc('label') }, 'action');

const page = obj({
  id, kind: { ...str('kind', 'kind'), enum: ['choice', 'walk'] }, image: str('image'), shot: str('shot'), caption: loc('caption'),
  lines: arr(line, 'lines'), hud: loc('hud'), action: stepAction, room: str('room', 'room'), toRoom: str('toRoom', 'toRoom'),
  note: str('note'), source: str('source'),
  choice: obj({ default: str('default'), sets: str('sets'), options: strings('options'), labels: obj({ easy: loc('easy'), medium: loc('medium'), hard: loc('hard') }, 'labels') }, 'choice'),
}, 'page');

const step = obj({
  id, kind: { ...str('kind', 'kind'), enum: CASE_FRAME_KINDS }, title: loc('title'), room: str('room', 'room'), shot: str('shot'),
  image: str('image'), hud: loc('hud'), lines: arr(line, 'lines'), pages: arr(page, 'pages'), action: stepAction,
  actions: arr(obj({ id, label: loc('label'), effect: str('effect') }), 'actions'),
  minigame: str('minigame', 'minigame'), onFailBack: str('onFailBack', 'onFailBack'), gives: arr(str(undefined, 'gives'), 'gives'),
  dim: bool('dim'), sepia: bool('sepia'), gdpStep: num('gdpStep'),
}, 'step');

const edge = obj({ from: str('from', 'from'), to: str('to', 'to'), when: text('when') }, 'edge');

/** Case files (nes-case/*): case01.yaml, case02.yaml. */
export const CASE_SCHEMA: FieldSchema = obj({
  schema: str('schema'),
  case: obj({
    id, event: str('event'), title: loc('title'), visibility: en('visibility', ['public', 'god-only']), flag: str('flag'),
    saveKey: str('saveKey'), gdp: str('gdp'), assets: str('assets'), coordinates: text('coordinates'), runtimeSource: str('runtimeSource'),
    houseMapFloors: arr(obj({ floor: num('floor'), view: str('view') }), 'houseMapFloors'),
  }, 'case'),
  characters: arr(obj({ id, ref: str('ref'), name: loc('name') }), 'characters'),
  timeSlots: arr(obj({ id, part: en('part', ['day', 'hour']), title: loc('title'), unlockBy: strings('unlockBy') }), 'timeSlots'),
  calendarTravel: bool('calendarTravel'),
  clues: arr(obj({ id, title: loc('title'), text: loc('text'), foundAt: str('foundAt') }), 'clues'),
  items: arr(obj({ id, kind: str('kind'), slug: str('slug'), prop: str('prop'), collection: str('collection'), givenAt: str('givenAt'), title: loc('title'), note: text('note') }), 'items'),
  minigames: arr(obj({
    id, title: loc('title'), module: str('module'), gdp: str('gdp'), playedAtStep: str('playedAtStep', 'playedAtStep'),
    dependsOn: str('dependsOn'), onResult: str('onResult'), reads: strings('reads'), produces: strings('produces'), source: str('source'),
  }), 'minigames'),
  rooms: arr(obj({ id, place: str('place'), locked: obj({ message: loc('message') }, 'locked') }), 'rooms'),
  scenes: arr(scene, 'scenes'),
  dialogues: arr(obj({
    id, who: str('who'), speaker: loc('speaker'), text: loc('text'), source: str('source'),
    choices: arr(obj({ id, label: loc('label'), next: str('next', 'dialogue'), action: obj({ type: { ...str('type', 'type'), enum: CASE_ACTION_TYPES }, scene: str('scene', 'scene'), minigame: str('minigame', 'minigame') }, 'action') }), 'choices'),
  }), 'dialogues'),
  questions: arr(obj({
    id, mode: en('mode', ['portrait', 'chips', 'map']), prompt: loc('prompt'), answer: loc('answer'), hint: loc('hint'),
    options: arr(obj({ value: str('value'), label: loc('label') }), 'options'), evidence: arr(str(undefined, 'evidence'), 'evidence'),
    revealedBy: str('revealedBy'), reveals: str('reveals'), source: str('source'),
  }), 'questions'),
  goals: arr(obj({ id, title: loc('title'), object: loc('object'), room: loc('room'), screen: str('screen'), doneWhen: strings('doneWhen'), source: str('source') }), 'goals'),
  steps: arr(step, 'steps'),
  chapters: arr(obj({ id, title: loc('title'), steps: arr(str(undefined, 'steps'), 'steps') }), 'chapters'),
  edges: arr(edge, 'edges'),
  flags: arr(obj({ id, set: str('set'), shows: str('shows'), values: strings('values') }), 'flags'),
  ui: obj({}, 'ui'),
}, 'case file');

/** World files (nes-world/*): characters, places, props, shots, styles. */
export const WORLD_SCHEMA: FieldSchema = obj({
  schema: str('schema'), id, kind: { ...en('kind', WORLD_KINDS), suggestKey: 'kind' }, name: loc('name'), role: str('role'),
  aliases: strings('aliases'), properties: obj({}, 'properties'), visual: obj({}, 'visual'), generation: obj({}, 'generation'),
  variants: arr(obj({}), 'variants'), angles: arr(obj({}), 'angles'), rooms: arr(obj({}), 'rooms'), views: arr(obj({}), 'views'),
  shots: arr(obj({ id, title: loc('title') }), 'shots'), references: arr(obj({}), 'references'), notes: text('notes'),
}, 'world file');

/** Game screens (nes-minigame/*): case-flow/minigames/*.yaml. Starter; the editor does not open these yet. */
export const GAME_SCHEMA: FieldSchema = obj({
  schema: str('schema'), id, gdp: str('gdp'), module: str('module'), lab: { ...bool('lab'), default: true },
  inputs: obj({}, 'inputs'), outputs: obj({}, 'outputs'), events: obj({}, 'events'),
}, 'game screen');

/** Cutscene / comic / dialogue screens. Starter: no separate file schema exists yet; mirrors the case step pages. */
export const CUTSCENE_SCHEMA: FieldSchema = obj({
  schema: str('schema'), id, title: loc('title'),
  pages: arr(obj({ id, kind: { ...str('kind', 'kind'), enum: ['comic', 'dialogue', 'walk', 'choice'] }, image: str('image'), shot: str('shot'), caption: loc('caption'), lines: arr(line, 'lines') }), 'pages'),
}, 'cutscene');

/** General app screens, e.g. the dock layout (screen: event). Starter. */
export const APP_SCHEMA: FieldSchema = obj({
  screen: str('screen'), breakpoint: obj({ minWidth: num('minWidth'), minAspect: num('minAspect') }, 'breakpoint'),
  panels: arr(obj({ id, side: en('side', ['left', 'right', 'top', 'bottom']), order: num('order'), pinned: bool('pinned') }), 'panels'),
}, 'app screen');

export const FORM_SCHEMAS: Record<ScreenContext, FieldSchema> = { case: CASE_SCHEMA, world: WORLD_SCHEMA, game: GAME_SCHEMA, cutscene: CUTSCENE_SCHEMA, app: APP_SCHEMA };

/** Which context a file belongs to, from its key and its top-level schema / screen / kind. */
export function contextForFile(key: string | null | undefined, js?: unknown): ScreenContext {
  const d = (js && typeof js === 'object' ? js : {}) as Record<string, unknown>;
  const s = typeof d.schema === 'string' ? d.schema : '';
  if (s.startsWith('nes-world/') || (key ?? '').includes('/world/')) return 'world';
  if (s.startsWith('nes-minigame/') || (key ?? '').includes('/minigames/')) return 'game';
  if (s.startsWith('nes-cutscene/') || s.startsWith('nes-comic/') || d.kind === 'cutscene') return 'cutscene';
  if (s.startsWith('nes-case/') || (key ?? '').includes('case')) return 'case';
  if (typeof d.screen === 'string') return 'app';
  return 'case';
}

/**
 * The FieldSchema of the node at path, or null when the schema does not describe it (the form then renders from the value).
 * Array indexes are skipped; "@context" and other unknown keys resolve to null. nodeValue helps when a key holds either
 * a scalar or a localized object (e.g. clues[].title).
 */
export function schemaForPath(context: ScreenContext, path: (string | number)[], nodeValue?: unknown): FieldSchema | null {
  let cur: FieldSchema | undefined = FORM_SCHEMAS[context];
  for (const seg of path) {
    if (!cur) return null;
    if (typeof seg === 'number') { cur = cur.type === 'array' ? cur.items : undefined; continue; }
    if (cur.type === 'array' && cur.items?.type === 'object') cur = cur.items; // tolerate a missing index
    cur = cur.properties?.[seg];
  }
  if (!cur) return null;
  if (nodeValue !== undefined && nodeValue !== null) {
    const isObj = typeof nodeValue === 'object' && !Array.isArray(nodeValue);
    if (isObj && cur.type !== 'object') return cur.type === 'string' || cur.type === 'text' ? null : cur;
    if (Array.isArray(nodeValue) && cur.type !== 'array') return null;
    if (!isObj && !Array.isArray(nodeValue) && (cur.type === 'object' || cur.type === 'array')) return null;
  }
  return cur;
}

/** Schema fields of an object that the YAML node does not have yet, for "+ field" buttons. */
export function missingFields(schema: FieldSchema | null, value: unknown): [string, FieldSchema][] {
  if (!schema?.properties || !value || typeof value !== 'object' || Array.isArray(value)) return [];
  return Object.entries(schema.properties).filter(([k]) => !(k in (value as Record<string, unknown>)));
}

/** Default value of a schema field (a fresh copy). */
export function defaultFor(schema: FieldSchema | undefined | null): unknown {
  if (!schema) return '';
  if (schema.default !== undefined) return structuredClone(schema.default);
  switch (schema.type) {
    case 'number': return 0;
    case 'boolean': return false;
    case 'object': return {};
    case 'array': return [];
    default: return '';
  }
}

/** A new list item: an object item gets its schema defaults for id and required-looking fields left empty. */
export function newItemFor(schema: FieldSchema | null, last: unknown, hasLast: boolean): unknown {
  const items = schema?.type === 'array' ? schema.items : undefined;
  if (hasLast) return blank(last);
  if (items) return items.type === 'object' && items.properties?.id ? { id: '' } : defaultFor(items);
  return '';
}
function blank(v: unknown): unknown {
  if (Array.isArray(v)) return [];
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, blank(x)]));
  if (typeof v === 'number') return 0;
  if (typeof v === 'boolean') return false;
  return '';
}
