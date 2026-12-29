/** Public entry of the item-box module: inventory grid that opens item details. */
export { default as ItemBox } from './ItemBox.svelte';
export { bagPopPending } from './bagHistory';
export { default as GridList } from './GridList.svelte';
export { emptySlotCount, type GridListItem } from './gridList';
export { openBagDetail, setBagDetailHost, bagDetailHostReady, type BagDetailView } from './bagDetailHost';
