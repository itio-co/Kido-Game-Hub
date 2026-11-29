/** Local typist settings (last difficulty). Personal bests use the shared minigame-core store. */
import { TYPIST_DIFFICULTIES, type TypistDifficulty } from './ruleset.ts';

export const TYPIST_STORAGE_KEY = 'nesg.typist.v1';

export type TypistPrefs = { difficulty: TypistDifficulty };
export const defaultPrefs = (): TypistPrefs => ({ difficulty: 'easy' });

export function parsePrefs(raw: string | null | undefined): TypistPrefs {
  const base = defaultPrefs();
  if (!raw) return base;
  try {
    const data = JSON.parse(raw) as Partial<TypistPrefs> | null;
    if (!data || typeof data !== 'object') return base;
    return {
      difficulty: TYPIST_DIFFICULTIES.includes(data.difficulty as TypistDifficulty)
        ? (data.difficulty as TypistDifficulty)
        : base.difficulty,
    };
  } catch {
    return base;
  }
}
