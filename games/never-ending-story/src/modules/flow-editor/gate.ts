/** Policy flag that opens the flow editor (God has every feature flag by default; players have none). */
export const EDITOR_FLAG = 'feature:flow-editor';
/** The editor opens only for an admin with the flow-editor flag (actions from GET /api/god/me). */
export function canOpenEditor(actions: readonly string[] | undefined): boolean {
  return !!actions && actions.includes('admin:access') && actions.includes(EDITOR_FLAG);
}

/** nes-god-event-detail: editor data keyed by eventId ({ defaultEvent, events }). */
export type EditorEvents<T = unknown> = { defaultEvent: string; events: Record<string, T> };
/** Which event the editor opens: ?event=<eventId>, or the default when the param is missing or empty.
 * Returns the event id and its data, or data: null when that event has no editor data. */
export function pickEditorEvent<T>(all: EditorEvents<T> | null | undefined, param: string | null): { eventId: string; data: T | null } {
  const fallback = all?.defaultEvent ?? 'case-02';
  const eventId = param && param.trim() ? param.trim() : fallback;
  const events = all?.events ?? {};
  return { eventId, data: Object.prototype.hasOwnProperty.call(events, eventId) ? events[eventId] : null };
}
