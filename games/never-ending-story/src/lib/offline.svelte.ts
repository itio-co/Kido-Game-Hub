/** Reactive view of the circuit breaker for components: `offlineState.offline` is true while the server is unreachable. */
import { isOffline, onConnectivity } from './connectivity';

export const offlineState = $state({ offline: isOffline(), pendingBack: false });

if (typeof window !== 'undefined') onConnectivity((s) => { offlineState.offline = s === 'offline'; });
