/**
 * Per-level how-to cards (minigame-core 1.13.0).
 *
 * A game declares a catalog of rule ids and a list of ids per level. Before a level starts:
 * - the first level the player plays (seen set empty) → a full how-to card
 * - later levels with unseen ids → a «กติกาใหม่» card with only those ids
 * - nothing new → skip the card
 *
 * Consumers register in their own `howto.ts`. This file has no UI, no i18n runtime, and
 * does not import any game.
 */

export type HowToText = { th: string; en: string };

export type HowToRule = {
  id: string;
  text: HowToText;
  /** Short glyph (emoji or similar). Optional. */
  icon?: string;
  /** Tiny slot diagram, e.g. boat capacity. */
  slots?: number;
};

export type HowToSpec = {
  catalog: Record<string, HowToRule>;
  /** Level id → rule ids, in display order. */
  levels: Record<string, readonly string[]>;
};

export type HowToCardKind = 'full' | 'new' | 'skip';

export type HowToCard =
  | { kind: 'full'; rules: HowToRule[] }
  | { kind: 'new'; rules: HowToRule[] }
  | { kind: 'skip' };

const ID = /^[a-z][a-z0-9-]*$/;

/** Drop junk and duplicates, keep first-seen order. */
export function uniqueRuleIds(ids: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (!ID.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** Ids on this level that the player has not already seen. */
export function newRuleIds(levelRules: readonly string[], seen: Iterable<string>): string[] {
  const known = seen instanceof Set ? seen : new Set(seen);
  return uniqueRuleIds(levelRules).filter((id) => !known.has(id));
}

/** Union of previously seen ids and this level's ids, stable order. */
export function rememberRuleIds(seen: Iterable<string>, levelRules: readonly string[]): string[] {
  return uniqueRuleIds([...seen, ...levelRules]);
}

/** Resolve ids against a catalog. Unknown ids are dropped, never thrown. */
export function resolveRules(ids: readonly string[], catalog: Record<string, HowToRule>): HowToRule[] {
  const out: HowToRule[] = [];
  for (const id of uniqueRuleIds(ids)) {
    const rule = catalog[id];
    if (!rule || rule.id !== id) continue;
    out.push(rule);
  }
  return out;
}

/**
 * Pick the card for a level.
 * `seen` empty → full how-to (the first level this player plays).
 * Some seen, some new → «กติกาใหม่» with only the new rules.
 * Nothing new → skip.
 */
export function howtoCard(
  levelRules: readonly string[],
  seen: Iterable<string>,
  catalog: Record<string, HowToRule>,
): HowToCard {
  const ids = uniqueRuleIds(levelRules);
  const known = seen instanceof Set ? seen : new Set(uniqueRuleIds([...seen]));
  if (known.size === 0) {
    const rules = resolveRules(ids, catalog);
    return rules.length ? { kind: 'full', rules } : { kind: 'skip' };
  }
  const fresh = newRuleIds(ids, known);
  if (!fresh.length) return { kind: 'skip' };
  const rules = resolveRules(fresh, catalog);
  return rules.length ? { kind: 'new', rules } : { kind: 'skip' };
}

const registry = new Map<string, HowToSpec>();

/** A game calls this from its own `howto.ts`. Re-registering replaces the spec. */
export function registerHowTo(gameId: string, spec: HowToSpec): HowToSpec {
  if (!ID.test(gameId)) return spec;
  const catalog: Record<string, HowToRule> = {};
  for (const [id, rule] of Object.entries(spec.catalog ?? {})) {
    if (!ID.test(id) || !rule || rule.id !== id) continue;
    if (!rule.text?.th || !rule.text?.en) continue;
    catalog[id] = rule;
  }
  const levels: Record<string, readonly string[]> = {};
  for (const [level, ids] of Object.entries(spec.levels ?? {})) {
    if (!ID.test(level) || !Array.isArray(ids)) continue;
    levels[level] = uniqueRuleIds(ids);
  }
  const clean = { catalog, levels };
  registry.set(gameId, clean);
  return clean;
}

export function howToSpec(gameId: string): HowToSpec | null {
  return registry.get(gameId) ?? null;
}

export function rulesForLevel(gameId: string, levelId: string): string[] {
  return [...(registry.get(gameId)?.levels[levelId] ?? [])];
}

export function cardForLevel(gameId: string, levelId: string, seen: Iterable<string>): HowToCard {
  const spec = registry.get(gameId);
  if (!spec) return { kind: 'skip' };
  return howtoCard(spec.levels[levelId] ?? [], seen, spec.catalog);
}

/** Full current-level list, for the header `?` button. */
export function fullRulesForLevel(gameId: string, levelId: string): HowToRule[] {
  const spec = registry.get(gameId);
  if (!spec) return [];
  return resolveRules(spec.levels[levelId] ?? [], spec.catalog);
}

export function ruleLine(rule: HowToRule, locale: 'th' | 'en'): string {
  return (locale === 'en' ? rule.text.en : rule.text.th) || rule.text.th;
}

/** Test helper: drop the registry so cases do not leak. */
export function resetHowToRegistry(): void {
  registry.clear();
}
