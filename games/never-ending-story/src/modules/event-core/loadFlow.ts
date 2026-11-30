import { validateEntities } from '../../lib/catalog';
import { assetUrl } from '../../lib/assetUrl.ts';
import { imageUrl } from '../../lib/imageUrl';
import { practiceGroup, type CaseFlow, type ScreenRegistry } from './types';
import { t } from '../../lib/i18n';

export async function loadFlow(): Promise<{ flow: CaseFlow; screens: ScreenRegistry }> {
  const [screenRes, flowRes] = await Promise.all([
    fetch(assetUrl('data/screens.json')),
    fetch(assetUrl('data/case-flow.json')),
  ]);
  if (!screenRes.ok || !flowRes.ok) throw new Error(t('event.loadFailed'));
  const screens: unknown = await screenRes.json();
  const flow: unknown = await flowRes.json();
  validateEntities(screens, 'screen-registry');
  validateEntities(flow, 'story-flow');
  const loaded = flow as CaseFlow;
  if (Array.isArray(loaded.practice)) {
    loaded.practice = loaded.practice.map((game) => ({ ...game, group: practiceGroup(game.group) }));
  }
  return { screens: screens as ScreenRegistry, flow: loaded };
}

export { imageUrl };
