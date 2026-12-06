/** GDP statuses, shared by the God panel and the Worker (no seed data here, so the client bundle stays small). */
export const GDP_STATUSES = ['proposed', 'accepted', 'rejected', 'implemented', 'superseded'] as const;
export type GdpStatus = (typeof GDP_STATUSES)[number];
/** Statuses whose GDD links (gddModules) mean "this GDP changes these GDDs". */
export const GDD_LINK_STATUSES: readonly GdpStatus[] = ['accepted', 'implemented'];
export { GDP_ID_RE, GDP_LEGACY_ID_RE } from './ids';
