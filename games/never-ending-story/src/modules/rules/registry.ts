/**
 * Registry of rule sets (module `rules`). A module registers a rule set once (id, the metrics it talks about, the allowed outcomes,
 * its defaults in code); God can override it per id, and per scope (`id@scope`, e.g. a level) with a stored rule set.
 * `resolve` never fails on a bad override: an override that does not validate against the registered metrics and outcomes is ignored,
 * so the code defaults keep working. Nothing here knows what a rule set is for.
 */
import { evaluate, validateRuleSet, type Facts, type Labels, type MetricSpec, type Outcome, type RuleSet } from './engine.ts';

export type RuleSetDef = {
  id: string;
  metrics: readonly MetricSpec[];
  /** Allowed outcomes, in the order an editor offers them. */
  outcomes: readonly Outcome[];
  /** Rule set used when nothing is stored. A function gets the scope (a level, a difficulty) and must be pure. */
  defaults: RuleSet | ((scope?: string) => RuleSet);
  /** Scope ids an editor can offer ("per level"). Omit for one rule set for the whole id. */
  scopes?: readonly string[];
  /** Another rule set id whose stored override applies when this one has none (shared rules). */
  fallback?: string;
  label?: Labels;
  /** What an outcome is called in editors and previews (e.g. 3 → "3 stars"); falls back to the value itself. */
  outcomeLabel?: (outcome: Outcome, locale: 'th' | 'en') => string;
  /** Group an editor files this under (a module id or a kind), free text. */
  group?: string;
};

/**
 * One registry per page, even when a standalone module chunk (dist/modules/<id>/*.js) bundles its own copy of this file:
 * the state lives on globalThis, so rule overrides the host loaded from GET /api/rules also apply inside lab modules.
 */
type RegistryState = { defs: Map<string, RuleSetDef>; overrides: Record<string, RuleSet> };
const STATE_KEY = Symbol.for('nes.rules.registry');
const holder = globalThis as typeof globalThis & { [STATE_KEY]?: RegistryState };
const state: RegistryState = (holder[STATE_KEY] ??= { defs: new Map<string, RuleSetDef>(), overrides: {} });
const defs = state.defs;

export const ID_RE = /^[a-z0-9][a-z0-9:_.-]{0,63}$/;
export const SCOPE_RE = /^[A-Za-z0-9_.-]{1,48}$/;
export const keyOf = (id: string, scope?: string | null): string => (scope ? `${id}@${scope}` : id);

export function registerRuleSet(def: RuleSetDef): RuleSetDef {
  if (!ID_RE.test(def.id)) throw new Error(`bad rule set id "${def.id}"`);
  const bad = validateRuleSet(defaultsOf(def), { metrics: def.metrics, outcomes: def.outcomes });
  if (bad.length) throw new Error(`rule set "${def.id}" defaults: ${bad[0]}`);
  defs.set(def.id, def);
  return def;
}

export const ruleSetDef = (id: string): RuleSetDef | undefined => defs.get(id);
export const listRuleSets = (): RuleSetDef[] => [...defs.values()];

export function defaultsOf(def: RuleSetDef, scope?: string): RuleSet {
  return typeof def.defaults === 'function' ? def.defaults(scope) : def.defaults;
}

/** Replace every stored override (what the server sent, or the cached copy). Anything that is not an object is dropped. */
export function setRuleOverrides(map: Record<string, unknown> | null | undefined): void {
  state.overrides = {};
  for (const [k, v] of Object.entries(map ?? {})) if (v && typeof v === 'object') state.overrides[k] = v as RuleSet;
}
export const ruleOverrides = (): Readonly<Record<string, RuleSet>> => state.overrides;

/** The stored override that applies to `id` / `scope` (own scope, then own id, then the fallback id), or null. Valid ones only. */
export function overrideFor(id: string, scope?: string | null): RuleSet | null {
  const def = defs.get(id);
  if (!def) return null;
  const keys = [scope ? keyOf(id, scope) : '', id, def.fallback ?? ''].filter(Boolean);
  for (const k of keys) {
    const o = state.overrides[k];
    if (o && !validateRuleSet(o, { metrics: def.metrics, outcomes: def.outcomes }).length) return o;
  }
  return null;
}

export function resolve(id: string, scope?: string | null): RuleSet {
  const def = defs.get(id);
  if (!def) throw new Error(`unknown rule set "${id}"`);
  return overrideFor(id, scope) ?? defaultsOf(def, scope ?? undefined);
}

export const evaluateRuleSet = <T extends Outcome = Outcome>(id: string, facts: Facts, scope?: string | null): T => evaluate(resolve(id, scope), facts) as T;
