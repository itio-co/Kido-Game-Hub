/** Per-tab "stay out" after a God logout, so the bubble does not immediately re-show. */

export const GOD_STAY_OUT_KEY = 'nesg.god.stayOut.v1';

export function readStayOut(read: (key: string) => string | null): boolean {
  return read(GOD_STAY_OUT_KEY) === '1';
}

export function writeStayOut(
  write: (key: string, value: string) => void,
  remove: (key: string) => void,
  on: boolean,
): void {
  if (on) write(GOD_STAY_OUT_KEY, '1');
  else remove(GOD_STAY_OUT_KEY);
}

/** sessionStorage helpers. Fail closed (treat as not set) when storage is blocked. */
export function sessionRead(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function sessionWrite(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

export function sessionRemove(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}
