/**
 * Profile registry (module `profile`). A game calls `registerProfiles(def)` once in its own `profiles.ts` and reads profiles
 * with the returned handle. What God stored comes from GET /api/profiles (or the God page) through `setProfileOverrides`.
 * Merge per profile id: a code default profile <- its stored override; a stored profile with a new id is an added profile.
 * Never throws on bad stored data: a stored field that fails its check is dropped, and a profile whose values fail the
 * cross-field `validate` falls back to its code default (an added profile that fails is skipped).
 */
import {
  FIELD_RE, NAME_RE, PROFILE_LIMITS, WHEN_RE, profileKey, profileValueErrors, schemaKey,
  type ProfileDef, type ProfileField, type ProfileSchemaDef, type ProfileWireSchema, type Problem, type Values,
} from './schema.ts';
import type { WireField } from '../settings/schema.ts';

type AnyDef = ProfileSchemaDef<any>;
const defs = new Map<string, AnyDef>();
/** Stored row as kept on the device / returned by the API. */
export type StoredProfile = { label?: string | null; when?: string[]; values: Values };
let stored: Record<string, StoredProfile> = {};

export type Profile = { id: string; label?: string | ProfileDef['label']; when: string[]; values: Values; source: 'default' | 'override' | 'added' };

export function wireField(f: ProfileField): WireField {
  if (f.type === 'enum') return { id: f.id, type: 'enum', options: f.options.map((o) => o.value) };
  const { label: _l, help: _h, ...rest } = f as ProfileField & { unit?: unknown };
  delete (rest as { unit?: unknown }).unit;
  return rest as WireField;
}
export const wireSchema = (def: AnyDef): ProfileWireSchema => ({ fields: def.fields.map(wireField) as ProfileWireSchema['fields'], defaults: def.profiles.map((p) => p.id) });

/** Field + cross-field problems of one profile's values (empty = valid). */
export function validateProfile(def: AnyDef, values: Values): Problem[] {
  const out = profileValueErrors(def.fields, values);
  if (!out.length && def.validate) out.push(...def.validate(values as never));
  return out;
}

export function registerProfiles<V extends Values>(def: ProfileSchemaDef<V>) {
  const key = schemaKey(def.ns, def.id);
  if (!NAME_RE.test(def.ns) || !NAME_RE.test(def.id)) throw new Error(`bad profile schema id "${key}"`);
  const ids = new Set<string>();
  for (const f of def.fields) {
    if (!FIELD_RE.test(f.id) || ids.has(f.id) || (f.type !== 'number' && f.type !== 'enum' && f.type !== 'boolean')) throw new Error(`profile schema "${key}": bad, duplicate or unsupported field "${f.id}"`);
    ids.add(f.id);
  }
  if (!def.profiles.length || def.profiles.length > PROFILE_LIMITS.profiles) throw new Error(`profile schema "${key}": 1 to ${PROFILE_LIMITS.profiles} default profiles`);
  const pids = new Set<string>();
  for (const p of def.profiles) {
    if (!NAME_RE.test(p.id) || pids.has(p.id)) throw new Error(`profile schema "${key}": bad or duplicate profile "${p.id}"`);
    pids.add(p.id);
    if ((p.when ?? []).some((w) => !WHEN_RE.test(w))) throw new Error(`profile schema "${key}": bad condition in "${p.id}"`);
    const bad = def.fields.flatMap((f) => profileValueErrors([f], { [f.id]: p.values[f.id] === undefined ? null : p.values[f.id] }));
    if (bad.length || Object.keys(p.values).some((k) => !ids.has(k))) throw new Error(`profile schema "${key}" profile "${p.id}": ${bad[0]?.field ?? ''} ${bad[0]?.code ?? 'unknownField'}`);
  }
  if (def.fallback !== undefined && !pids.has(def.fallback)) throw new Error(`profile schema "${key}": fallback "${def.fallback}" is not a default profile`);
  defs.set(key, def);
  return {
    ns: def.ns, id: def.id, def,
    list: (): Profile[] => listProfiles(def.ns, def.id),
    get: (profileId: string): Profile | undefined => listProfiles(def.ns, def.id).find((p) => p.id === profileId),
    /** The profile for a condition (e.g. the difficulty or level). Never throws. */
    select: (condition?: string | null): Profile => selectProfile(def.ns, def.id, condition),
  };
}

export const profileSchemaDef = (ns: string, id: string): AnyDef | undefined => defs.get(schemaKey(ns, id));
export const listProfileSchemas = (): AnyDef[] => [...defs.values()];
export const ownerOf = (def: AnyDef): string => def.owner || def.id;

/** Replace every stored profile (GET /api/profiles or the God page). Keys `ns:id:profileId` -> row. Bad rows are dropped. */
export function setProfileOverrides(map: Record<string, unknown> | null | undefined): void {
  stored = {};
  for (const [k, v] of Object.entries(map ?? {})) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const row = v as Record<string, unknown>;
    if (!row.values || typeof row.values !== 'object' || Array.isArray(row.values)) continue;
    stored[k] = {
      values: row.values as Values,
      ...(typeof row.label === 'string' ? { label: row.label } : {}),
      ...(Array.isArray(row.when) ? { when: row.when.filter((w): w is string => typeof w === 'string' && WHEN_RE.test(w)) } : {}),
    };
  }
}
export const profileOverrides = (): Readonly<Record<string, StoredProfile>> => stored;

const codeProfile = (p: ProfileDef): Profile => ({ id: p.id, label: p.label, when: [...(p.when ?? [])], values: { ...p.values }, source: 'default' });

/** Field-by-field merge of a stored row over base values; a stored field that fails its check is dropped. */
function mergeValues(def: AnyDef, base: Values, row: StoredProfile): Values {
  const out: Values = { ...base };
  for (const f of def.fields) {
    if (!(f.id in row.values)) continue;
    if (!profileValueErrors([f], { [f.id]: row.values[f.id] }).length) out[f.id] = row.values[f.id];
  }
  return out;
}

/** Profiles in force: default profiles (with God overrides) in code order, then profiles God added, in id order. */
export function listProfiles(ns: string, id: string): Profile[] {
  const def = defs.get(schemaKey(ns, id));
  if (!def) return [];
  const out: Profile[] = def.profiles.map((p) => {
    const code = codeProfile(p);
    const row = stored[profileKey(ns, id, p.id)];
    if (!row) return code;
    const values = mergeValues(def, code.values, row);
    if (validateProfile(def, values).length) return code;
    return { id: p.id, label: row.label ?? p.label, when: row.when ?? code.when, values, source: 'override' };
  });
  const known = new Set(def.profiles.map((p) => p.id));
  const prefix = `${schemaKey(ns, id)}:`;
  const added = Object.keys(stored).filter((k) => k.startsWith(prefix) && NAME_RE.test(k.slice(prefix.length)) && !known.has(k.slice(prefix.length))).sort();
  for (const k of added) {
    const pid = k.slice(prefix.length);
    const row = stored[k];
    // An added profile has no code default: it starts from the fallback profile's values, then its stored fields.
    const base = codeProfile(def.profiles.find((p) => p.id === def.fallback) ?? def.profiles[0]).values;
    const values = mergeValues(def, base, row);
    if (validateProfile(def, values).length) continue;
    out.push({ id: pid, label: row.label ?? undefined, when: row.when ?? [], values, source: 'added' });
  }
  return out;
}

/**
 * Pick a profile by condition: the first profile (default profiles in code order, then added ones by id) whose `when`
 * contains the condition; otherwise the fallback profile (`fallback`, else the first default profile). An unknown schema
 * returns an empty profile (id ''), so a game never crashes.
 */
export function selectProfile(ns: string, id: string, condition?: string | null): Profile {
  const list = listProfiles(ns, id);
  if (!list.length) return { id: '', when: [], values: {}, source: 'default' };
  if (condition) { const hit = list.find((p) => p.when.includes(condition)); if (hit) return hit; }
  const def = defs.get(schemaKey(ns, id))!;
  return list.find((p) => p.id === def.fallback) ?? list.find((p) => p.source !== 'added') ?? list[0];
}
