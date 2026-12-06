/** Public entry of star-rules. Games import the pure API from `./api.ts` (no Svelte), God imports the panel from here. */
export * from './api.ts';
export { default as StarRulesPanel } from './StarRulesPanel.svelte';
