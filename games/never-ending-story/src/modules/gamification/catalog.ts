/**
 * Pure catalog of what the Achievement page shows (gamification 1.3.0). No UI, no I/O: the page, the streak sheet's
 * summary line and the tests all read the same list.
 *
 * Two sources feed it, both by data the caller already has:
 *  - rule rows (`fetchAchievements()`, tiers of any metric; the streak is the first): one entry per tier, progress = the
 *    metric value against the threshold. Earned once granted (`earned > 0`) or while the value meets the threshold.
 *  - first clears: one entry per game the caller lists (the minigame menu), earned when the player's save holds
 *    `first-clear:<game>`. A new game appears here with no edit in this module.
 * Rewards are never part of an entry: streak coins are no longer paid (1.3.0).
 */
import { firstClearId } from './firstClear';
import { firstClearIconId, tierIconId } from './icons';

export type AchievementRow = {
  key: string; metricKey: string; threshold: number; tier: number; value: number; earned: number;
};

export type AchievementEntry = {
  /** Stable id: the rule key, or `first-clear:<game>`. */
  id: string;
  group: string;
  icon: string;
  /** Locale key + params of the name. */
  name: { key: string; params: Record<string, string | number> };
  /** Locale key + params of the one-line how-to. */
  desc: { key: string; params: Record<string, string | number> };
  value: number;
  target: number;
  earned: boolean;
  /** Times earned (repeatable tiers); 1 for a first clear that is earned, 0 otherwise. */
  times: number;
};

export type AchievementGroup = { id: string; titleKey: string; entries: AchievementEntry[]; earned: number };
export type AchievementCatalog = { groups: AchievementGroup[]; earned: number; total: number };

export type AchievementInput = {
  rows: readonly AchievementRow[];
  /** Live value of a metric when the caller knows it better than the cached row (the streak sheet's clean days). */
  metricValues?: Readonly<Record<string, number>>;
  /** Games whose first clear is an achievement, in display order. `title` is the localized game name. */
  games: readonly { game: string; title: string }[];
  /** `session.achievements`: the player's saved first-clear ids. */
  firstClears: readonly string[];
  /** 1.4.0: 'collections' achievements (achievements.json kind collections): item slugs of the set and the ones the player owns (room storage, synced with the save). Complete only when every item is owned. */
  collections?: readonly { id: string; items: readonly string[]; owned: readonly string[] }[];
};

export function buildCatalog(input: AchievementInput): AchievementCatalog {
  const groups: AchievementGroup[] = [];
  const byMetric = new Map<string, AchievementRow[]>();
  for (const r of input.rows) byMetric.set(r.metricKey, [...(byMetric.get(r.metricKey) ?? []), r]);
  for (const [metric, rows] of byMetric) {
    const entries = [...rows].sort((a, b) => a.tier - b.tier || a.threshold - b.threshold).map((r): AchievementEntry => {
      const value = Math.max(0, Math.floor(input.metricValues?.[metric] ?? r.value));
      const earned = r.earned > 0 || value >= r.threshold;
      return {
        id: r.key, group: metric, icon: tierIconId(metric, r.threshold),
        name: { key: `gam.ach.${metric}.name`, params: { n: r.threshold } },
        desc: { key: `gam.ach.${metric}.desc`, params: { n: r.threshold } },
        value: Math.min(value, r.threshold), target: r.threshold, earned, times: Math.max(r.earned, earned ? 1 : 0),
      };
    });
    groups.push({ id: metric, titleKey: `gam.group.${metric}`, entries, earned: entries.filter((e) => e.earned).length });
  }
  const seen = new Set<string>();
  const clears: AchievementEntry[] = [];
  for (const g of input.games) {
    const id = firstClearId(g.game);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const earned = input.firstClears.includes(id);
    clears.push({
      id, group: 'first-clear', icon: firstClearIconId(g.game),
      name: { key: 'gam.ach.first-clear.gameName', params: { game: g.title } },
      desc: { key: 'gam.ach.first-clear.gameDesc', params: { game: g.title } },
      value: earned ? 1 : 0, target: 1, earned, times: earned ? 1 : 0,
    });
  }
  const sets: AchievementEntry[] = (input.collections ?? []).map((c) => {
    const have = c.items.filter((slug) => c.owned.includes(slug)).length;
    const earned = c.items.length > 0 && have >= c.items.length;
    return {
      id: 'collection:' + c.id, group: 'collections', icon: firstClearIconId('connecting-star'),
      name: { key: 'gam.ach.collections.' + c.id + '.name', params: { n: c.items.length } },
      desc: { key: 'gam.ach.collections.' + c.id + '.desc', params: { n: c.items.length } },
      value: have, target: c.items.length, earned, times: earned ? 1 : 0,
    };
  });
  if (sets.length) groups.push({ id: 'collections', titleKey: 'gam.group.collections', entries: sets, earned: sets.filter((e) => e.earned).length });
  if (clears.length) groups.push({ id: 'first-clear', titleKey: 'gam.group.first-clear', entries: clears, earned: clears.filter((e) => e.earned).length });
  return { groups, earned: groups.reduce((a, g) => a + g.earned, 0), total: groups.reduce((a, g) => a + g.entries.length, 0) };
}
