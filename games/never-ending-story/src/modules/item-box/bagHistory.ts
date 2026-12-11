/**
 * popstate is dispatched to listeners in registration order in some browsers (the capture flag
 * is ignored). The case leave-guard also listens, and if it runs first, Android back opens the
 * leave dialog instead of closing item detail. Register this handler at module load, before the
 * session mounts and binds that guard, so we can swallow a bag-detail pop.
 */
type Handler = (event: PopStateEvent) => void;
let handler: Handler | null = null;

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', (event) => { handler?.(event); }, true);
}

export function setBagPopHandler(fn: Handler | null): void {
  handler = fn;
}

/** True while the bag item detail is open (it owns the next popstate). */
export function bagPopPending(): boolean {
  return handler !== null && bagDetailOpen;
}
let bagDetailOpen = false;
export function setBagDetailOpen(open: boolean): void {
  bagDetailOpen = open;
}
