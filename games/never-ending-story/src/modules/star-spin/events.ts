/**
 * Domain events for Star Spin (GAME-0013 §12.3):
 * star-spin.spun, star-spin.reward_granted, star-spin.party_wheel_shared, star-spin.first_clear.
 */
import { defineMinigame } from '../minigame-core/define.ts';
import { publishResult } from '../minigame-core/resultEvent.ts';
import type { OutcomeType, WheelKind } from './engine.ts';

export const GAME_ID = 'star-spin';
defineMinigame({ id: GAME_ID, kind: 'minigame', modes: ['practice'] });

export type StarSpinEvent =
  | { type: 'star-spin.spun'; kind: WheelKind; preset: string; slice: string; outcomeType: OutcomeType; profile: string }
  | { type: 'star-spin.reward_granted'; preset: string; slice: string; stars: number; starBalance: number | null; item: string | null; value: string }
  | { type: 'star-spin.party_wheel_shared'; preset: string; code: string }
  | { type: 'star-spin.first_clear'; kind: WheelKind };

type Listener = (ev: StarSpinEvent) => void;
const listeners = new Set<Listener>();

export function onStarSpinEvent(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

function emit(ev: StarSpinEvent): void {
  for (const fn of listeners) {
    try { fn(ev); } catch { /* listener error should not break play */ }
  }
}

export function emitSpun(info: { kind: WheelKind; preset: string; slice: string; outcomeType: OutcomeType; profile: string }): { firstClear: boolean } {
  emit({ type: 'star-spin.spun', ...info });
  const firstClear = !!publishResult({ game: GAME_ID, won: true, puzzle: info.preset });
  if (firstClear) emit({ type: 'star-spin.first_clear', kind: info.kind });
  return { firstClear };
}

export function emitRewardGranted(info: { preset: string; slice: string; stars: number; starBalance: number | null; item: string | null; value: string }): void {
  emit({ type: 'star-spin.reward_granted', ...info });
}

export function emitPartyWheelShared(preset: string, code: string): void {
  emit({ type: 'star-spin.party_wheel_shared', preset, code });
}
