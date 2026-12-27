/**
 * Settings registry (module `settings`). A module calls `registerSettings(def)` once (usually in its own `settings.ts`, or a layer such
 * as star-rules does it for every game) and reads values with the returned handle. Stored values come from GET /api/settings (or the
 * God page) through `setSettingOverrides`; `rules` fields resolve through the rules registry, so they keep the `rules:` storage.
 * Never throws on bad stored data: a stored field that fails its check is dropped, and if the merged values fail the cross-field
 * `validate`, the code defaults win.
 */
import { ruleSetDef, resolve as resolveRuleSet, ruleOverrides, keyOf, defaultsOf as ruleDefaults, type RuleSetDef } from '../rules/registry.ts';
import type { RuleSet } from '../rules/engine.ts';
import { FIELD_RE, NAME_RE, fieldErrors, settingsKey, type Field, type Problem, type SettingsDef, type Values, type WireField, type WireSchema } from './schema.ts';
import { parseTiers, tierErrors } from './tiers.ts';

type AnyDef = SettingsDef<any>;
/**
 * One registry per page, even when a standalone module chunk (dist/modules/<id>/*.js) bundles its own copy of this file:
 * the state lives on globalThis, so settings the host loaded from GET /api/settings also apply inside lab modules.
 */
type RegistryState = { defs: Map<string, AnyDef>; stored: Record<string, Values> };
const STATE_KEY = Symbol.for('nes.settings.registry');
const holder = globalThis as typeof globalThis & { [STATE_KEY]?: RegistryState };
const state: RegistryState = (holder[STATE_KEY] ??= { defs: new Map<string, AnyDef>(), stored: {} });
const defs = state.defs;

export const defsKey = (ns: string, id: string): string => `${ns}:${id}`;


function rulesDefOf(f: Extract<Field, { type: 'rules' }>): RuleSetDef {
  const d = ruleSetDef(f.ruleSet);
  if (!d) throw new Error(`settings field "${f.id}": rule set "${f.ruleSet}" is not registered`);
  return d;
}

/** The plain JSON the page posts with a save (the Worker has no registry). */
export function wireField(f: Field): WireField {
  if (f.type === 'enum') return { id: f.id, type: 'enum', options: f.options.map((o) => o.value) };
  if (f.type === 'rules') {
    const d = rulesDefOf(f);
    return {
      id: f.id, type: 'rules', ruleSet: f.ruleSet,
      metrics: d.metrics.map((m) => ({ id: m.id, type: m.type, better: m.better, min: m.min, max: m.max, integer: m.integer })),
      outcomes: [...d.outcomes],
      ...(f.tiers ? { tiers: { outcomes: [...f.tiers.outcomes], otherwise: f.tiers.otherwise, flagsAt: f.tiers.flagsAt } } : {}),
    };
  }
  const { label: _l, help: _h, ...rest } = f as Field & { unit?: unknown };
  delete (rest as { unit?: unknown }).unit;
  return rest as WireField;
}
export const wireSchema = (def: AnyDef): WireSchema => ({ fields: def.fields.map(wireField), public: def.public !== false });

/** Code defaults for a scope. A `rules` field left out of `defaults` takes its rule set's own code default. */
export function defaultsOf<V extends Values>(def: SettingsDef<V>, scope?: string | null): V {
  const out: Values = { ...(typeof def.defaults === 'function' ? def.defaults(scope ?? undefined) : def.defaults) };
  for (const f of def.fields) if (f.type === 'rules' && out[f.id] === undefined) out[f.id] = ruleDefaults(rulesDefOf(f), scope ?? undefined);
  return out as V;
}

/** Field + tier + cross-field problems of a full value set (empty = valid). */
export function validateValues(def: AnyDef, values: Values, scope?: string | null): Problem[] {
  const out: Problem[] = [];
  for (const f of def.fields) {
    const w = wireField(f);
    const v = values[f.id];
    out.push(...fieldErrors(w, v === undefined ? null : v));
    if (f.type === 'rules' && f.tiers && w.type === 'rules' && !out.some((p) => p.field === f.id)) {
      const t = parseTiers(v as RuleSet, w.metrics, f.tiers);
      if (t) out.push(...tierErrors(w.metrics, f.tiers, t).map((p) => ({ ...p, field: f.id, vars: { ...p.vars, metric: p.field ?? '' } })));
    }
  }
  if (!out.length && def.validate) out.push(...def.validate(values as never, scope ?? undefined));
  return out;
}

export function registerSettings<V extends Values>(def: SettingsDef<V>) {
  if (!NAME_RE.test(def.ns) || !NAME_RE.test(def.id)) throw new Error(`bad settings id "${def.ns}:${def.id}"`);
  const ids = new Set<string>();
  for (const f of def.fields) {
    if (!FIELD_RE.test(f.id) || ids.has(f.id)) throw new Error(`settings "${def.ns}:${def.id}": bad or duplicate field "${f.id}"`);
    ids.add(f.id);
    if (f.type === 'rules') {
      const d = rulesDefOf(f);
      if (f.tiers && d.metrics.some((m) => m.type !== 'boolean' && !m.better)) throw new Error(`settings field "${f.id}": tiers need "better" on every number metric`);
    }
  }
  // Type / range check of the defaults only: tier order and cross-field rules are the editor's job (a layer such as star-rules
  // registers its defaults as given, and a game must never fail to load because of them).
  const d0 = defaultsOf(def, def.scopes?.[0]);
  const bad = def.fields.flatMap((f) => fieldErrors(wireField(f), d0[f.id] === undefined ? null : d0[f.id]));
  if (bad.length) throw new Error(`settings "${def.ns}:${def.id}" defaults: ${bad[0].field ?? ''} ${bad[0].code}`);
  defs.set(defsKey(def.ns, def.id), def);
  return {
    ns: def.ns, id: def.id, def,
    get: (scope?: string | null): V => resolveSettings(def.ns, def.id, scope) as V,
    value: <K extends keyof V>(field: K, scope?: string | null): V[K] => (resolveSettings(def.ns, def.id, scope) as V)[field],
  };
}

export const settingsDef = (ns: string, id: string): AnyDef | undefined => defs.get(defsKey(ns, id));
export const listSettings = (group?: string): AnyDef[] => [...defs.values()].filter((d) => group === undefined || d.group === group);

/** Shared / common bucket for settings not owned by one game (e.g. the shared hint star rule). */
export const SHARED_OWNER = 'shared';
/** The game or module this schema belongs to. Defaults to `id`; `owner: 'shared'` stays shared. */
export const ownerOf = (def: AnyDef): string => def.owner || def.id;
export const listOwners = (): string[] => {
  const ids = new Set(listSettings().map(ownerOf));
  return [...ids].sort((a, b) => (a === SHARED_OWNER ? 1 : b === SHARED_OWNER ? -1 : a.localeCompare(b)));
};
export const listSettingsFor = (owner: string): AnyDef[] => listSettings().filter((d) => ownerOf(d) === owner);


/** Replace every stored value set (GET /api/settings or the God page). Keys `ns:id[@scope]` -> values. Non-objects are dropped. */
export function setSettingOverrides(map: Record<string, unknown> | null | undefined): void {
  state.stored = {};
  for (const [k, v] of Object.entries(map ?? {})) {
    const vals = v && typeof v === 'object' && 'values' in (v as object) ? (v as { values: unknown }).values : v;
    if (vals && typeof vals === 'object' && !Array.isArray(vals)) state.stored[k] = vals as Values;
  }
}
export const settingOverrides = (): Readonly<Record<string, Values>> => state.stored;

/** Was anything stored for this def at this scope ('' = all scopes)? Rules fields count too. */
export function isStored(def: AnyDef, scope = ''): boolean {
  if (state.stored[settingsKey(def.ns, def.id, scope)]) return true;
  const rules = ruleOverrides();
  return def.fields.some((f) => f.type === 'rules' && !!rules[keyOf(f.ruleSet, scope || null)]);
}
/** Scope ids (not '') that have something stored. */
export function storedScopes(def: AnyDef): string[] {
  return (def.scopes ?? []).filter((s) => isStored(def, s));
}

/** Values in force: defaults(scope) <- stored all-scope values <- stored scope values, field by field; rules fields from the rules registry. */
export function resolveSettings(ns: string, id: string, scope?: string | null): Values {
  const def = defs.get(defsKey(ns, id));
  if (!def) throw new Error(`unknown settings "${ns}:${id}"`);
  const base = defaultsOf(def, scope);
  const out: Values = { ...base };
  for (const layer of [state.stored[settingsKey(ns, id)], scope ? state.stored[settingsKey(ns, id, scope)] : undefined]) {
    if (!layer) continue;
    for (const f of def.fields) {
      if (f.type === 'rules' || !(f.id in layer)) continue;
      if (!fieldErrors(wireField(f), layer[f.id]).length) out[f.id] = layer[f.id];
    }
  }
  for (const f of def.fields) if (f.type === 'rules') out[f.id] = resolveRuleSet(f.ruleSet, scope);
  return validateValues(def, out, scope).length ? base : out;
}
