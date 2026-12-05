import { appStorage } from '../../lib/deployment';

const KEY = 'nesg.rhythm-prefs.v1';

export type RhythmPrefs = {
  metronome: boolean;
};

export function defaultRhythmPrefs(): RhythmPrefs {
  return { metronome: true };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function readRhythmPrefs(): RhythmPrefs {
  try {
    const raw = appStorage.getItem(KEY);
    if (!raw) return defaultRhythmPrefs();
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) return defaultRhythmPrefs();
    return { metronome: data.metronome !== false };
  } catch {
    return defaultRhythmPrefs();
  }
}

export function writeRhythmPrefs(prefs: RhythmPrefs): void {
  appStorage.setItem(KEY, JSON.stringify(prefs));
}
