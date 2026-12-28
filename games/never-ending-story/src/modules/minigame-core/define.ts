/** Practice drills, the story case, or an online challenge/share link. */
import type { CompatibilityProfile } from './compatibility';
import { sharedSlot } from './shared.ts';

export type PlayMode = 'practice' | 'story' | 'challenge';

export function playModeFromContext(context: string, practice: boolean): PlayMode {
  if (practice || context === 'practice') return 'practice';
  if (context === 'event') return 'story';
  return 'challenge';
}

export type MinigameKind = 'minigame' | 'engine' | 'pack' | 'feature';

export type MinigameDef = {
  id: string;
  kind: MinigameKind;
  /** Surfaces this module can be played from. */
  modes: PlayMode[];
  /** Server `game` key when this module submits a ranked run. */
  leaderboardId?: string;
  /** Device/orientation/input needs. Enforced by minigame-core; omitted means no restrictions. */
  compatibility?: CompatibilityProfile;
};

const registry = sharedSlot('registry', () => new Map<string, MinigameDef>());

/** Identity helper so every minigame, engine, and pack registers through this module. */
export function defineMinigame<T extends MinigameDef>(def: T): T {
  registry.set(def.id, def);
  return def;
}

export function minigameDef(id: string): MinigameDef | undefined {
  return registry.get(id);
}

/** Declared profile, or `{}` (all defaults) when the module has none or is not registered yet. */
export function profileFor(id: string): CompatibilityProfile {
  return registry.get(id)?.compatibility ?? EMPTY_PROFILE;
}

const EMPTY_PROFILE: CompatibilityProfile = {};
