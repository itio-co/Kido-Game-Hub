/** Browser storage for typist settings, through the deployment partition adapter. */
import { appStorage } from '../../lib/deployment';
import { defaultPrefs, parsePrefs, TYPIST_STORAGE_KEY, type TypistPrefs } from './store.ts';

export function readPrefs(): TypistPrefs {
  try {
    return parsePrefs(appStorage.getItem(TYPIST_STORAGE_KEY));
  } catch {
    return defaultPrefs();
  }
}

export function writePrefs(prefs: TypistPrefs): void {
  try {
    appStorage.setItem(TYPIST_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Private mode or a full quota must not break playing.
  }
}
