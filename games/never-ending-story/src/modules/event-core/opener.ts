/** Event packs that open their own view from the event picker (event-core 1.10.0). The opener returns true when it handled the tap. */
const openers = new Map<string, () => boolean>();
export function registerEventOpener(eventId: string, open: () => boolean): () => void {
  openers.set(eventId, open);
  return () => { if (openers.get(eventId) === open) openers.delete(eventId); };
}
export function openWithOpener(eventId: string): boolean {
  return openers.get(eventId)?.() ?? false;
}
