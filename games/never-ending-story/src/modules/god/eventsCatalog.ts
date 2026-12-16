/** Pure helpers for the God Events page (nes-god-event-detail).
 * The event list comes from the module registry (modules.json): every module of kind `event` is one event.
 * An event module names its event id by convention: `event-NN` is `case-NN` (event-01 → case-01), which is the
 * `eventId` the game syncs into D1 `player_events`.
 * Status and feature flags come from the event module's own manifest (`status`: public | god-only, `flags`: feature flags),
 * carried by the registry. The case design data is used only to mark which events have flow editor data. Nothing here reads D1. */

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
export interface FlowCase { id: string; event?: string }

export function eventIdOfModule(m: Mod): string {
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
      const flags = Array.isArray(m.flags) ? m.flags.map(String) : [];
      const status = typeof m.status === 'string' ? m.status : null;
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

/** nes-god-event-detail: funnel steps per event. Case 01 keeps the original steps (passed in by the server).
 * Case 02 steps follow its chapters (case02.yaml chapters[]) read from the run save fields stored in progress_json:
 * `reached` = index of the furthest Case 02 step (see src/lib/case02Merge.ts CASE02_STEPS). */
export type StepDef = { id: string; test: (p: Record<string, unknown>, status: string) => boolean };
const reachedAtLeast = (n: number) => (p: Record<string, unknown>, status: string) => status === 'completed' || (Number(p.reached) || 0) >= n;
export const CASE02_FUNNEL: StepDef[] = [
  { id: 'c2started', test: () => true },
  { id: 'c2kitchenAsk', test: reachedAtLeast(1) },   // ch2 grandma-ask
  { id: 'c2studyEvening', test: reachedAtLeast(2) }, // ch3 study-shelf
  { id: 'c2dinner', test: reachedAtLeast(7) },       // ch4 grandma-recipe
  { id: 'c2deckNight', test: reachedAtLeast(11) },   // ch5 night-sound
  { id: 'c2studyNight', test: reachedAtLeast(23) },  // ch6 study-night
  { id: 'c2completed', test: (_p, s) => s === 'completed' },
];
/** Steps of an event; an event without its own list uses the Case 01 steps. */
export function stepsFor(eventId: string, case01: StepDef[]): StepDef[] {
  return eventId === 'case-02' ? CASE02_FUNNEL : case01;
}
