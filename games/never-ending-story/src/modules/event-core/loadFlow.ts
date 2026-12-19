import { validateEntities } from '../../lib/catalog';
import { assetUrl } from '../../lib/assetUrl.ts';
import { imageUrl } from '../../lib/imageUrl';
import { practiceGroup, type CaseFlow, type PracticeGame, type ScreenRegistry } from './types';
import { t } from '../../lib/i18n';
import PUBLISHED_GAMES from 'virtual:nes-published-games';

async function loadPublishedGames(): Promise<PracticeGame[]> {
  try {
    const res = await fetch(assetUrl('modules/published-games.json'), { cache: 'no-cache' });
    if (res.ok && (res.headers.get('content-type') ?? '').includes('json')) {
      const data = (await res.json()) as { games?: PracticeGame[] };
      if (Array.isArray(data?.games) && data.games.length) return data.games;
    }
  } catch { /* fall back to build-time virtual list */ }
  return PUBLISHED_GAMES as PracticeGame[];
}

/**
 * Merge the static module-generated published-games list (from module.json) with story-pack
 * practice entries (case puzzles cross/jig/slide and future teasers) without duplicates.
 */
export function mergePracticeGames(flowPractice: readonly PracticeGame[], publishedGames: readonly PracticeGame[]): PracticeGame[] {
  const seenSlugs = new Set<string>();
  const seenGames = new Set<string>();
  const merged: PracticeGame[] = [];

  for (const item of publishedGames) {
    const card: PracticeGame = { ...item, group: practiceGroup(item.group) };
    seenSlugs.add(card.slug);
    seenGames.add(card.game);
    merged.push(card);
  }

  for (const item of flowPractice) {
    if (seenSlugs.has(item.slug) || (!item.future && seenGames.has(item.game))) continue;
    seenSlugs.add(item.slug);
    if (!item.future) seenGames.add(item.game);
    merged.push({ ...item, group: practiceGroup(item.group) });
  }

  return merged;
}

export async function loadFlow(): Promise<{ flow: CaseFlow; screens: ScreenRegistry }> {
  const [screenRes, flowRes, publishedGames] = await Promise.all([
    fetch(assetUrl('data/screens.json')),
    fetch(assetUrl('data/case-flow.json')),
    loadPublishedGames(),
  ]);
  if (!screenRes.ok || !flowRes.ok) throw new Error(t('event.loadFailed'));
  const screens: unknown = await screenRes.json();
  const flow: unknown = await flowRes.json();
  validateEntities(screens, 'screen-registry');
  validateEntities(flow, 'story-flow');
  const loaded = flow as CaseFlow;
  loaded.practice = mergePracticeGames(Array.isArray(loaded.practice) ? loaded.practice : [], publishedGames);
  return { screens: screens as ScreenRegistry, flow: loaded };
}

export { imageUrl };
