/** Public entry of the item module: kinds, unique items, icon and detail views, and minigame reward rules. */
import './kinds';
export {
  ITEM_KIND_TYPE,
  allCollections,
  allItems,
  allKinds,
  clearItems,
  clearKinds,
  collectionTitle,
  itemById,
  itemBySlug,
  itemCopy,
  itemForBagId,
  itemIconFile,
  itemImageFile,
  isStackable,
  kindById,
  kindBySlug,
  kindCopy,
  kindForItem,
  registerCollections,
  registerItems,
  registerKinds,
  validateItems,
  validateKinds,
  type Item,
  type ItemCollection,
  type ItemKindRecord,
} from './catalog';
export { default as ItemIcon } from './ItemIcon.svelte';
export { default as ItemDetail } from './ItemDetail.svelte';
export { default as RewardCard } from './RewardCard.svelte';
export {
  awardFromResult,
  clearRewardMemory,
  clearRewardRules,
  registerRewardRule,
  rewardRules,
  rewardsFor,
  setRewardStore,
  type MinigameRewardEvent,
  type RewardGrant,
  type RewardRule,
  type RewardStore,
} from './rewards';
