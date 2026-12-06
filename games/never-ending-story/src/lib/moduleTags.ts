/**
 * Module tags: free key-value flags in module.json (`"tags": { "isLab": true }`).
 * Optional, default `{}`; values are boolean or string. Checked by `npm run check:modules`.
 * Lab-ness comes from `tags.isLab`, never from a module id.
 */
export type ModuleTags = Record<string, boolean | string>;

/** Keep only boolean / string values; anything else (missing, array, null) becomes `{}`. */
export function normalizeTags(raw: unknown): ModuleTags {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: ModuleTags = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'boolean' || typeof value === 'string') out[key] = value;
  }
  return out;
}

/** `isLab: true` (or the string "true") marks a GOD-only lab module. */
export function isLab(tags: unknown): boolean {
  const value = normalizeTags(tags).isLab;
  return value === true || value === 'true';
}

/** Players never see lab modules; GOD (`god_pet:use`) sees them with a LAB badge. */
export function moduleVisible(tags: unknown, god: boolean): boolean {
  return god === true || !isLab(tags);
}

/** Filter any list of module metadata for the current viewer. */
export function visibleModules<T extends { tags?: unknown }>(mods: readonly T[], god: boolean): T[] {
  return mods.filter((m) => moduleVisible(m.tags, god));
}
