/** Seen how-to rules, backed by the player save (`player.howtoSeen` on nesg.player.v1). */
import { parseHowtoSeen } from '../../lib/howtoSeen';
import { readSave, writeSave } from '../../lib/save.ts';

export function readSeenRules(gameId: string): string[] {
  try {
    return parseHowtoSeen(readSave().player.howtoSeen)[gameId] ?? [];
  } catch {
    return [];
  }
}

export function rememberSeenRules(gameId: string, levelRules: readonly string[]): string[] {
  const save = readSave();
  const all = parseHowtoSeen(save.player.howtoSeen);
  const next = [...new Set([...(all[gameId] ?? []), ...levelRules.filter((id) => typeof id === 'string')])];
  if (next.length) all[gameId] = next;
  else delete all[gameId];
  save.player.howtoSeen = all;
  writeSave(save);
  return next;
}
