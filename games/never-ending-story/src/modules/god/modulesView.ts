/** Pure helpers for the God Modules page: 5 display groups, search + filter, reverse deps, release badge. */
/** Registry rows are loose JSON (id, name, kind, version, dependsOn[{ id, ok }], history[{ version, app }], ...). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Mod = Record<string, any>;

export const MOD_GROUPS = ['base', 'games', 'story', 'feature', 'admin'] as const;
export type ModGroup = (typeof MOD_GROUPS)[number];
const GROUP_OF: Record<string, ModGroup> = {
  core: 'base', shell: 'base',
  minigame: 'games', pack: 'games', edition: 'games', engine: 'games', 'minigame-core': 'games',
  event: 'story', 'event-core': 'story', character: 'story', cutscene: 'story',
  feature: 'feature', admin: 'admin',
};
export const GROUP_ICON: Record<ModGroup, string> = { base: '◆', games: '▶', story: '⚑', feature: '✚', admin: '⚙' };

export const groupOf = (kind: string): ModGroup => GROUP_OF[kind] ?? 'feature';
export const depsBad = (m: Mod): boolean => (m.dependsOn ?? []).some((d: { ok?: boolean }) => !d.ok);
/** True when the current module version first shipped in this app version (from the build-time history). */
export const newIn = (m: Mod, appVersion: string): boolean => {
  const h = (m.history ?? []).find((x: { version: string }) => x.version === m.version);
  return !!h && h.app === appVersion;
};
export const usedBy = (mods: Mod[], id: string): string[] => mods.filter((m) => (m.dependsOn ?? []).some((d: { id: string }) => d.id === id)).map((m) => String(m.id));

/** filter: 'all' | 'new' | 'bad' | a ModGroup. Query matches name, id or kind label. */
export function filterModules<T extends Mod>(mods: T[], query: string, filter: string, appVersion: string, kindLabel: (k: string) => string = (k) => k): T[] {
  const q = query.trim().toLowerCase();
  return mods.filter((m) => {
    if (q && !`${m.name ?? ''} ${m.id} ${kindLabel(m.kind)}`.toLowerCase().includes(q)) return false;
    if (filter === 'all') return true;
    if (filter === 'new') return newIn(m, appVersion);
    if (filter === 'bad') return depsBad(m);
    return groupOf(m.kind) === filter;
  });
}
