/**
 * Profile schema (module `profile`): a "profile" is a named preset of configurable values. A game registers one profile schema
 * (the fields every profile of that game has) plus its default profiles. Field types are the `settings` field types number, enum
 * and boolean (text and rules fields are not profile fields). Pure TS, no i18n runtime: the Worker, tests and the God page use it.
 * The Worker has no registry, so the God page posts the wire schema with every save (same as `settings`).
 */
import {
  FIELD_RE, LIMITS, NAME_RE, fieldErrors, wireSchemaErrors,
  type BooleanField, type EnumField, type Locale, type NumberField, type Problem, type Text, type Values, type WireField,
} from '../settings/schema.ts';

export { FIELD_RE, LIMITS, NAME_RE, fieldErrors };
export type { Locale, Problem, Text, Values };
export type ProfileField = NumberField | EnumField | BooleanField;
export type ProfileWireField = Extract<WireField, { type: 'number' | 'enum' | 'boolean' }>;

export type ProfileDef = {
  id: string;
  label?: Text;
  /** Condition strings that pick this profile (e.g. a difficulty or level id). */
  when?: readonly string[];
  values: Values;
};

export type ProfileSchemaDef<V extends Values = Values> = {
  ns: string;
  id: string;
  label?: Text;
  /** Owning game / module id. Defaults to `id`. */
  owner?: string;
  fields: readonly ProfileField[];
  /** Code defaults. Registering them never changes play until God saves something. */
  profiles: readonly ProfileDef[];
  /** Profile used when no `when` matches the condition. Default: the first default profile. */
  fallback?: string;
  /** Cross-field checks of one profile, on the page and on every read (a profile that fails falls back, see registry.ts). */
  validate?: (values: V) => Problem[];
};

/** Plain JSON the God page posts with a save. `defaults` = ids of the code default profiles (so the Worker can tell reset from remove). */
export type ProfileWireSchema = { fields: ProfileWireField[]; defaults: string[] };

export const PROFILE_LIMITS = { profiles: 64, when: 16, label: 80 } as const;
export const WHEN_RE = /^[A-Za-z0-9_.:-]{1,48}$/;
export const schemaKey = (ns: string, id: string): string => `${ns}:${id}`;
export const profileKey = (ns: string, id: string, profileId: string): string => `${ns}:${id}:${profileId}`;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Problems with a posted profile schema: settings wire-schema rules, profile field types only, and the default ids. */
export function profileWireSchemaErrors(s: unknown): string[] {
  if (!isObj(s)) return ['schema: needs { fields: [], defaults: [] }'];
  const base = wireSchemaErrors({ fields: s.fields });
  if (base.length) return base;
  const out: string[] = [];
  for (const f of s.fields as WireField[]) if (f.type !== 'number' && f.type !== 'enum' && f.type !== 'boolean') out.push(`${f.id}: profile fields are number, enum or boolean`);
  if (!Array.isArray(s.defaults) || s.defaults.length > PROFILE_LIMITS.profiles || s.defaults.some((d) => typeof d !== 'string' || !NAME_RE.test(d))) out.push('schema.defaults: profile ids');
  return out;
}

/** Problems with the label / when of a posted profile. */
export function profileMetaErrors(p: Record<string, unknown>): Problem[] {
  const out: Problem[] = [];
  if (p.label !== undefined && p.label !== null && (typeof p.label !== 'string' || p.label.length > PROFILE_LIMITS.label)) out.push({ field: 'label', code: 'label' });
  if (p.when !== undefined && (!Array.isArray(p.when) || p.when.length > PROFILE_LIMITS.when || p.when.some((w) => typeof w !== 'string' || !WHEN_RE.test(w)))) out.push({ field: 'when', code: 'when' });
  return out;
}

/** Field problems of one profile's values against the schema (every schema field must be present, no unknown fields). */
export function profileValueErrors(fields: readonly (ProfileField | ProfileWireField)[], values: unknown): Problem[] {
  if (!isObj(values)) return [{ code: 'values' }];
  const ids = new Set(fields.map((f) => f.id));
  if (Object.keys(values).some((k) => !ids.has(k))) return [{ code: 'unknownField' }];
  return fields.flatMap((f) => fieldErrors(f as WireField, values[f.id] === undefined ? null : values[f.id]));
}
