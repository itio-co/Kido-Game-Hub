/** Public entry of Game Design Proposals. The God shell imports the panel; the Worker imports ./server. */
export { default as GdpPanel } from './GdpPanel.svelte';
export { GDP_VERSION } from './version';
export { GDP_STATUSES, GDD_LINK_STATUSES, GDP_ID_RE, type GdpStatus } from './statuses';
export type { Gdp } from './store';
