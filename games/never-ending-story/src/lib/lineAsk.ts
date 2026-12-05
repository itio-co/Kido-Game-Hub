/**
 * First-run "log in with LINE?" prompt (t896u). Shown once, right after the opening scenes, before the name form.
 * The answer lives on this device only: a player who chose "not now" is never nagged again (Settings -> Connect stays).
 */
import { appStorage } from './deployment';

export const LINE_ASK_KEY = 'nesg.lineAsk.v1';
export type LineAsk = 'login' | 'later';

const read = (key: string): string | null => {
  try { return appStorage.getItem(key); } catch { return null; }
};

export function readLineAsk(): LineAsk | null {
  const v = read(LINE_ASK_KEY);
  return v === 'login' || v === 'later' ? v : null;
}

export function writeLineAsk(choice: LineAsk): void {
  try { appStorage.setItem(LINE_ASK_KEY, choice); } catch { /* private mode */ }
}

/** Ask only players who have not answered and whose Settings state is not already "linked". */
export function shouldAskLine(): boolean {
  return readLineAsk() === null && read('nesg.settings.lineLinked') !== '1';
}
