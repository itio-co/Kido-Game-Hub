/** Public entry of the item-bag module: shared stackable consumable helper items kept in the existing bag (item-box). */
import { registerItems, registerKinds, type Item, type ItemKindRecord } from '../item';
import { HELPER_KIND, listHelpers } from './catalog.ts';

export {
  HINT_BULB, helperById, helperTitle, helpersForEffect, listHelpers, registerHelper,
  type HelperGame, type HelperItem, type Localized,
} from './catalog.ts';
export { hintButtonState, settingsForHint, type HintButtonState, type HintSource } from './hintFallback.ts';
export {
  CONSUMABLES_EVENT, CONSUMABLES_KEY, bagCount, bagRows, consumeHelper, consumeHintBulb, hintBulbs, onBagChange, readBag, syncBag,
  type BagView, type ConsumeResult,
} from './client.ts';
export { default as HelperBagTab } from './HelperBagTab.svelte';

/** Item catalog rows so the bag can show helper icons through the shared item views. */
registerKinds([HELPER_KIND as unknown as ItemKindRecord]);
registerItems(listHelpers().map((h, i): Item => ({
  id: ['5c1e8a70-2b94-4d36-8e57-9a0f3c6d2b18', '6d2f9b81-3ca5-4e47-9f68-ab1f4d7e3c29', '7e3fac92-4db6-4f58-8a79-bc2f5e8f4d3a'][i] ?? '8f4fbd03-5ec7-4069-9b8a-cd3f6f9a5e4b',
  kind: 'helper',
  title: h.title.th,
  titleEn: h.title.en,
  slug: h.id,
  image: h.icon,
  description: h.description.th,
  descriptionEn: h.description.en,
})));
