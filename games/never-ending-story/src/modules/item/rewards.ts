/**
 * Reward rules for minigame results. A consumer registers in its own `rewards.ts`.
 * This module decides what to award; the game only publishes a theme-agnostic result.
 */
import { itemBySlug, type Item } from './catalog.ts';

export type MinigameRewardEvent = {
  game: string;
  won: boolean;
  theme?: string;
  puzzle?: string;
};

export type RewardRule = {
  game: string;
  /** If set, only this theme matches. Omit to match any theme. */
  theme?: string;
  /** If set, only this puzzle or level matches. Omit to match any. */
  puzzle?: string;
  /** Item slug, or a function of the event (return null to skip). */
  item: string | ((event: MinigameRewardEvent) => string | null | undefined);
  /**
   * Award the slug at most once (default `puzzle`: same as unique slug per puzzle).
   * `false` allows repeats. `game` is the same uniqueness on the slug.
   */
  once?: 'puzzle' | 'game' | false;
};

export type RewardGrant = {
  slug: string;
  item: Item | undefined;
  /** True when this call newly added the item. */
  granted: boolean;
};

export type RewardStore = {
  has(slug: string): boolean;
  add(slug: string): void;
};

const rules: RewardRule[] = [];
/** Shared across standalone module bundles, so a lab's RewardCard sees what the app granted. */
const SLOT = Symbol.for('nes.item.rewards');
const state = ((globalThis as Record<symbol, unknown>)[SLOT] ??= {
  memory: new Set<string>(), pending: [] as string[], store: null as RewardStore | null, lastBatch: new Set<string>(),
}) as { memory: Set<string>; pending: string[]; store: RewardStore | null; lastBatch: Set<string> };
const { memory, pending, lastBatch } = state;

export function registerRewardRule(rule: RewardRule): void {
  if (!rule.game) return;
  rules.push(rule);
}

export function clearRewardRules(): void {
  rules.length = 0;
}

export function rewardRules(): readonly RewardRule[] {
  return rules;
}

export function setRewardStore(next: RewardStore | null): void {
  state.store = next;
  if (!state.store) return;
  const left: string[] = [];
  for (const slug of pending) {
    try {
      if (!state.store.has(slug)) state.store.add(slug);
      memory.add(slug);
    } catch { left.push(slug); }
  }
  pending.length = 0;
  pending.push(...left);
}

export function clearRewardMemory(): void {
  memory.clear();
  pending.length = 0;
  lastBatch.clear();
}

function owned(slug: string): boolean {
  if (memory.has(slug)) return true;
  try { return state.store?.has(slug) === true; } catch { return false; }
}

function resolveSlug(rule: RewardRule, event: MinigameRewardEvent): string | null {
  const raw = typeof rule.item === 'function' ? rule.item(event) : rule.item;
  const slug = raw?.trim();
  return slug || null;
}

function matches(rule: RewardRule, event: MinigameRewardEvent): boolean {
  if (rule.game !== event.game) return false;
  if (rule.theme && rule.theme !== event.theme) return false;
  if (rule.puzzle && rule.puzzle !== event.puzzle) return false;
  return true;
}

function remember(slug: string): boolean {
  if (owned(slug)) return false;
  memory.add(slug);
  if (!state.store) { pending.push(slug); return true; }
  try { state.store.add(slug); return true; } catch { pending.push(slug); return true; }
}

/** Award matching items for a won result. Idempotent per slug when `once` is not false. */
export function awardFromResult(event: MinigameRewardEvent): RewardGrant[] {
  lastBatch.clear();
  if (!event.won) return [];
  const out: RewardGrant[] = [];
  const seen = new Set<string>();
  for (const rule of rules) {
    if (!matches(rule, event)) continue;
    const slug = resolveSlug(rule, event);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    const already = owned(slug);
    const once = rule.once !== false;
    if (already && once) {
      out.push({ slug, item: itemBySlug(slug), granted: false });
      continue;
    }
    const granted = already ? false : remember(slug);
    if (granted) lastBatch.add(slug);
    out.push({ slug, item: itemBySlug(slug), granted });
  }
  return out;
}

/** Items that apply to this result and are owned (including ones just granted). */
export function rewardsFor(event: MinigameRewardEvent): RewardGrant[] {
  if (!event.won) return [];
  const out: RewardGrant[] = [];
  const seen = new Set<string>();
  for (const rule of rules) {
    if (!matches(rule, event)) continue;
    const slug = resolveSlug(rule, event);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    if (!owned(slug) && !lastBatch.has(slug)) continue;
    out.push({ slug, item: itemBySlug(slug), granted: lastBatch.has(slug) });
  }
  return out;
}
