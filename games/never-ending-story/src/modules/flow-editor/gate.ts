/** Policy flag that opens the flow editor (God has every feature flag by default; players have none). */
export const EDITOR_FLAG = 'feature:flow-editor';
/** The editor opens only for an admin with the flow-editor flag (actions from GET /api/god/me). */
export function canOpenEditor(actions: readonly string[] | undefined): boolean {
  return !!actions && actions.includes('admin:access') && actions.includes(EDITOR_FLAG);
}
