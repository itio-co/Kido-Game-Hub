import {
  applyLetter,
  cloneCross,
  cloneJig,
  cloneSlide,
  crossCorrect,
  firstFreePiece,
  freshCross,
  freshJig,
  freshSlide,
  hintFill,
  hintSelect,
  isJigBoard,
  jigProfile,
  jigProfileForLabel,
  placeHint,
  pickCrossCell,
  practiceDifficulty,
  practiceSetup,
  puzzleOf,
  selectPiece,
  startCross,
  startJigsaw,
  starCount,
  starText,
  stepBlock,
  type CrossState,
  type JigBoard,
  type JigState,
  type SlideState,
} from './puzzles';
import { openWithOpener } from './opener.ts';
import type {
  CaseFlow,
  FlowAction,
  FlowProgress,
  FlowSpot,
  PuzzleKey,
  ScreenId,
  ScreenRegistry,
} from './types';
import type { NavContext } from '../../lib/types';
import { replayEventRun } from './replay';
import { t, getLocale } from '../../lib/i18n';
import { localizedField } from '../../lib/localized';
import { storyField, storyList } from './storyText';
import { flowDifficulty } from '../../lib/flowDifficulty';
import { practiceGroup, type PracticeFilter } from './types';
import {
  CASE_KEY_ID,
  CASE_PHOTO_ID,
  FAN_STICKER_ID,
  isKeepableItem,
  canSolveCase,
  catalogCodes,
  countedEvidence,
  allowHouseMapTravel,
  houseMapGate,
  houseMapUnlocked,
  mapUnlockNeedsPersist,
  showHouseMapButton as houseMapButtonVisible,
} from './progress';
import { hasClockRewind, slotUnlocked, unlockCodes } from './rewindPower';
import { enqueueNotice, flushNotice } from './noticeQueue';
import {
  GRANDMA_WIN,
  caseStage,
  grandmaDialogueSlug,
  isGrandmaStageSlug,
  normalizeCaseState,
  openBoxBag,
  showPhotoBag,
  type CaseStage,
  type CaseViolation,
} from './caseState';
import { tapFanEgg } from '../../lib/eggs';
import { endingIdFor, primaryEventId } from './story';
import { resetShellScroll } from './scrollShell';
import { playModeFromContext, type PlayMode } from '../minigame-core/framework';
import { bestKey, readBest, recordBest, type WinResult } from '../minigame-core/result';
import { reportWin } from '../minigame-core/report';
import { cleanAchievements, hasFirstClear, withFirstClear, type AchievementGrant } from '../gamification/firstClear';
import { cardListed, cardUnlocked as cardIsUnlocked, isGodOnlyLab, lockKind } from './practiceUnlock';
import { recordPracticePlay } from './practiceRecent.ts';
import { appStorage } from '../../lib/deployment';
import { isLabGame } from '../../lib/labGames';
import {
  historyForHub,
  isEventRunActive,
  isEventRunScreen,
  restoreEventScroll,
  resumeEventScreen,
  shouldConfirmLeave,
  snapshotEventScroll,
  type ScrollShot,
} from './leaveEvent';
import { centralShareUrl, copyTextWhenReady } from '../share/challengeRoom';

export type TalkChoice = { title: string; run: () => void };
export type Talk = { who: string; text: string; choices: TalkChoice[]; notice?: boolean };
export type NoteInspect = { front: string; back?: string; side?: 'front' | 'back' };

const EVENT_CASE_SCREENS = new Set<ScreenId>([
  'house-map', 'living-room', 'study', 'kitchen', 'kitchen-close', 'table', 'tray',
  'grandma', 'uncle', 'star-box', 'crossword', 'jigsaw', 'slide', 'notebook', 'case-board', 'album',
]);

/**
 * The Kitchen close-up (`kitchen-close`) was removed: its E06 spots moved onto the wide Kitchen.
 * Saves parked there (screen or back history) resume in `kitchen` instead of a blank page.
 */
const REMOVED_SCREENS: Partial<Record<ScreenId, ScreenId>> = { 'kitchen-close': 'kitchen' };
function remapRemovedScreen(id: ScreenId): ScreenId {
  return REMOVED_SCREENS[id] ?? id;
}

const PUZZLE_SCREEN: Record<PuzzleKey, ScreenId> = {
  cross: 'crossword',
  jig: 'jigsaw',
  slide: 'slide',
};

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/** Keep a loading dialog on screen long enough to register as feedback. */
const LOADING_MIN_MS = 200;

export function createFlow(onSave: (progress: FlowProgress) => void) {
  let flow = $state<CaseFlow | null>(null);
  let registry = $state<ScreenRegistry | null>(null);
  let ready = $state(false);
  let screen = $state<ScreenId>('player-room');
  let history = $state<ScreenId[]>([]);
  let fading = $state(false);
  /** Shared loading dialog for slow scene transitions. */
  let loading = $state(false);
  let selected = $state<string | null>(null);
  let hintSpot = $state<string | null>(null);
  let toastText = $state<string | null>(null);
  /** The toast belongs in the bottom message area (locked rooms). */
  let toastLow = $state(false);
  /** House map floor on screen. */
  let mapFloor = $state<1 | 2>(1);
  let lastHint = $state<string | null>(null);
  let runEventId = $state<string | null>(null);
  let talk = $state<Talk | null>(null);
  let note = $state<NoteInspect | null>(null);
  let pendingNotices = $state<string[]>([]);
  let overlay = $state<null | 'calendar' | 'clock' | 'day' | 'bag' | 'trip-summary' | 'storage'>(null);
  let slot = $state<'yesterday' | 'afternoon' | 'now'>('now');
  let evidence = $state<string[]>([]);
  let solved = $state(false);
  let deduced = $state(false);
  let reward = $state(false);
  let poster = $state(false);
  let caseDone = $state(false);
  let cleared = $state(false);
  let talkSlug = $state<string | null>(null);
  let eggReveal = $state(false);
  let difficulty = $state('medium');
  let played = $state<string[]>([]);
  /** Permanent first-clear achievements (gamification 1.1.0), e.g. 'first-clear:cross'. Survive a replay like `played`. */
  let achievements = $state<string[]>([]);
  let seen = $state<string[]>([]);
  let levels = $state<FlowProgress['levels']>({ cross: [], jig: [], slide: [] });
  let practice = $state(false);
  /** Sticky: set by practice-corner entry; cleared only when entering hub/event. */
  let practiceRun = $state(false);
  let context = $state<NavContext>('hub');
  let lvGame = $state<PuzzleKey>('cross');
  let lvN = $state(1);
  let category = $state<PracticeFilter>('all');
  let page = $state(0);
  let hints = $state(0);
  let hintTier = $state(0);
  let hintGoal = $state(-1);
  let cross = $state<CrossState>(freshCross());
  let jig = $state<JigState>(freshJig());
  let jigCompleting = false;
  let winResult = $state<WinResult | null>(null);
  let winProceed: (() => Promise<void>) | null = null;
  let puzzleClockStart = $state<number | null>(null);
  let puzzleClockFrozen = $state<number | null>(null);
  let slide = $state<SlideState>(freshSlide());
  let snap = $state<{ cross: CrossState; jig: JigState; slide: SlideState } | null>(null);
  let picks = $state<(string | null)[]>([null, null, null]);
  let proof = $state<(string | null)[]>([null, null, null]);
  let marks = $state<number[]>([0, 0, 0]);
  let toastTimer = 0;
  let hintTimer = 0;
  let mapPulseTimer = 0;
  let mapUnlockPulse = $state(false);
  let bag = $state<string[]>([]);
  let storage = $state<string[]>([]);
  let tripLoot = $state<string[]>([]);
  let clearedPuzzles = $state<string[]>([]);
  let bagPulse = $state(false);
  let bagFreshId = $state<string | null>(null);
  let bagPulseTimer = 0;
  let repaired = $state<CaseViolation[]>([]);
  let leaveConfirm = $state(false);
  let leaveDest = $state<ScreenId>('event-select');
  let leaveRunEnter = true;
  let allowLeave = false;
  let completionLeave = false;
  let savedScroll: ScrollShot[] = [];
  let resumeScreen: ScreenId | null = null;

  function mapIsUnlocked(): boolean {
    return houseMapUnlocked(flow, evidence);
  }

  function isPuzzleScreen(id: string): boolean {
    return id === 'crossword' || id === 'jigsaw' || id === 'slide';
  }

  function puzzleGame(): 'cross' | 'jig' | 'slide' {
    if (screen === 'crossword') return 'cross';
    if (screen === 'jigsaw') return 'jig';
    return 'slide';
  }

  function startPuzzleClock(): void {
    puzzleClockStart = Date.now();
    puzzleClockFrozen = null;
  }

  function freezePuzzleClock(): void {
    if (puzzleClockStart != null && puzzleClockFrozen == null) {
      puzzleClockFrozen = Math.max(0, Date.now() - puzzleClockStart);
    }
  }

  function puzzleElapsedMs(now = Date.now()): number {
    if (puzzleClockFrozen != null) return puzzleClockFrozen;
    if (puzzleClockStart == null) return 0;
    return Math.max(0, now - puzzleClockStart);
  }

  function currentBestKey(): string {
    return bestKey(puzzleGame(), difficulty, practice ? lvN : undefined);
  }

  function puzzleBestMs(): number | null {
    if (winResult?.bestMs != null) return winResult.bestMs;
    return readBest(currentBestKey())?.timeMs ?? null;
  }

  function offerWin(proceed: () => Promise<void>): void {
    if (winResult) return;
    freezePuzzleClock();
    const timeMs = puzzleElapsedMs();
    const stars = starCount(hints);
    const game = puzzleGame();
    const rec = recordBest(currentBestKey(), timeMs, stars);
    reportWin(game);
    winProceed = proceed;
    winResult = {
      game,
      gameLabel: t(`challenge.game.${game}`),
      difficulty: practice ? t('event.practiceLevel', { n: lvN }) : t(`challenge.diff.${flowDifficulty(difficulty)}`),
      stars,
      timeMs,
      bestMs: rec.current.timeMs,
      previousBestMs: rec.previous?.timeMs ?? null,
      isNewRecord: rec.isNewRecord,
      hints,
    };
  }

  async function confirmWin(): Promise<void> {
    const proceed = winProceed;
    winResult = null;
    winProceed = null;
    // Let the portaled win dialog unmount before the next scene mounts.
    // Destroying that node in the same turn as the scene swap left the
    // destination blank on iOS (map-piece tray, Uncle Mek).
    await wait(0);
    if (proceed) await proceed();
  }

  function use(nextFlow: CaseFlow, nextRegistry: ScreenRegistry, saved: FlowProgress | null): void {
    flow = nextFlow;
    registry = nextRegistry;
    const catalog = catalogCodes(nextFlow);
    const gate = houseMapGate(nextFlow);
    const report = normalizeCaseState(
      {
        evidence: saved?.evidence ?? [],
        bag: saved?.bag,
        solved: saved?.solved,
        deduced: saved?.deduced,
        caseDone: saved?.caseDone,
        poster: saved?.poster,
        mapUnlocked: saved?.mapUnlocked,
        talkSlug: saved?.nav?.talkSlug,
      },
      catalog,
      gate,
    );
    evidence = report.evidence;
    solved = report.solved;
    deduced = report.deduced;
    repaired = report.violations;
    reward = saved?.reward ?? false;
    difficulty = flowDifficulty(saved?.difficulty);
    played = [...(saved?.played ?? [])];
    achievements = cleanAchievements(saved?.achievements);
    seen = [...(saved?.seen ?? [])];
    levels = {
      cross: [...(saved?.levels.cross ?? [])],
      jig: [...(saved?.levels.jig ?? [])],
      slide: [...(saved?.levels.slide ?? [])],
    };
    poster = report.poster;
    caseDone = report.caseDone;
    cleared = saved?.cleared === true || report.caseDone;
    ready = true;
    if (saved?.nav?.screen) {
      const navScreen = remapRemovedScreen(saved.nav.screen as ScreenId);
      const navSchema = typeof saved.nav.schema === 'number' ? saved.nav.schema : 0;
      slot = saved.nav.slot ?? 'now';
      page = saved.nav.page ?? 0;
      if (saved.nav.lvGame === 'cross' || saved.nav.lvGame === 'jig' || saved.nav.lvGame === 'slide') {
        lvGame = saved.nav.lvGame;
      }
      if (typeof saved.nav.lvN === 'number' && saved.nav.lvN > 0) lvN = saved.nav.lvN;

      // schema < 2 (0.5.3–0.5.7): never resume mid-puzzle / inferred-event chrome.
      if (navSchema < 2) {
        screen = 'player-room';
        history = [];
        context = 'hub';
        practice = false;
        practiceRun = false;
        talkSlug = null;
      } else {
        screen = navScreen;
        history = ((saved.nav.history as ScreenId[]) ?? []).map(remapRemovedScreen);
        practice = saved.nav.practice === true;
        if (saved.nav.context === 'hub' || saved.nav.context === 'event' || saved.nav.context === 'practice') {
          context = saved.nav.context;
        } else if (practice || navScreen === 'practice' || navScreen === 'level-map') {
          context = 'practice';
        } else {
          context = 'hub';
          practice = false;
        }
        practiceRun = context === 'practice';
        if (context === 'event') runEventId = primaryEventId(flow);
        // Stranded puzzle with no practice flag → hub (never fake event).
        if (
          (navScreen === 'crossword' || navScreen === 'jigsaw' || navScreen === 'slide')
          && context !== 'event'
          && !practice
        ) {
          screen = 'player-room';
          history = [];
          context = 'hub';
          practiceRun = false;
        }
        if (screen === navScreen) {
          queueMicrotask(() => {
            if (report.talkSlug) openDialogue(report.talkSlug);
            else enter(navScreen);
          });
        }
      }
    }
    if (isEventRunActive({ context, practice, practiceRun, caseDone }) && !isEventRunScreen(screen)) {
      screen = resumeEventScreen({ context, practice, practiceRun, caseDone, screen, history });
    }
    // A save written before the leave cleared the stack can sit on the event
    // list with the abandoned run still in history. Drop that run now.
    let hubHistoryCleaned = false;
    if (context === 'hub') {
      const cleaned = historyForHub(screen, history);
      const same = cleaned.length === history.length && cleaned.every((item, i) => item === history[i]);
      if (!same) {
        history = cleaned;
        hubHistoryCleaned = true;
      }
    }
    bag = report.bag;
    storage = [...(saved?.storage ?? [])];
    tripLoot = [...(saved?.tripLoot ?? [])];
    clearedPuzzles = [...(saved?.clearedPuzzles ?? [])];
    // The button reads the jigsaw evidence, not the saved flag. Write the flag when a real
    // win predates it, and clear a true flag that has no such evidence (visits and other clues do not count).
    if (hubHistoryCleaned || report.changed || (gate && mapUnlockNeedsPersist(saved?.mapUnlocked, mapIsUnlocked()))) persist();
    if (screen === 'jigsaw') jig = startJigsaw(difficulty);
    if (screen === 'crossword') cross = startCross(flowDifficulty(difficulty), Date.now());
    if (isPuzzleScreen(screen)) {
      startPuzzleClock();
      queueMicrotask(() => announceMinigameHud());
    }
    queueMicrotask(() => armEventGuard());
  }

  const scene = $derived(flow?.scenes.find((item) => item.screen === screen) ?? null);
  const status = $derived(registry?.screens.find((item) => item.screen === screen)?.status ?? 'demo');
  const title = $derived(locField(registry?.screens.find((item) => item.screen === screen), 'title') || t('event.myRoom'));

  function persist(): void {
    onSave({
      evidence: [...evidence],
      solved,
      deduced,
      reward,
      difficulty,
      played: [...played],
      achievements: [...achievements],
      seen: [...seen],
      levels: { cross: [...levels.cross], jig: [...levels.jig], slide: [...levels.slide] },
      poster,
      caseDone,
      cleared,
      mapUnlocked: houseMapGate(flow) ? mapIsUnlocked() : undefined,
      bag: [...bag],
      storage: [...storage],
      tripLoot: [...tripLoot],
      clearedPuzzles: [...clearedPuzzles],
      nav: {
        screen,
        history: [...history],
        slot,
        page,
        talkSlug,
        context,
        schema: 2,
        practice,
        lvGame,
        lvN,
      },
    });
  }

  /** feature:back-stack (set by the app from the policy): device back steps one screen back inside an event. */
  let backStack = false;

  function eventLeaveState() {
    return { context, practice, practiceRun, caseDone, screen };
  }

  function armEventGuard(): void {
    if (typeof window === 'undefined') return;
    if (!isEventRunActive(eventLeaveState())) return;
    const state = window.history.state;
    if (state && typeof state === 'object' && (state as { nesEventGuard?: boolean }).nesEventGuard) return;
    window.history.pushState({ nesEventGuard: true }, '', window.location.href);
  }

  function clearEventGuard(): void {
    if (typeof window === 'undefined') return;
    const state = window.history.state;
    if (state && typeof state === 'object' && (state as { nesEventGuard?: boolean }).nesEventGuard) {
      window.history.replaceState(null, '', window.location.href);
    }
  }

  function requestLeave(dest: ScreenId, opts?: { runEnter?: boolean }): boolean {
    if (allowLeave || completionLeave) return false;
    if (!shouldConfirmLeave(eventLeaveState(), dest, { isCompletion: completionLeave })) return false;
    resumeScreen = screen;
    savedScroll = typeof document !== 'undefined' ? snapshotEventScroll(document) : [];
    leaveDest = dest;
    leaveRunEnter = opts?.runEnter ?? true;
    leaveConfirm = true;
    return true;
  }

  function cancelLeave(): void {
    leaveConfirm = false;
    const stay = resumeScreen ?? screen;
    if (screen !== stay) {
      allowLeave = true;
      void go(stay, true, false).finally(() => { allowLeave = false; });
    }
    if (typeof document !== 'undefined') {
      const shots = savedScroll;
      requestAnimationFrame(() => restoreEventScroll(document, shots));
    }
    armEventGuard();
  }

  async function confirmLeave(): Promise<void> {
    const dest = leaveDest;
    const runEnter = leaveRunEnter;
    leaveConfirm = false;
    resetEventRun();
    clearEventGuard();
    allowLeave = true;
    // The run is over. Keep only the hub prefix (event list → player room).
    // replace so go() does not push the cutscene or ending we are leaving.
    history = historyForHub(dest, history);
    try {
      await go(dest, true, dest !== 'uncle' && runEnter);
    } finally {
      allowLeave = false;
    }
  }

  function attemptSwipeLeave(): void {
    if (leaveConfirm) return;
    if (screen === 'cutscene' || screen === 'ending-comic') return;
    const prev = history[history.length - 1];
    if (!prev) return;
    requestLeave(prev);
  }

  function bindLeaveGuard(): () => void {
    if (typeof window === 'undefined') return () => {};
    armEventGuard();
    const onPop = () => {
      if (allowLeave || completionLeave) return;
      if (!isEventRunActive(eventLeaveState())) return;
      window.history.pushState({ nesEventGuard: true }, '', window.location.href);
      // feature:back-stack: the device back gesture is the same one step as the in-app Back (previous screen),
      // not a jump out of the event. Nothing to step back to (first screen): keep the old leave confirm.
      if (backStack && history.length > 0 && screen !== 'cutscene' && screen !== 'ending-comic') {
        void stepBack();
        return;
      }
      requestLeave('event-select', { runEnter: false });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }

  function pulseBag(id?: string): void {
    bagPulse = true;
    bagFreshId = id ?? null;
    window.clearTimeout(bagPulseTimer);
    bagPulseTimer = window.setTimeout(() => { bagPulse = false; bagFreshId = null; }, 2600);
  }

  function setMapFloor(floor: 1 | 2): void {
    mapFloor = floor;
    selected = null;
  }

  function showToast(text: string, low = false): void {
    if (!text) return;
    toastText = text;
    toastLow = low;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastText = null;
    }, 2200);
  }

  function minigameHudLine(): string {
    if (screen === 'jigsaw') {
      const profile = isJigBoard(jig)
        ? jigProfile(jig.profileId, jig.version)
        : jigProfileForLabel(difficulty);
      const n = isJigBoard(jig) ? jig.cols * jig.rows : profile.cols * profile.rows;
      return t('jigsaw.hud', {
        n,
        rotation: t(`jigsaw.rotation.${profile.rotation}`),
        hints,
      });
    }
    if (screen === 'crossword' || screen === 'slide') {
      const hud = locField(flow?.games.find((item) => item.game === (screen === 'slide' ? 'slide' : 'crossword')), 'hud');
      return t('event.hudHints', { hud, n: hints });
    }
    return '';
  }

  function announceMinigameHud(): void {
    const line = minigameHudLine();
    if (line) showToast(line);
  }

  function has(code: string): boolean {
    return evidence.includes(code);
  }

  function evidenceMessage(code: string, hadClock: boolean): string {
    const ready = !hadClock && hasClockRewind(flow?.slots, evidence);
    const base = t('evidence.got', { code });
    return ready ? `${base} · ${t('time.clockReady')}` : base;
  }

  function presentBottom(text: string): void {
    talk = {
      who: '',
      text,
      notice: true,
      choices: [{ title: t('note.close'), run: dismissTalk }],
    };
  }

  function announceBottom(text: string): void {
    const busy = !!talk || !!note;
    const next = enqueueNotice(busy, pendingNotices, text);
    pendingNotices = next.pending;
    if (next.show) presentBottom(next.show);
  }

  function dismissTalk(): void {
    talk = null;
    talkSlug = null;
    flushBottom();
  }

  function flushBottom(): void {
    const next = flushNotice(!!talk || !!note, pendingNotices);
    pendingNotices = next.pending;
    if (next.show) presentBottom(next.show);
  }

  function takeEvidence(code: string): string | null {
    if (has(code)) return null;
    const hadClock = hasClockRewind(flow?.slots, evidence);
    evidence = [...evidence, code];
    persist();
    return evidenceMessage(code, hadClock);
  }

  function addEvidence(code: string): void {
    const message = takeEvidence(code);
    if (message) announceBottom(message);
  }

  function showPowerHint(text: string): void {
    announceBottom(text);
  }

  /** True while GOD is active (the shell sets it from the GOD float's own condition). Lab cards list and open only then. */
  let labAccess = $state(false);
  /** Feature-flag actions the player holds (spots with flag / unlessFlag on the house map). */
  let flags = $state<string[]>([]);
  const spotFlagOk = (item: { flag?: string; unlessFlag?: string }) => (!item.flag || flags.includes(item.flag)) && (!item.unlessFlag || !flags.includes(item.unlessFlag));
  const unlockState = () => ({ played, achievements, god: labAccess });

  /** Practice menu: a first clear opens the card; saves from before 0.9.2 keep their `played` unlocks. */
  function cardUnlocked(card: { game: string; slug: string; future: boolean }): boolean {
    return cardIsUnlocked(card, unlockState(), isLabGame);
  }

  function cardVisible(card: { game: string; slug: string; future: boolean }): boolean {
    return cardListed(card, unlockState(), isLabGame);
  }

  /** The LAB badge: a GOD-only lab card, shown only to GOD. */
  function cardIsLab(card: { game: string }): boolean {
    return labAccess && isGodOnlyLab(card.game, isLabGame);
  }

  /**
   * Store a first-clear achievement from the minigame-core hook. Idempotent. A story puzzle also opens its first
   * practice level (level 1 two stars) exactly as entering it used to.
   */
  function addFirstClear(grant: AchievementGrant): void {
    // Before the saved flow is loaded persist() would overwrite the save with empty progress; the caller retries on the next clear.
    if (!ready) throw new Error('flow not ready');
    const next = withFirstClear(achievements, grant.game);
    if (!next.granted) return;
    achievements = next.achievements;
    if (grant.game === 'cross' || grant.game === 'jig' || grant.game === 'slide') {
      const row = levels[grant.game].slice();
      row[0] = Math.max(row[0] ?? 0, 2);
      levels = { ...levels, [grant.game]: row };
    }
    persist();
  }

  /**
   * Put a keepable item (for example a sticker awarded by the item module) into room storage.
   * Idempotent. Throws if the flow is not ready, same as addFirstClear, so the caller can retry.
   */
  function addKeepable(id: string): boolean {
    if (!ready) throw new Error('flow not ready');
    if (!id || storage.includes(id) || bag.includes(id)) return false;
    storage = [...storage, id];
    persist();
    return true;
  }

  function gameTitle(game: string): string {
    const card = flow?.practice.find((item) => item.game === game);
    return (card ? locField(card, 'title') : '') || game;
  }

  function progressStage(): CaseStage {
    return caseStage({ solved, deduced, poster, caseDone });
  }

  function resolveGrandmaEntry(slug: string): string {
    if (!isGrandmaStageSlug(slug)) return slug;
    return grandmaDialogueSlug(progressStage());
  }

  function openDialogue(slug: string): void {
    slug = resolveGrandmaEntry(slug);
    const found = flow?.dialogues.find((item) => item.slug === slug);
    if (!found) return;
    talkSlug = slug;
    talk = {
      who: locField(found, 'who'),
      text: locField(found, 'text'),
      choices: found.choices.map((choice) => ({
        title: locField(choice, 'title'),
        run: () => {
          talk = null;
          talkSlug = null;
          persist();
          if (choice.next) openDialogue(choice.next);
          else if (choice.action) void perform(choice.action);
          else flushBottom();
        },
      })),
    };
    persist();
  }

  function locField(entity: unknown, field: string): string {
    return storyField(entity, field, getLocale(), t);
  }

  function locList(entity: unknown, field: string): string[] {
    return storyList(entity, field, getLocale(), t);
  }


  function openLines(who: string, lines: string[], index = 0): void {
    const last = index >= lines.length - 1;
    talk = {
      who,
      text: lines[index] ?? '',
      choices: [
        last
          ? { title: t('note.close'), run: dismissTalk }
          : { title: t('event.continue'), run: () => openLines(who, lines, index + 1) },
      ],
    };
  }

  function puzzleCleared(id: string): boolean {
    return clearedPuzzles.includes(id);
  }

  function markPuzzleCleared(id: string): void {
    if (clearedPuzzles.includes(id)) return;
    clearedPuzzles = [...clearedPuzzles, id];
  }

  function enter(next: ScreenId): void {
    const found = flow?.scenes.find((item) => item.screen === next);
    if (!found) return;
    if (next === 'uncle') {
      if (puzzleCleared('crossword')) {
        const message = takeEvidence('E03');
        openDialogue('flow/dialogue/mek-thanks');
        if (message) announceBottom(message);
        return;
      }
      if (found.enter) openDialogue(found.enter);
      return;
    }
    const slug = found.enter;
    if (slug) openDialogue(slug);
  }

  async function withLoading(task: () => Promise<void>): Promise<void> {
    if (loading) return;
    loading = true;
    const started = Date.now();
    try {
      await task();
    } finally {
      const left = LOADING_MIN_MS - (Date.now() - started);
      if (left > 0) await wait(left);
      loading = false;
    }
  }

  async function stepBack(): Promise<void> {
    if (winResult) return;
    if (leaveConfirm) { cancelLeave(); return; }
    if (talk) { talk = null; return; }
    if (overlay) { overlay = null; return; }
    // A hub screen must not walk back into a case the player already left.
    if (context === 'hub') history = historyForHub(screen, history);
    const prev = history[history.length - 1];
    if (!prev) { showToast(t('event.alreadyHere')); return; }
    if (requestLeave(prev)) return;
    history = history.slice(0, -1);
    if (prev === 'player-room' || prev === 'level-map') endPractice();
    if (prev === 'player-room' || prev === 'event-select') {
      context = 'hub';
      practice = false;
      practiceRun = false;
    } else if (prev === 'practice' || prev === 'level-map') {
      context = 'practice';
      practiceRun = true;
    }
    await go(prev, true, prev !== 'uncle');
  }

  async function go(next: ScreenId, replace = false, runEnter = true, opts?: { fade?: boolean }): Promise<void> {
    // Wait out an in-flight fade instead of dropping the navigation (practice list
    // used void go() then immediate openLevel, which previously no-op'd).
    if (fading) {
      let guard = 0;
      while (fading && guard < 40) {
        await wait(50);
        guard += 1;
      }
    }
    if (requestLeave(next, { runEnter })) return;
    if (next === 'house-map' && !allowHouseMapTravel(mapIsUnlocked())) {
      showToast(t('toast.mapLocked'));
      return;
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const useFade = opts?.fade !== false && !loading && !reduce;
    if (useFade) {
      fading = true;
      await wait(300);
    }
    try {
      if (!replace && next !== screen) history = [...history, screen];
      if (next === 'crossword' && next !== screen) {
        const diff = (practice || practiceRun || context === 'practice')
          ? practiceDifficulty(lvN)
          : flowDifficulty(difficulty);
        cross = startCross(diff, Date.now());
      }
      screen = next;
      if (next === 'study') mapFloor = 2;
      else if (next === 'living-room' || next === 'kitchen' || next === 'kitchen-close') mapFloor = 1;
      selected = null;
      overlay = null;
      talk = null;
      if (next === 'player-room' || next === 'event-select') {
        context = 'hub';
        practice = false;
        practiceRun = false;
      } else if (
        practiceRun
        || next === 'practice'
        || next === 'level-map'
        || (context === 'practice' && (next === 'crossword' || next === 'jigsaw' || next === 'slide'))
      ) {
        // Practice-corner stack always wins over EVENT_CASE_SCREENS (crossword etc.).
        context = 'practice';
        practiceRun = true;
        if (next === 'crossword' || next === 'jigsaw' || next === 'slide') {
          practice = true;
        }
      } else if (next === 'cutscene' || next === 'difficulty' || next === 'ending-comic' || EVENT_CASE_SCREENS.has(next)) {
        context = 'event';
        practice = false;
        practiceRun = false;
      }
      if (runEnter) enter(next);
      persist();
      armEventGuard();
      if (isPuzzleScreen(next)) announceMinigameHud();
      await wait(30);
    } finally {
      // A throw after the veil goes up must not leave the scene invisible.
      fading = false;
      // Continue focuses a button inside the win dialog; iOS scrolls the frame to reveal it.
      if (typeof document !== 'undefined') resetShellScroll();
    }
  }

  async function perform(action: FlowAction): Promise<void> {
    if (action.type === 'go') {
      if (action.screen === 'study' && screen === 'case-board') {
        history = ['living-room'];
        await go('study', true);
        return;
      }
      await go(action.screen);
      return;
    }
    if (action.type === 'toast') {
      showToast(locField(action, 'text'));
      return;
    }
    if (action.type === 'locked') {
      showToast(locField(action, 'text'), true);
      return;
    }
    if (action.type === 'open-event') {
      openWithOpener(action.eventId);
      return;
    }
    if (action.type === 'floor') {
      setMapFloor(action.floor);
      return;
    }
    if (action.type === 'evidence') {
      const message = takeEvidence(action.evidence);
      openLines(locField(action, 'who'), [locField(action, 'text')]);
      if (message) announceBottom(message);
      return;
    }
    if (action.type === 'inspect-note') {
      const message = action.evidence ? takeEvidence(action.evidence) : null;
      const back = locField(action, 'back');
      note = { front: locField(action, 'front'), back: back || undefined, side: 'front' };
      if (message) announceBottom(message);
      return;
    }
    if (action.type === 'dialogue') {
      openDialogue(action.dialogue);
      return;
    }
    if (action.type === 'lines') {
      const message = action.evidence ? takeEvidence(action.evidence) : null;
      openLines(locField(action, 'who'), locList(action, 'lines'));
      if (message) announceBottom(message);
      return;
    }
    if (action.type === 'clock') {
      if (!hasClockRewind(flow?.slots, evidence)) {
        showPowerHint(t('time.clockNeedClue'));
        return;
      }
      overlay = 'clock';
      return;
    }
    if (action.type === 'calendar') {
      overlay = 'calendar';
      return;
    }
    if (action.type === 'minigame') {
      hints = 0;
      if (action.screen === 'jigsaw') ensureJigBoard();
      if (action.screen === 'crossword') cross = startCross(flowDifficulty(difficulty), Date.now());
      jigCompleting = false;
      startPuzzleClock();
      await go(action.screen);
      return;
    }
    if (action.type === 'box-lock') {
      if (solved) {
        showToast(t('event.boxOpenedAlready'));
        return;
      }
      if (!bag.includes(CASE_KEY_ID)) {
        openLines(t('event.who.mali'), [t('event.boxLockedTalk')]);
        return;
      }
      hints = 0;
      jigCompleting = false;
      startPuzzleClock();
      await go('slide');
      return;
    }
    if (action.type === 'home') {
      reward = true;
      caseDone = true;
      cleared = true;
      talk = null;
      talkSlug = null;
      context = 'hub';
      practice = false;
      practiceRun = false;
      persist();
      history = [];
      completionLeave = true;
      allowLeave = true;
      const loot = [...new Set([...bag, ...tripLoot])].filter(isKeepableItem);
      tripLoot = loot;
      try {
        await go('player-room', true, false);
      } finally {
        completionLeave = false;
        allowLeave = false;
      }
      if (loot.length) overlay = 'trip-summary';
      showToast(t('toast.caseComplete'));
      return;
    }
    if (action.type === 'take-poster') {
      if (poster || bag.includes(CASE_PHOTO_ID)) {
        showToast(t(poster ? 'toast.photoShown' : 'toast.photoHeld'));
        return;
      }
      bag = openBoxBag(bag);
      pulseBag(CASE_PHOTO_ID);
      persist();
      showToast(t('toast.photoAwarded'));
      return;
    }
    if (action.type === 'show-photo') {
      const given = showPhotoBag(bag);
      if (!given.shown) {
        showToast(t('toast.needPhoto'));
        return;
      }
      bag = given.bag;
      poster = true;
      persist();
      showToast(t('toast.photoShown'));
      openDialogue(GRANDMA_WIN);
      return;
    }
    if (action.type === 'ending-comic') {
      page = 0;
      talk = null;
      talkSlug = null;
      await go('ending-comic', false, false);
      return;
    }
    if (action.type === 'egg-fan') {
      const result = tapFanEgg();
      if (result.unlocked) {
        eggReveal = true;
        showToast(t('toast.eggFound'));
      } else if (result.state.fanSticker) {
        eggReveal = true;
      } else {
        showToast('…');
      }
      return;
    }
  }

  function unmetGoal() {
    return (
      flow?.goals.find((goal) => {
        if (goal.code === 'table') return !has('E01') || !has('E02');
        if (goal.code === 'tray') return !has('E04');
        if (goal.code === 'mek') return !has('E03');
        if (goal.code === 'deduce') return !deduced;
        if (goal.code === 'box') return !solved;
        return true;
      }) ?? flow?.goals[flow.goals.length - 1]
    );
  }

  function hintToast(text: string): void {
    lastHint = text;
    showToast(text);
  }

  function exploreHint(): void {
    const goal = unmetGoal();
    if (!goal || !flow) return;
    const index = flow.goals.indexOf(goal);
    if (hintGoal !== index) {
      hintGoal = index;
      hintTier = 0;
    }
    hintTier = Math.min(hintTier + 1, 2);
    if (hintTier === 1) {
      hintToast(t('event.hintGoRoom', { room: locField(goal, 'room') }));
      return;
    }
    const here = scene?.spots.find((item) => {
      if (item.when !== 'always' && item.when !== slot) return false;
      const titles = [localizedField(item, 'title', 'th'), localizedField(item, 'title', 'en')];
      const objects = [localizedField(goal, 'object', 'th'), localizedField(goal, 'object', 'en')];
      return titles.some((title) => objects.some((object) => title && object && (title.includes(object) || object.includes(title))));
    });
    if (here && screen === goal.at) {
      hintSpot = here.id;
      window.clearTimeout(hintTimer);
      hintTimer = window.setTimeout(() => {
        hintSpot = null;
      }, 2500);
      hintToast(t('event.hintTap', { title: locField(here, 'title') }));
      return;
    }
    hintToast(t('event.hintGoTap', { room: locField(goal, 'room'), object: locField(goal, 'object') }));
  }

  function setContext(next: NavContext): void {
    context = next;
    if (next !== 'practice') {
      // leaving practice mode clears the practice puzzle flag
      // (practice list itself uses context==='practice' with practice===false)
    }
    if (next === 'hub' || next === 'event') {
      // keep practice boolean managed by start/endPractice
    }
  }

  function endPractice(): void {
    if (snap) {
      cross = cloneCross(snap.cross);
      jig = cloneJig(snap.jig);
      slide = cloneSlide(snap.slide);
      snap = null;
    }
    practice = false;
  }

  function startPractice(game: PuzzleKey, level: number): void {
    if (!snap) snap = { cross: cloneCross(cross), jig: cloneJig(jig), slide: cloneSlide(slide) };
    practiceSetup(game, level, cross, jig, slide);
    cross = cloneCross(cross);
    jig = cloneJig(jig);
    slide = cloneSlide(slide);
  }

  /** Start a board for the case difficulty, or keep an in-progress one of the same profile. */
  function ensureJigBoard(): void {
    if (isJigBoard(jig)) {
      const total = jig.cols * jig.rows;
      const inProgress = jig.placed.length > 0 && jig.placed.length < total;
      if (inProgress) return;
    }
    jig = startJigsaw(difficulty);
  }

  async function finishPracticeLevel(): Promise<void> {
    const stars = starCount(hints);
    const row = levels[lvGame].slice();
    row[lvN - 1] = Math.max(row[lvN - 1] ?? 0, stars);
    levels = { ...levels, [lvGame]: row };
    persist();
    showToast(t('event.levelStars', { n: lvN, stars: '⭐'.repeat(stars) }));
    endPractice();
    history = history.slice(0, -1);
    await go('level-map', true, false);
  }

  async function onSlideWin(): Promise<void> {
    offerWin(async () => {
      if (practice) {
        await finishPracticeLevel();
        return;
      }
      solved = true;
      bag = openBoxBag(bag);
      pulseBag(CASE_PHOTO_ID);
      showToast(t('toast.photoAwarded'));
      history = ['study', 'star-box'];
      await go('album', true);
    });
  }

  function puzzleHint(): void {
    hints += 1;
    if (hints > 1) announceMinigameHud();
    if (hints === 1) {
      if (screen === 'crossword') showToast(t('event.hint.crossword'));
      else if (screen === 'jigsaw') showToast(t('event.hint.jigsaw'));
      else showToast(t('event.hint.slide'));
      if (screen === 'crossword') { cross = hintSelect(cross); return; }
      if (screen === 'jigsaw') {
        if (isJigBoard(jig)) {
          const free = firstFreePiece(jig);
          jig = free ? selectPiece(jig, free.id) : jig;
        } else {
          jig = { ...jig, sel: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].find((index) => !jig.placed.includes(index)) ?? null };
        }
      }
      return;
    }
    if (screen === 'crossword') {
      cross = hintFill(cross);
      return;
    }
    if (screen === 'jigsaw') {
      if (isJigBoard(jig)) jig = placeHint(jig);
      else {
        const index = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].find((item) => !jig.placed.includes(item));
        if (index !== undefined) jig = { placed: [...jig.placed, index], sel: null };
      }
      return;
    }
    const move = stepBlock(slide, slide.A.r < 2 ? 'A' : 'K');
    slide = cloneSlide(slide);
    if (move === 'win') void onSlideWin();
  }

  const spots = $derived.by(() => {
    if (!scene) return [];
    const hasFloors = !!scene.floors;
    return scene.spots.filter((item) => {
      if (item.when !== 'always' && item.when !== slot) return false;
      if (item.slug === 'flow/star-box/lock' && solved) return false;
      if (hasFloors && item.floor && item.floor !== mapFloor) return false;
      if (!spotFlagOk(item)) return false;
      return true;
    });
  });

  const subtitle = $derived.by(() => {
    if (screen === 'event-select') return t('event.tapCard');
    // comic pages: the dots in the panel's bottom bar are the page indicator (no extra pill over the caption)
    if (screen === 'cutscene' || screen === 'ending-comic') return '';
    if (screen === 'difficulty') return t('event.pickDifficultyBody');
    if (screen === 'practice') return '';
    if (screen === 'level-map') return practice ? '' : t('event.passToUnlock');
    if (screen === 'notebook') return t('hud.evidence', { n: countedEvidence(catalogCodes(flow), evidence).length, total: catalogCodes(flow).length || 4 });
    if (screen === 'case-board') return '';
    if (screen === 'crossword' || screen === 'jigsaw' || screen === 'slide') {
      // Persistent footer pill became a short-lived toast (announceMinigameHud).
      return '';
    }
    if (!scene || !flow) return '';
    if (screen === 'star-box' && solved) {
      const found = countedEvidence(catalogCodes(flow), evidence).length;
      return `${t('box.opened')} · ${t('hud.evidence', { n: found, total: catalogCodes(flow).length || 4 })}`;
    }
    if (solved && !poster && !caseDone && bag.includes(CASE_PHOTO_ID)) {
      return `${t('hud.takePoster')} · ${t('hud.evidence', { n: countedEvidence(catalogCodes(flow), evidence).length, total: catalogCodes(flow).length || 4 })}`;
    }
    const slotTitle = locField(flow.slots.find((item) => item.slot === slot), 'title');
    const clock = (scene.timed || slot !== 'now') && slotTitle ? `⏳ ${slotTitle} · ` : '';
    const found = countedEvidence(catalogCodes(flow), evidence).length;
    const floor = scene.floors?.find((item) => item.floor === mapFloor);
    const hud = floor ? locField(floor, 'hud') : locField(scene, 'hud');
    return `${clock}${hud} · ${t('hud.evidence', { n: found, total: catalogCodes(flow).length || 4 })}`;
  });

  function resetEventRun(): void {
    const next = replayEventRun({
      evidence,
      bag,
      solved,
      deduced,
      reward,
      poster,
      caseDone,
      cleared,
      difficulty,
      played,
      seen,
      levels,
      page,
      slot,
      hints,
      hintTier,
      hintGoal,
      cross,
      jig,
      slide,
      snap,
      picks,
      proof,
      marks,
      talk,
      talkSlug,
      overlay,
      selected,
      hintSpot,
      toastText,
      eggReveal,
      mapUnlockPulse,
      bagPulse,
    }, { cross: freshCross(), jig: freshJig(), slide: freshSlide() });
    const keepables = [...new Set([...bag, ...tripLoot])].filter(isKeepableItem);
    storage = [...new Set([...storage, ...keepables])];
    tripLoot = [];
    clearedPuzzles = [];
    evidence = next.evidence;
    bag = next.bag;
    solved = next.solved;
    deduced = next.deduced;
    reward = next.reward;
    poster = next.poster;
    caseDone = next.caseDone;
    cleared = next.cleared;
    difficulty = next.difficulty;
    page = next.page;
    slot = next.slot;
    hints = next.hints;
    hintTier = next.hintTier;
    hintGoal = next.hintGoal;
    cross = next.cross;
    jig = next.jig;
    slide = next.slide;
    snap = next.snap;
    picks = next.picks;
    proof = next.proof;
    marks = next.marks;
    talk = null;
    talkSlug = next.talkSlug;
    overlay = next.overlay;
    selected = next.selected;
    hintSpot = next.hintSpot;
    toastText = next.toastText;
    eggReveal = next.eggReveal;
    mapUnlockPulse = next.mapUnlockPulse;
    bagPulse = next.bagPulse;
    bagFreshId = null;
    window.clearTimeout(toastTimer);
    window.clearTimeout(hintTimer);
    window.clearTimeout(mapPulseTimer);
    window.clearTimeout(bagPulseTimer);
    toastTimer = 0;
    hintTimer = 0;
    mapPulseTimer = 0;
    bagPulseTimer = 0;
    winResult = null;
    winProceed = null;
    puzzleClockStart = null;
    puzzleClockFrozen = null;
    jigCompleting = false;
  }

  return {
    get ready() { return ready; },
    get flow() { return flow; },
    use,
    get screen() { return screen; },
    get fading() { return fading; },
    get loading() { return loading; },
    runWithLoading: withLoading,
    get selected() { return selected; },
    get hintSpot() { return hintSpot; },
    get toastText() { return toastText; },
    get lastHint() { return lastHint; },
    get runEventId() { return runEventId; },
    get toastLow() { return toastLow; },
    get mapFloor() { return mapFloor; },
    setMapFloor,
    get note() { return note; },
    flipNote() { if (note) note = { ...note, side: note.side === 'front' ? 'back' : 'front' }; },
    closeNote() { note = null; flushBottom(); },
    get talk() { return talk; },
    get overlay() { return overlay; },
    get slot() { return slot; },
    get evidence() { return evidence; },
    get solved() { return solved; },
    get deduced() { return deduced; },
    get reward() { return reward; },
    get poster() { return poster; },
    get caseDone() { return caseDone; },
    get cleared() { return cleared; },
    get mapUnlocked() { return mapIsUnlocked(); },
    get bag() { return bag; },
    get bagPulse() { return bagPulse; },
    get bagFreshId() { return bagFreshId; },
    get canSolve() { return canSolveCase(catalogCodes(flow), evidence); },
    get stateCheck() {
      const gate = houseMapGate(flow);
      const stage = progressStage();
      return {
        stage,
        grandmaDialogue: grandmaDialogueSlug(stage),
        houseMap: gate ? (mapIsUnlocked() ? 'unlocked' : 'locked') : 'ungated',
        houseMapEvidence: gate,
        violations: normalizeCaseState({
          evidence,
          bag,
          solved,
          deduced,
          poster,
          caseDone,
          mapUnlocked: gate ? mapIsUnlocked() : undefined,
        }, catalogCodes(flow), gate).violations,
        repaired,
      };
    },
    get evidenceTotal() { return catalogCodes(flow).length || 4; },
    /** Bottom-bar house map. Same rule on every scene that sets `map`. */
    get showHouseMapButton() {
      return houseMapButtonVisible({ context, sceneHasMap: scene?.map === true, flow, evidence });
    },
    get mapUnlockPulse() { return mapUnlockPulse; },
    get eggReveal() { return eggReveal; },
    get difficulty() { return difficulty; },
    get played() { return played; },
    get achievements() { return achievements; },
    cardUnlocked,
    cardVisible,
    cardIsLab,
    get labAccess() { return labAccess; },
    setLabAccess(next: boolean) { labAccess = next; },
    setFlags(next: string[]) { flags = next; },
    spotFlagOk,
    addFirstClear,
    addKeepable,
    gameTitle,
    get seen() { return seen; },
    get levels() { return levels; },
    get practice() { return practice; },
    get context() { return context; },
    /** Practice map, story case, or the online challenge shell. */
    get playMode(): PlayMode {
      return playModeFromContext(context, practice || practiceRun);
    },
    /** สมุดคดี + event status: only when nav.context was positively set to event. */
    get showCaseUi() {
      return context === 'event' && !practice && !practiceRun && EVENT_CASE_SCREENS.has(screen);
    },
    enterPractice() {
      context = 'practice';
      practiceRun = true;
      practice = false;
      void go('practice');
    },
    get lvGame() { return lvGame; },
    get lvN() { return lvN; },
    get category() { return category; },
    get page() { return page; },
    get hints() { return hints; },
    get winResult() { return winResult; },
    puzzleElapsedMs,
    puzzleBestMs,
    confirmWin,
    get cross() { return cross; },
    get jig() { return jig; },
    get slide() { return slide; },
    get picks() { return picks; },
    get proof() { return proof; },
    get marks() { return marks; },
    get scene() { return scene; },
    get spots() { return spots; },
    get status() { return status; },
    get title() { return title; },
    get subtitle() { return subtitle; },
    get history() { return history; },
    get leaveConfirm() { return leaveConfirm; },
    confirmLeave,
    cancelLeave,
    attemptSwipeLeave,
    bindLeaveGuard,
    starText: () => starText(hints),
    showToast,
    exploreHint,
    closeTalk() { talk = null; talkSlug = null; persist(); },
    get storage() { return storage; },
    get tripLoot() { return tripLoot; },
    openStorage() { overlay = 'storage'; },
    confirmTrip() {
      storage = [...new Set([...storage, ...tripLoot])];
      bag = bag.filter((id) => !tripLoot.includes(id));
      tripLoot = [];
      overlay = null;
      persist();
    },
    closeOverlay() { overlay = null; },
    async go(next: ScreenId) { await go(next); },
    openHouseMap() { void go('house-map'); },
    back: stepBack,
    setBackStack(on: boolean) { backStack = on; },
    /** True while an event run owns the device back (the leave guard) so the app does not add its own entry. */
    get leaveGuardActive() { return isEventRunActive(eventLeaveState()); },
    tapSpot(spot: FlowSpot) {
      selected = null;
      void perform(spot.action);
    },
    clearSpot() { selected = null; },
    openEvent(eventId: string) {
      const event = flow?.events.find((item) => item.eventId === eventId);
      if (!event) return;
      if (openWithOpener(eventId)) return;
      if (event.unlockAfter) {
        showToast(cleared && event.unlockAfter === primaryEventId(flow) ? t('event.comingSoon') : locField(event, 'lockedHint') || t('event.stillLocked'));
        return;
      }
      resetEventRun();
      context = 'event';
      runEventId = eventId;
      practice = false;
      practiceRun = false;
      void go('cutscene');
    },
    nextPage() {
      if (screen === 'ending-comic') {
        const pages = flow?.pages.filter((item) => item.eventId === endingIdFor(primaryEventId(flow))) ?? [];
        if (page < pages.length - 1) {
          page += 1;
          persist();
          return;
        }
        void perform({ type: 'home' });
        return;
      }
      const pages = flow?.pages.filter((item) => item.eventId === primaryEventId(flow)) ?? [];
      if (page < pages.length - 1) {
        page += 1;
        void go('cutscene', true, false);
        return;
      }
      void go('difficulty');
    },
    prevPage() {
      if (page <= 0) {
        const prev = history[history.length - 1] ?? 'event-select';
        requestLeave(prev);
        return;
      }
      page -= 1;
      if (screen === 'ending-comic') {
        persist();
        return;
      }
      void go('cutscene', true, false);
    },
    skipCutscene() {
      if (loading) return;
      if (screen === 'ending-comic') {
        void withLoading(async () => {
          await perform({ type: 'home' });
        });
        return;
      }
      if (!cleared) return; // first play: intro not skippable
      void withLoading(async () => {
        // Hold the dialog over the comic first so the tap is obvious, then
        // switch without the 300ms blank fade. Difficulty itself is instant.
        await wait(LOADING_MIN_MS);
        await go('difficulty', false, true, { fade: false });
      });
    },
    skipIntro() {
      if (!cleared) return;
      void go('difficulty');
    },
    skipToMap() {
      if (!cleared) return;
      context = 'event';
      practice = false;
      practiceRun = false;
      history = ['player-room', 'event-select'];
      void go(mapIsUnlocked() ? 'house-map' : 'living-room', true, false);
    },
    closeEgg() {
      if (!storage.includes(FAN_STICKER_ID) && !bag.includes(FAN_STICKER_ID)) {
        bag = [...bag, FAN_STICKER_ID];
        tripLoot = [...new Set([...tripLoot, FAN_STICKER_ID])];
        pulseBag(FAN_STICKER_ID);
        persist();
        showToast(t('toast.stickerKept'));
      }
      eggReveal = false;
    },
    jumpEndingComic() {
      poster = true;
      solved = true;
      bag = bag.filter((id) => id !== CASE_KEY_ID && id !== CASE_PHOTO_ID);
      page = 0;
      context = 'event';
      practice = false;
      practiceRun = false;
      void go('ending-comic', true, false);
    },
    pickDifficulty(name: string) {
      difficulty = flowDifficulty(name);
      context = 'event';
      practice = false;
      practiceRun = false;
      persist();
      showToast(t('event.levelSet', { name: t(`challenge.diff.${flowDifficulty(name)}`) }));
      // Fresh event entry lands in living room; house map stays via แผนผังบ้าน.
      history = ['player-room', 'event-select'];
      void go('living-room', true, false);
    },
    setCategory(next: PracticeFilter | string) { category = next === 'lab' ? 'lab' : practiceGroup(next); },
    async openPractice(slug: string) {
      const card = flow?.practice.find((item) => item.slug === slug);
      if (!card) return;
      if (card.future || card.game === 'ex' || card.game === 'fan' || card.game === 'photobox' || !cardUnlocked(card)) {
        showToast(card.future || card.caseNo === 'soon'
          ? t('event.comingSoonDash', { title: locField(card, 'title') })
          : lockKind(card) === 'challenge'
            ? t('event.lockedFromChallenge')
            : t('event.lockedFromCase', { n: card.caseNo }));
        return;
      }
      context = 'practice';
      practiceRun = true;
      seen = seen.includes(slug) ? seen : [...seen, slug];
      recordPracticePlay(appStorage, slug);
      if (card.game === 'stirfry' || card.game === 'piano' || card.game === 'typing' || card.game === 'typist' || card.game === 'stirfry-grandma' || card.route) {
        persist();
        window.location.hash = card.route ?? `#/play/${card.game}`;
        return;
      }
      if (card.game === 'cross' || card.game === 'jig' || card.game === 'slide') lvGame = card.game;
      persist();
      await go('level-map');
    },
    async copyPracticeLink(slug: string) {
      const card = flow?.practice.find((item) => item.slug === slug);
      const path = card?.route ?? `#/practice/${encodeURIComponent(slug)}`;
      const url = `${window.location.origin}${window.location.pathname}${path}`;
      // Start the clipboard write inside the tap (Safari drops writes made after an awaited fetch).
      const shortUrl = centralShareUrl(url, card?.game || 'practice');
      try {
        await copyTextWhenReady(shortUrl);
        showToast(t('event.linkCopied'));
      } catch {
        showToast(await shortUrl);
      }
    },
    async openLevel(index: number) {
      const row = levels[lvGame];
      const open = index === 0 || (row[index - 1] ?? 0) > 0;
      if (!open) { showToast(t('event.passPrevious')); return; }
      lvN = index + 1;
      context = 'practice';
      practiceRun = true;
      practice = true;
      hints = 0;
      startPractice(lvGame, lvN);
      jigCompleting = false;
      startPuzzleClock();
      await go(PUZZLE_SCREEN[lvGame]);
    },
    pickCell(id: string, dir?: 'across' | 'down') { cross = pickCrossCell(cross, id, dir); },
    typeLetter(letter: string) {
      const next = applyLetter(cross, letter);
      cross = next;
      if (practice && crossCorrect(next.fill, puzzleOf(next))) void this.submitCross();
    },
    async submitCross() {
      if (!crossCorrect(cross.fill, puzzleOf(cross))) { showToast(t('event.crossWrong')); return; }
      offerWin(async () => {
        if (practice) { await finishPracticeLevel(); return; }
        markPuzzleCleared('crossword');
        const message = takeEvidence('E03');
        history = history.slice(0, -1);
        await go('uncle', true, false);
        openDialogue('flow/dialogue/mek-thanks');
        if (message) announceBottom(message);
      });
    },
    pickPiece(index: number) {
      jig = isJigBoard(jig) ? selectPiece(jig, index) : { ...jig, sel: index };
    },
    placePiece(index: number) {
      if (jig.sel === index) jig = { ...jig, placed: [...jig.placed, index], sel: null };
      else if (jig.sel !== null) showToast(t('event.jigWrong'));
    },
    setJig(next: JigBoard) { jig = next; },
    async finishJigsaw() {
      if (winResult) return;
      if (screen !== 'jigsaw') return;
      if (jigCompleting) return;
      offerWin(async () => {
        if (practice) { await finishPracticeLevel(); return; }
        if (jigCompleting) return;
        jigCompleting = true;
        const gate = houseMapGate(flow);
        const firstUnlock = gate !== null && !has(gate);
        addEvidence(gate ?? 'E04');
        if (firstUnlock) {
          showToast(t('toast.mapUnlocked'));
          mapUnlockPulse = true;
          window.clearTimeout(mapPulseTimer);
          mapPulseTimer = window.setTimeout(() => { mapUnlockPulse = false; }, 2600);
        }
        history = history.slice(0, -1);
        await go('tray', true, false);
        openDialogue('flow/dialogue/map-clue');
      });
    },
    async tapBlock(name: 'A' | 'B' | 'K') {
      const move = stepBlock(slide, name);
      slide = cloneSlide(slide);
      if (move === 'win') await onSlideWin();
      else if (!move) showToast(t('event.slideStuck'));
    },
    puzzleHint,
    pickAnswer(index: number, value: string) {
      const next = picks.slice();
      next[index] = value;
      picks = next;
      const marked = marks.slice();
      marked[index] = 0;
      marks = marked;
    },
    pickProof(index: number, code: string) {
      const next = proof.slice();
      next[index] = code;
      proof = next;
      const marked = marks.slice();
      marked[index] = 0;
      marks = marked;
    },
    gradeCase() {
      let hint: string | null = null;
      if (!flow) return;
      const nextMarks = flow.questions.map((question, index) => {
        const rightAnswer = picks[index] === question.right;
        const rightProof = question.evidence.includes(proof[index] ?? '');
        if (!hint && !(rightAnswer && rightProof)) hint = rightAnswer ? t('event.proofMismatch') : locField(question, 'hint');
        return rightAnswer && rightProof ? 1 : -1;
      });
      marks = nextMarks;
      if (hint) openLines(t('event.who.mali'), [hint]);
      else {
        deduced = true;
        if (!solved && !bag.includes(CASE_KEY_ID)) {
          bag = [...bag, CASE_KEY_ID];
          pulseBag(CASE_KEY_ID);
          showToast(t('toast.keyAwarded'));
        }
        persist();
        openDialogue('flow/dialogue/deduce-ok');
      }
    },
    chooseSlot(next: 'yesterday' | 'afternoon' | 'now') {
      const found = flow?.slots.find((item) => item.slot === next);
      if (!found) return;
      if (!slotUnlocked(found.unlockBy, evidence)) {
        showPowerHint(locField(found, 'hint') || t('time.slotLocked'));
        return;
      }
      overlay = null;
      slot = next;
      if (screen !== 'living-room') void go('living-room', true, false);
      showToast(`⏳ ${locField(found, 'title')}`);
    },
    openDayTravel() {
      if (!flow?.calendarTravel) {
        showPowerHint(t('time.calendarPowerWeak'));
        return;
      }
      overlay = 'day';
    },
    hasClockRewind() { return hasClockRewind(flow?.slots, evidence); },
    slotUnlocked(unlockBy: string | string[] | null) { return slotUnlocked(unlockBy, evidence); },
    openBag() { overlay = 'bag'; },
  };
}

export type FlowSession = ReturnType<typeof createFlow>;
