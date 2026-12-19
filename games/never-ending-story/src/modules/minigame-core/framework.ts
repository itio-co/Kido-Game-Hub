/** Pure framework entry (no Svelte, no cloud sync). Safe for the Worker via re-exports of ruleset math. */
export {
  RULESET_SRC,
  canonicalRuleset,
  parseRuleset,
  pinVersion,
  resolveRuleset,
  supportedKeys,
  type ModulePin,
  type ModuleRules,
  type RulesetBad,
  type RulesetOk,
  type RulesetResolution,
} from './ruleset';
export { nextPhase, type PhaseEvent, type RunPhase } from './lifecycle';
export { RULESET_SRC as RULESET_SEGMENT, minigameRoute, seededPath, withChallenger } from './share';
export { gameCopy } from './copy';
export { defineMinigame, playModeFromContext, minigameDef, profileFor, type MinigameDef, type MinigameKind, type PlayMode } from './define';
export {
  SCENE_PORTRAIT_PROFILE,
  compatibilityIssues,
  isCompatible,
  issueAfterBypass,
  orientationBypassActive,
  orientationAppliesTo,
  orientationOf,
  primaryIssue,
  resolveProfile,
  displayModeOf,
  currentDisplayMode,
  shouldApplyOrientationLock,
  createOrientationLockSession,
  restoreFreeOrientation,
  tryLockOrientation,
  tryUnlockOrientation,
  type DisplayMode,
  type DeviceType,
  type CompatEnv,
  type CompatibilityIssue,
  type CompatibilityProfile,
  type InputNeed,
  type OrientationNeed,
  type ResolvedProfile,
  type ScreenOrientationKind,
} from './compatibility';
export {
  b64url,
  decodeRun,
  emptyRun,
  encodeRun,
  packRun,
  tagFor,
  unb64url,
  unpackRun,
  type ChallengeRunPb,
} from './runProto';
