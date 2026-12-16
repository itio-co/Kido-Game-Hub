/** Pure helpers for the God Events page (nes-god-event-detail).
 * The event list comes from the module registry (modules.json): every module of kind `event` is one event.
 * An event module names its event id by convention: `event-NN` is `case-NN` (event-01 → case-01), which is the
 * `eventId` the game syncs into D1 `player_events`. A manifest may override it with `"event": { "id": ... }`.
 * Status and feature flags come from the case design data the flow editor compiles (case.flag, case.visibility),
 * or from the manifest's optional `event` block. Nothing here reads D1. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Mod = Record<string, any>;

export interface EventModuleInfo {
  moduleId: string;
  eventId: string;
  name: string;
  version: string;
  kind: string;
  status: string | null;
  flags: string[];
  dependsOn: { id: string; range: string; version: string | null; ok: boolean }[];
  gdd: string | null;
  flow: boolean;
}

export interface EventStats { eventId: string; started: number; completed: number; funnel: Record<string, number> }

export interface EventRow extends EventStats { module: EventModuleInfo | null }

/** Case design data known to the flow editor (from the compiled editor data, Worker-only). */
export interface FlowCase { id: string; event?: string; flag?: string; visibility?: string }

export function eventIdOfModule(m: Mod): string {
  if (m.event && typeof m.event.id === 'string') return m.event.id;
  const hit = /^event-(\d+)$/.exec(String(m.id));
  return hit ? `case-${hit[1]}` : String(m.id);
}

/** Event modules of the registry, in module id order, with flow data marked when a flow case names the module or event. */
export function eventModules(registry: { modules?: Mod[] } | null | undefined, flowCases: FlowCase[] = []): EventModuleInfo[] {
  const mods = (registry?.modules ?? []).filter((m) => m.kind === 'event');
  return mods
    .map((m): EventModuleInfo => {
      const eventId = eventIdOfModule(m);
      const fc = flowCases.find((c) => c.event === m.id || c.id === eventId);
      const decl = m.event && typeof m.event === 'object' ? m.event : {};
      const flags = Array.isArray(decl.flags) ? decl.flags.map(String) : fc?.flag ? [fc.flag] : [];
      const status = typeof decl.status === 'string' ? decl.status : fc?.visibility ?? null;
      return {
        moduleId: String(m.id),
        eventId,
        name: String(m.name ?? m.id),
        version: String(m.version ?? ''),
        kind: String(m.kind),
        status,
        flags,
        dependsOn: (m.dependsOn ?? []).map((d: Mod) => ({ id: String(d.id), range: String(d.range ?? ''), version: d.version ?? null, ok: !!d.ok })),
        gdd: m.gdd ?? null,
        flow: !!fc,
      };
    })
    .sort((a, b) => a.moduleId.localeCompare(b.moduleId));
}

/** Registry events joined with the D1 play stats; an event nobody synced yet still shows with zeros.
 * Stats rows whose eventId belongs to no event module are kept at the end (module: null). */
export function mergeEvents(modules: EventModuleInfo[], stats: EventStats[], emptyFunnel: Record<string, number>): EventRow[] {
  const byId = new Map(stats.map((s) => [s.eventId, s]));
  const rows: EventRow[] = modules.map((m) => ({ ...(byId.get(m.eventId) ?? { eventId: m.eventId, started: 0, completed: 0, funnel: { ...emptyFunnel } }), eventId: m.eventId, module: m }));
  const known = new Set(modules.map((m) => m.eventId));
  for (const s of stats) if (!known.has(s.eventId)) rows.push({ ...s, module: null });
  return rows;
}
