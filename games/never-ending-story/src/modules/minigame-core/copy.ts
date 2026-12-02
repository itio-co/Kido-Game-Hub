import { t } from '../../lib/i18nCore';
import { isOffline } from '../../lib/connectivity';

/** `gameCopy('stirfry')('title')` reads `stirfry.title` from the locale tables. */
export function gameCopy(prefix: string) {
  return (key: string, vars?: Record<string, string | number>) =>
    // "Score sent to the online board" would be false while the circuit is open: the run waits in the local queue.
    key === 'onlineSaved' && isOffline() ? t('offline.queued') : t(`${prefix}.${key}`, vars);
}
