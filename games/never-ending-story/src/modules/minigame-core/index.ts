/** Public entry. Client games import from here. The Worker keeps using ruleset math through src/lib/ruleset.ts. */
export {
  installDialogKeyboard,
  readVisibleFrame,
  keyboardInset,
  shouldLift,
  liftMetrics,
  isTextInput,
  findKeyboardDialog,
  VISIBLE_FRAME_EVENT,
  VISIBLE_FRAME_KEY,
  LIFT_INSET_MIN,
  type VisibleFrame,
  type FrameHost,
  type Box,
  type LiftMetrics,
} from './dialogKeyboard';
export * from './framework';
export { reportWin, submitFinishedRun } from './report';
export { recordClear, setFirstClearStore, peekFirstClearPage, takeFirstClearPage, type FirstClearStore } from './firstClear';
export { publishResult, onMinigameResult, clearMinigameResultHandlers, type MinigameResultEvent, type MinigameResultHandler } from './resultEvent';
export { default as FirstClearPage } from './FirstClearPage.svelte';
export { default as RulesetBanner } from './RulesetBanner.svelte';
export { default as UnsupportedRuleset } from './UnsupportedRuleset.svelte';
export { default as WinResultDialog } from './WinResultDialog.svelte';
export { default as MinigameHost } from './MinigameHost.svelte';
export { default as GameStatusBar } from './GameStatusBar.svelte';
export { default as GamePlayHeader } from './GamePlayHeader.svelte';
export { default as HowToCard } from './HowToCard.svelte';
export { default as LabDialog } from './LabDialog.svelte';
export { default as MinigameSettingsSheet } from './MinigameSettingsSheet.svelte';
export { default as LockWheel } from './LockWheel.svelte';
export {
  DEFAULT_DETENT_PX,
  DEFAULT_FRICTION,
  DEFAULT_MAX_COAST,
  wrapIndex,
  wrapPosition,
  nearestIndex,
  indexToValue,
  stepIndex,
  dragPosition,
  snapIndex,
  settleFromFlick,
  shortestDelta,
  type SettleOpts,
} from './lockWheel';
export { default as CompatibilityGate } from './CompatibilityGate.svelte';
export { default as StartCountdown } from './StartCountdown.svelte';
export {
  START_COUNTDOWN_STEPS,
  START_COUNTDOWN_STEP_MS,
  startCountdown,
  countdownStep,
  tickCountdown,
  tickGameClock,
  type StartCountdownStep,
  type StartCountdownState,
} from './startCountdown';
export { HOST_KEY, COMPAT_KEY, STATUS_BAR_KEY, MINIGAME_SETTINGS_KEY, type MinigameHostApi, type CompatStatus, type StatusBarApi, type PlayMeta, type MetroControl, type MinigameSettingsApi } from './host';
export { runNextRound, SPLASH_MIN_MS, STREAK_SETTLE_MS, type RoundStep } from './nextRound';
export {
  BEST_STORAGE_KEY,
  migrateBests,
  difficultyId,
  canonicalBestKey,
  DIFFICULTY_IDS,
  applyBest,
  applyBestScore,
  bestKey,
  formatScore,
  formatTime,
  parseBests,
  readBest,
  readBests,
  recordBest,
  recordBestScore,
  starsFromHints,
  type BestEntry,
  type DifficultyId,
  type BestStore,
  type WinResult,
} from './result';

export { default as ShareAction } from './ShareAction.svelte';
export {
  SHARE_EVERY_GAME_FLAG,
  shareEveryGameEnabled,
  setShareEveryGameEnabled,
  isShareEveryGameEnabled,
  registerWinShareHandler,
  getWinShareHandler,
  shouldAutoShare,
  type ResultSharePayload,
  type WinShareHandler,
} from './shareHook';
export {
  howtoCard, newRuleIds, rememberRuleIds, resolveRules, uniqueRuleIds,
  registerHowTo, howToSpec, rulesForLevel, cardForLevel, fullRulesForLevel, ruleLine,
  type HowToText, type HowToRule, type HowToSpec, type HowToCardKind, type HowToCard as HowToCardModel,
} from './howto';
export { readSeenRules, rememberSeenRules } from './howtoStore';
