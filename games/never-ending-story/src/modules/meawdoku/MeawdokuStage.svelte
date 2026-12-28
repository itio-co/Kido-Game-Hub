<script lang="ts">
  import plaTuUrl from './assets/platu-opt-2-clean.webp';
  import lobbyCatUrl from './assets/lobby-cat.webp';
  import catIconNormalUrl from './assets/cat-icon-normal.webp';
  import catIconHappyUrl from './assets/cat-icon-happy.webp';
  import catIconStartledUrl from './assets/cat-icon-startled.webp';
  import catIconSadUrl from './assets/cat-icon-sad.webp';
  import mateHappyUrl from './assets/mate-happy.webp';
  import mateStartledUrl from './assets/mate-startled.webp';
  import mateSadUrl from './assets/mate-sad.webp';

  import { getContext, onDestroy, onMount } from 'svelte';
  import { appStorage } from '../../lib/deployment';
  // item-bag 0.1.0: when the free per-board hints run out, the hint button spends หลอดไฟคำใบ้ from the shared bag.
  import { consumeHintBulb, hintBulbs, hintButtonState, onBagChange, settingsForHint, syncBag } from '../item-bag';
  import { getLocale, t } from '../../lib/i18n';
  import { FirstClearPage, LabDialog, ShareAction, STATUS_BAR_KEY, formatTime, getWinShareHandler, shareEveryGameEnabled, peekFirstClearPage, takeFirstClearPage, type StatusBarApi } from '../minigame-core';
  import { labPuzzle, tutorialPuzzle } from './boards.ts';
  import {
    applyStep, guidePath, guideStepNumber, guideWhere, lessonHint, pendingTargets, trialText, type LessonKind,
  } from './lesson.ts';
  import { colOf, rowOf } from './engine.ts';
  import {
    comboOn, comboOnCat, comboOnMistake, expireCombo, newCombo, pauseCombo, resumeCombo, type ComboState,
    comboLabelFor,
  } from './combo.ts';
  import { GAME_ID, finishRun } from './events.ts';
  import {
    TAP_MS, acceptHint, autoX, clearX, dragX, erase, highlights, hintsLeft, livesLeft, newRun, placeCat, runFacts,
    select, setMode, showHint, tick, toggleX, undo, type HintStep, type Run,
  } from './game.ts';
  import { DIFFICULTIES, SIZE, type Difficulty } from './generator.ts';
  import { MOTION, dur, motionOn } from './motion.ts';
  import { CAT_IDLE_MOTION_MS, isFreshPlacement, pickIdleDelayMs, pickRandomIdleMotion, pickRandomPlacedCat, type CatIdleMotion } from './catIdleAnim.ts';
  import { SparkleStars, WinCelebration, gridStagger, type EffectHandle } from '../effects';
  import { SoundButton, SoundSettingsControls, playSfx, startBgm, stopBgm, unlockAudio } from '../sound';
  import { MEAWDOKU_SOUND_PACK, registerMeawdokuSounds } from './soundPack.ts';

  /** Pastel cushion + spark tokens for the win confetti (values live in the theme module). */
  const WIN_CONFETTI_TOKENS = ['--mwd-c0', '--mwd-c1', '--mwd-c2', '--mwd-c3', '--mwd-c4', '--mwd-spark', '--mwd-apply'] as const;
  import { settingsFor, meawdokuProfiles, type MeawdokuSettings } from './profiles.ts';
  import { assignRegionColors } from './regionColors.ts';
  import manifest from './module.json';
  import { meawdokuChallengeId, parseMeawdokuChallengeHash, type MeawdokuChallenge } from './challengeLink.ts';
  import BoardLeaderboardSheet from './BoardLeaderboardSheet.svelte';
  import { percentileCopy, submitBoardScore, type BoardSubmitResult } from '../../lib/leaderboard';
  import type { PercentileCopy } from '../../lib/boardLeaderboard';
  import { formatScore, liveScore, scoreBreakdownFor, starChecklistFor, starConditionsFor, type ScoreLine, type SpeedTier, type StarCheck, type TimeBonusMode } from './ruleSets.ts';
  import { SeasonFishAlbum, SeasonFishReward, SeasonItemRewardScreen, SeasonLeftoverSummary, awardSeasonFish, drawRightsFromLives, onSeasonChange, refreshSeason, seasonAlbum, type SeasonFishAward } from '../season-fish';
  import { currentFishSeason } from '../season-fish/catalog.ts';
  import { parseStarBank, recordBoardStars, starsByDifficulty, totalStars, type StarBank } from './starBank.ts';
  import {
    buzz, playCatBad, playCatOk, playClearX, playDragX, playHintAccept, playHintCancel, playHintOpen,
    playLose, playLoseLife, playPlaceX, playRemoveX, playTap, playUndo, playWin, preloadSfx, resumeSfx, sfxEnabled, sfxPrepared,
  } from './sfx.ts';

  /** In-game cat art matching the Lobby mascot (lobby-cat.webp): head icons for board / HUD / dialogs, bust with paws for the companion. */
  const CAT_ICON: Record<string, string> = { normal: catIconNormalUrl, happy: catIconHappyUrl, startled: catIconStartledUrl, sad: catIconSadUrl };
  const MATE_ART: Record<string, string> = { normal: lobbyCatUrl, happy: mateHappyUrl, cheer: mateHappyUrl, startled: mateStartledUrl, sad: mateSadUrl };

  let { onExit, onResult, paused = false, backHandler = $bindable() }: {
    onExit: () => void; onResult?: (r: { won: boolean; stars: number; difficulty: Difficulty; board: number }) => void; paused?: boolean;
    /** The lab's exit path (top bar Back, rotate-gate exit): returns to the Lobby from a board, leaves the game from the Lobby. */
    backHandler?: () => void;
  } = $props();

  /** Top bar Back lives on the app status bar (LabHeader draws nothing); it steps back one level inside Meawdoku. */
  const statusBar = getContext<StatusBarApi | undefined>(STATUS_BAR_KEY);

  const PREFS_KEY = 'nes.meawdoku.lab.v1';
  const RUN_KEY = 'nes.meawdoku.run.v1';
  const CUSHION = ['var(--mwd-c0)', 'var(--mwd-c1)', 'var(--mwd-c2)', 'var(--mwd-c3)', 'var(--mwd-c4)', 'var(--mwd-c5)', 'var(--mwd-c6)', 'var(--mwd-c7)', 'var(--mwd-c8)', 'var(--mwd-c9)'];
  const RULE_CARDS = [
    { id: 'region', label: 'meawdoku.rule.region', dark: [0, 1, 2, 3, 6] },
    { id: 'line', label: 'meawdoku.rule.line', dark: [1, 3, 5, 7] },
    { id: 'touch', label: 'meawdoku.rule.touch', dark: [0, 1, 2, 3, 5, 6, 7, 8] },
  ] as const;
  const ruleCell = (i: number) => ({ x: 2 + (i % 3) * 12, y: 2 + Math.floor(i / 3) * 12 });
  type Prefs = { difficulty: Difficulty; profile: string; boards: Record<Difficulty, number>; starBest?: StarBank };
  type Saved = { run: Run; profile: string; pick: string; comboBonus?: number; maxCombo?: number };
  /** Older saved lesson boards have no lesson kind; they were free play, which is now the trial board. */
  const lessonOf = (p: Run['puzzle']): LessonKind | null => (p.tutorial ? p.lesson ?? 'trial' : null);
  type Phase = 'intro' | 'challenge' | 'building' | 'play' | 'end';
  type Fx = { id: number; kind: 'xin' | 'xout' | 'drag' | 'cat' | 'bad' | 'clear' | 'auto' | 'undo'; cells: number[]; focus: number };

  function readJson<T>(key: string): T | null {
    try { const s = appStorage.getItem(key); return s ? (JSON.parse(s) as T) : null; } catch { return null; }
  }
  function writeJson(key: string, v: unknown): void {
    try { if (v === null) appStorage.removeItem(key); else appStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ }
  }

  const stored = readJson<Prefs>(PREFS_KEY);
  let difficulty = $state<Difficulty>(stored && DIFFICULTIES.includes(stored.difficulty) ? stored.difficulty : 'easy');
  let pick = $state(stored?.profile ?? '');
  let boards = $state<Record<Difficulty, number>>({ easy: 1, normal: 1, hard: 1, ...(stored?.boards ?? {}) });
  let saved = $state<Saved | null>(readJson<Saved>(RUN_KEY));
  /**
   * Challenge link (#/challenge/meawdoku/<difficulty>/<board>): start that exact board straight away.
   * A challenge run never overwrites the device's saved lab run or lab prefs.
   */
  let challenge = $state<MeawdokuChallenge | null>(typeof location !== 'undefined' ? parseMeawdokuChallengeHash(location.hash) : null);
  /** Lobby 🏆: the selected difficulty + current board, as a Challenge when this session came from that Challenge link. */
  const lobbyIsChallenge = $derived(!!challenge && challenge.difficulty === difficulty && challenge.board === boards[difficulty]);
  let lbOpen = $state<{ challengeId: string; difficulty: Difficulty; board: number; isChallenge: boolean } | null>(null);
  function openLeaderboard(d: Difficulty, b: number, isChallenge: boolean): void {
    lbOpen = { challengeId: meawdokuChallengeId(d, b, isChallenge), difficulty: d, board: b, isChallenge };
  }
  /** Win-dialog standing for the finished board (null = loading or unavailable). */
  let standing = $state<{ challengeId: string; totalPlayers: number; rank: number | null; percentile: number | null } | null>(null);
  let standingState = $state<'idle' | 'loading' | 'ready' | 'offline'>('idle');
  let standingSeq = 0;
  const standingCopy = $derived<PercentileCopy | null>(standing ? percentileCopy(standing, {
    first: 'meawdoku.lb.first', rank: 'meawdoku.lb.rankOf', percentile: 'meawdoku.lb.higherThan',
  }) : null);
  async function reportWin(challengeId: string, score: number, meta: Record<string, number>): Promise<void> {
    const seq = ++standingSeq;
    standing = null; standingState = 'loading';
    const res: BoardSubmitResult | null = await submitBoardScore(challengeId, { score, tieBreaker: meta.timeSec ?? 0, meta });
    if (seq !== standingSeq) return;
    if (!res) { standingState = 'offline'; return; }
    standing = { challengeId, totalPlayers: res.totalPlayers, rank: res.rank, percentile: res.percentile };
    standingState = 'ready';
  }
  /**
   * Challenge Intro (nes-meawdoku-challenge-intro-card): a challenge link first shows the challenger's result
   * (stars, total score, clear time; never an itemised breakdown) with the game's identity and a Start button.
   * The board, and so the timer, starts only when the player presses Start.
   */
  let challengeFromOutside = challenge !== null;
  const challengeHasRecord = $derived(!!challenge && (challenge.score !== null || challenge.time !== null || challenge.stars !== null));
  /** Best stars per (difficulty, board); older saves without it start empty. */
  let starBest = $state<StarBank>(parseStarBank(stored?.starBest));
  const bankTotal = $derived(totalStars(starBest));
  const bankByDiff = $derived(starsByDifficulty(starBest));
  $effect(() => { if (!challenge) writeJson(PREFS_KEY, { difficulty, profile: pick, boards, starBest }); });

  let phase = $state<Phase>('intro');
  /** Win screen: the score breakdown sits collapsed under the total score and opens only when the player asks (reset on every new result). */
  let breakdownOpen = $state(false);
  // Season fish (season-fish 0.1.3, Revision 4): the batch of fish drawn from leftover ปลาทู lives. A win that drew fish
  // goes leftover summary («สรุปสิ่งที่เหลือ») → card draw (face-down cards flip one by one) → Score Summary (final, share).
  // A win with no fish goes straight to the Score Summary. seasonWinStep is decided synchronously in finish().
  let seasonAward = $state<SeasonFishAward | null>(null);
  let seasonWinStep = $state<'leftover' | 'cards' | 'summary'>('summary');
  let seasonRights = $state(0);
  let seasonSeq = 0;
  let seasonContinueWaiting = false;
  /** «ไปต่อ» on the leftover summary: open the cards, or wait the few ms until the local batch award resolves. */
  function continueFromLeftover(): void {
    if (seasonAward) { seasonContinueWaiting = false; seasonWinStep = 'cards'; }
    else seasonContinueWaiting = true;
  }
  let seasonAlbumOpen = $state(false);
  let seasonTick = $state(0);
  const seasonNow = currentFishSeason();
  const seasonProgress = $derived.by(() => { void seasonTick; return seasonAlbum(seasonNow).progress; });
  onMount(() => {
    const off = onSeasonChange(() => { seasonTick++; });
    void refreshSeason().then(() => { seasonTick++; });
    return off;
  });
  let run = $state<Run | null>(null);
  /** The board on screen was opened from a Challenge link (same difficulty + board as the link). */
  const runIsChallenge = $derived(!!challenge && !!run && !run.puzzle.tutorial && run.puzzle.difficulty === challenge.difficulty && (run.puzzle.board ?? 0) === challenge.board);
  let profileId = $state('');
  let settings = $state<MeawdokuSettings>(settingsFor('easy').values);
  let hint = $state<HintStep | null>(null);
  let msg = $state('');
  let result = $state<{ stars: number; score: number; timeBonus: number; timeBonusMode: TimeBonusMode; timeBonusTier: SpeedTier | null; lines: ScoreLine[]; won: boolean; tutorial: boolean; lesson: LessonKind | null; checks: StarCheck[]; delta: number } | null>(null);
  let fx = $state<Fx | null>(null);
  let sfxReady = $state(false);
  let boardEl = $state<HTMLDivElement | null>(null);
  /** Bumped for every fresh board from begin(); the center-out cushion stagger plays on each bump. */
  let introSeq = $state(0);
  $effect(() => {
    const seq = introSeq;
    const el = boardEl;
    if (!seq || !el || still) return;
    const size = Number(el.style.getPropertyValue('--n')) || undefined;
    const handle: EffectHandle = gridStagger(el.querySelectorAll<HTMLElement>('.mwd-cell'), { size, disabled: still });
    return () => handle.stop();
  });
  let fxId = 0;
  let endTimer = 0;
  let buildTimer = 0;
  /** Last single tap (hamdoku): a second tap on the same cell within TAP_MS becomes a cat. */
  let arm: { cell: number; at: number; before: Run } | null = null;
  let drag: { pointer: number; cells: number[]; erase: boolean; moved: boolean; origin: Run; x: number; y: number } | null = null;
  /** Movement below this (CSS px) is finger jitter, not a drag. */
  const DRAG_PX = 10;

  const preview = $derived(settingsFor(difficulty, pick || null));
  /** Star conditions shown in the rules sheet: the board's difficulty while playing, else the lobby pick. */
  const helpDiff = $derived<Difficulty>(phase !== 'intro' && run && !run.puzzle.tutorial ? run.puzzle.difficulty : difficulty);
  const helpStars = $derived(starConditionsFor(helpDiff));
  /** Combo guide in the rules sheet: the combo policy of the profile for the difficulty shown. */
  const helpCombo = $derived(settingsFor(helpDiff, phase !== 'intro' && run && !run.puzzle.tutorial ? profileId || null : pick || null).values);
  const profileChoices = $derived(meawdokuProfiles.list().filter((p) => !p.hidden));
  const n = $derived(run?.puzzle.size ?? SIZE[difficulty]);
  /** Palette slot for each region id, chosen so touching regions get clearly different cushion colours. */
  const cushionOf = $derived(run ? assignRegionColors(run.puzzle.regions, run.puzzle.size) : []);
  const hl = $derived(run ? highlights(run, settings) : null);
  const left = $derived(run ? hintsLeft(run, settings) : 0);
  /** item-bag: หลอดไฟคำใบ้ in the shared bag (client cache, refreshed from the server). */
  let bulbs = $state(hintBulbs());
  const hintBtn = $derived(hintButtonState(left, settings.maxHints, bulbs));
  /** The open hint preview came from a bag bulb (spent when the player accepts it). */
  let hintFromBag = $state(false);
  let hintBusy = $state(false);
  let offBag: (() => void) | null = null;
  const fish = $derived(run ? livesLeft(run, settings) : settings.lives === 'off' ? null : Number(settings.lives));
  /** Result summary split at " · " so each stat wraps as a whole ("เหลือปลาทู 3" never loses its number). */
  /** Thousand separators for every score shown (3,600). */
  const fmt = (v: number): string => Math.round(v).toLocaleString('en-US');

  // Combo + decay (nes-meawdoku-combo-decay). Kept beside the run: it is timed by the wall clock, not by the board.
  let combo = $state<ComboState>(newCombo());
  let comboNow = $state(0);
  let tabHidden = $state(false);
  let comboHeld = false;
  let comboRaf = 0;
  let popTimer = 0;
  let comboPop = $state<{ id: number; n: number } | null>(null);
  let comboPopId = 0;
  const comboPolicy = $derived({ comboDecaySec: settings.comboDecaySec ?? 0, comboStepPoints: settings.comboStepPoints ?? 50 });
  const comboVisible = $derived(!!run && phase === 'play' && run.status === 'play' && !run.puzzle.tutorial && combo.combo >= 1 && comboOn(comboPolicy));
  const comboFrozen = $derived(combo.pausedLeftMs !== null);
  const comboLabel = $derived(comboLabelFor(combo.combo));

  function comboLoop(): void {
    comboRaf = 0;
    if (!comboVisible || comboFrozen) return;
    comboNow = performance.now();
    const next = expireCombo(combo, comboNow);
    if (next !== combo) { combo = next; return; }
    comboRaf = requestAnimationFrame(comboLoop);
  }
  function kickCombo(): void {
    if (!comboRaf && typeof requestAnimationFrame === 'function') comboRaf = requestAnimationFrame(comboLoop);
  }
  function showPop(n: number): void {
    if (n <= 0) return;
    const id = ++comboPopId;
    comboPop = { id, n };
    window.clearTimeout(popTimer);
    popTimer = window.setTimeout(() => { if (comboPop?.id === id) comboPop = null; }, 900);
  }
  /** Hold the decay while the rules sheet, a hidden tab, the rotate overlay or the end of the game stops play. */
  function syncComboHold(): void {
    const hold = help || tabHidden || paused || phase !== 'play' || !run || run.status !== 'play';
    const now = performance.now();
    if (hold && !comboHeld) combo = pauseCombo(combo, now);
    else if (!hold && comboHeld) { combo = resumeCombo(combo, now); comboNow = now; }
    else if (!hold) { const next = expireCombo(combo, now); if (next !== combo) combo = next; }
    comboHeld = hold;
    if (!hold) kickCombo();
  }
  $effect(() => {
    void help; void tabHidden; void paused; void phase; void run?.status;
    syncComboHold();
  });
  function onVisibility(): void { tabHidden = document.visibilityState !== 'visible'; }

  const resultParts = $derived(!run || !result ? [] : (settings.lives === 'off'
    ? t('meawdoku.resultLineFree', { time: formatTime(run.elapsedMs), m: run.mistakes, h: run.hintsUsed })
    : t('meawdoku.resultLine', { time: formatTime(run.elapsedMs), m: run.mistakes, h: run.hintsUsed, life: fish ?? 0 })).split(' · '));
  /** Standard result share (ShareAction, behind feature:share-every-game): game, difficulty, board, stars, score, time, mistakes. */
  const sharePayload = $derived({
    module: GAME_ID,
    gameLabel: t('meawdoku.title'),
    stars: result?.stars,
    score: result?.score,
    timeMs: run?.elapsedMs,
    difficulty: run?.puzzle.difficulty,
    isLab: true,
    // Challenge link target: the share module turns this into #/challenge/meawdoku/<difficulty>/<board>.
    setting: run ? {
      schema: 1, module: GAME_ID, moduleVersion: manifest.version,
      variant: run.puzzle.difficulty, level: String(run.puzzle.board ?? 1),
    } : undefined,
    customText: run && result ? t('meawdoku.shareText', {
      game: t('meawdoku.title'), diff: t('meawdoku.diff.' + run.puzzle.difficulty), board: run.puzzle.board ?? 1,
      stars: result.stars, score: formatScore(result.score), time: formatTime(run.elapsedMs), m: run.mistakes,
    }) : undefined,
  });
  /** In-game Share (Challenge): share the current board (difficulty + board, no score yet). Hidden on the lesson board. */
  const boardSharePayload = $derived({
    module: GAME_ID,
    gameLabel: t('meawdoku.title'),
    difficulty: run?.puzzle.difficulty,
    isLab: true,
    setting: run ? {
      schema: 1, module: GAME_ID, moduleVersion: manifest.version,
      variant: run.puzzle.difficulty, level: String(run.puzzle.board ?? 1),
    } : undefined,
    customText: run ? t('meawdoku.shareBoardText', { diff: t('meawdoku.diff.' + run.puzzle.difficulty), board: run.puzzle.board ?? 1 }) : undefined,
  });
  const canShareBoard = $derived($shareEveryGameEnabled && !!getWinShareHandler());
  let boardSharing = $state(false);
  async function shareBoard(): Promise<void> {
    const handler = getWinShareHandler();
    if (!handler || boardSharing) return;
    boardSharing = true;
    try { await handler(boardSharePayload); } finally { boardSharing = false; }
  }
  const live = $derived(run ? (run.status === 'lost' ? 0 : liveScore(runFacts(run, profileId, settings, { comboBonusTotal: combo.comboBonusTotal, maxCombo: combo.maxCombo }))) : 0);
  const placed = $derived(run ? run.marks.reduce((n, m) => n + (m === 2 ? 1 : 0), 0) : 0);
  const clock = $derived(!run || settings.timer === 'hidden' ? '' : formatTime(run.elapsedMs));
  const still = $derived(!motionOn(settings.animations));
  /** Companion cat: cheers on a win, looks sad on a loss, reacts to the latest cat / mistake, else watches calmly. */
  const mascotMood = $derived(!run ? 'normal' : run.status === 'won' ? 'cheer' : run.status === 'lost' ? 'sad' : fx?.kind === 'bad' ? 'startled' : fx?.kind === 'cat' ? 'happy' : 'normal');
  const hear = (): boolean => sfxEnabled(settings.sound);
  const lessonKind = $derived(run ? lessonOf(run.puzzle) : null);
  const guided = $derived(lessonKind === 'guide');
  const trial = $derived(lessonKind === 'trial');
  const playing = $derived(!!run && phase === 'play' && run.status === 'play');
  /** Guided lesson: the hint-engine step the player must do now. */
  const guide = $derived(guided && playing && run ? lessonHint(run.puzzle, run.marks) : null);
  const guidePending = $derived(guide && run ? pendingTargets(guide, run.marks) : []);
  const guidePathStates = $derived(guided && run ? guidePath(run.puzzle) : []);
  const guideStep = $derived(run ? guideStepNumber(guidePathStates, run.marks) : 1);
  let guideNudge = $state('');
  /** Trial board: a words-only suggestion that follows the board. Never highlights a cushion. */
  const trialHint = $derived(trial && playing && run ? lessonHint(run.puzzle, run.marks) : null);
  const trialLine = $derived.by(() => {
    if (!trial || !playing || !run) return '';
    if (!trialHint) return t('meawdoku.trial.none');
    const text = trialText(trialHint, run.puzzle);
    return t(text.key, { ...text.params, color: getLocale() === 'en' ? text.params.colorEn : text.params.colorTh });
  });
  /** Spotlight on the board: a normal hint, or the current guided step. The trial board never sets it. */
  const spot = $derived(hint ?? guide);
  const spotPending = $derived(hint ? hint.targetCells : guidePending);

  function textOf(l: unknown, fallback: string): string {
    if (typeof l === 'string') return l;
    if (l && typeof l === 'object') { const o = l as { th?: string; en?: string }; return (getLocale() === 'en' ? o.en : o.th) || o.th || o.en || fallback; }
    return fallback;
  }
  /** Lobby caption under the difficulty switcher: size · lives · hints (the board number is on the Start button). */
  function lobbySpec(s: MeawdokuSettings, d: Difficulty): string {
    const lives = s.lives === 'off' ? t('meawdoku.rule.noLose') : t('meawdoku.rule.lives', { n: s.lives });
    const hints = s.maxHints === null ? t('meawdoku.rule.hintsUnlimited') : s.maxHints === 0 ? t('meawdoku.rule.hintsNone') : t('meawdoku.rule.hints', { n: s.maxHints });
    return `${t('meawdoku.size', { n: SIZE[d] })} · ${lives} · ${hints}`;
  }
  function warm(): void {
    preloadSfx();
    sfxReady = sfxPrepared();
  }
  function wake(): void { resumeSfx(); warm(); }

  function flash(kind: Fx['kind'], cells: number[], focus = cells[0] ?? -1, ms = 160): void {
    const id = ++fxId;
    fx = { id, kind, cells, focus };
    window.setTimeout(() => { if (fx?.id === id) fx = null; }, still ? 0 : ms);
  }
  function changed(prev: number[], next: number[]): number[] {
    const out: number[] = [];
    for (let i = 0; i < next.length; i++) if (next[i] !== prev[i]) out.push(i);
    return out;
  }
  function commit(next: Run): void {
    if (!run || next === run) return;
    const prev = run.marks;
    const cells = changed(prev, next.marks);
    const was = run.status;
    const gainedCat = cells.filter((i) => next.marks[i] === 2);
    noteCatChanges(prev, next.marks);
    const lostLife = next.mistakes > run.mistakes;
    run = next;
    const nowC = performance.now();
    if (lostLife) {
      combo = comboOnMistake(combo);
      const focus = cells[0] ?? next.selected;
      const shake = conflictOf(next, focus);
      flash('bad', shake, focus, 400);
      playCatBad(hear());
      playLoseLife(hear());
      if (settings.sound) playSfx('mistake', MEAWDOKU_SOUND_PACK);
      buzz(settings.haptics, 25);
    } else if (gainedCat.length) {
      const beforeCombo = combo;
      combo = comboOnCat(combo, comboPolicy, nowC, !!next.puzzle.tutorial || next.puzzle.board === 0);
      comboNow = nowC;
      if (combo !== beforeCombo && combo.lastStepBonus > 0) showPop(combo.lastStepBonus);
      kickCombo();
      flash('cat', gainedCat, gainedCat[0], 350);
      playCatOk(hear());
      if (settings.sound) playSfx('place', MEAWDOKU_SOUND_PACK);
      buzz(settings.haptics, 10);
    } else if (cells.some((i) => next.marks[i] === 0 && prev[i] === 1)) {
      flash('xout', cells.filter((i) => next.marks[i] === 0), cells[0], 100);
      playRemoveX(hear());
    } else if (cells.some((i) => next.marks[i] === 1)) {
      flash('xin', cells.filter((i) => next.marks[i] === 1), cells[0], 120);
      playPlaceX(hear());
      if (settings.sound) playSfx('markX', MEAWDOKU_SOUND_PACK);
    }
    if (was === 'play' && next.status !== 'play') finish();
  }
  function conflictOf(r: Run, cell: number): number[] {
    if (cell < 0) return [];
    const size = r.puzzle.size;
    const row = Math.floor(cell / size);
    const col = cell % size;
    const rg = r.puzzle.regions[cell];
    const out = [cell];
    for (let i = 0; i < r.marks.length; i++) {
      if (r.marks[i] !== 2) continue;
      const rr = Math.floor(i / size);
      const cc = i % size;
      if (rr === row || cc === col || r.puzzle.regions[i] === rg || (Math.abs(rr - row) <= 1 && Math.abs(cc - col) <= 1)) out.push(i);
    }
    return out;
  }

  function begin(d: Difficulty, board: number, lesson: LessonKind | null = null): void {
    difficulty = d;
    phase = 'building';
    hint = null; msg = ''; result = null; fx = null;
    warm();
    window.clearTimeout(buildTimer);
    buildTimer = window.setTimeout(() => {
      const p = lesson ? { ...tutorialPuzzle(), board: 0, tutorial: true, lesson } : { ...labPuzzle(d, board, pick || null), tutorial: false };
      guideNudge = '';
      const chosen = settingsFor(d, pick || null);
      profileId = chosen.id;
      settings = chosen.values;
      run = newRun(p);
      catPlacedAt.clear();
      combo = newCombo(); comboPop = null;
      phase = 'play';
      introSeq += 1;
      last = performance.now();
    }, 20);
  }
  function start(): void { wake(); playTap(hear()); begin(difficulty, boards[difficulty]); }
  /** Challenge Intro → the exact linked board; the run (and its timer) is created here, not when the link opened. */
  function startChallenge(): void {
    if (!challenge) return;
    wake(); playTap(hear());
    begin(challenge.difficulty, challenge.board);
  }
  /** Show the Challenge Intro for a link (no board is built, nothing is timed). */
  function showChallengeIntro(next: MeawdokuChallenge): void {
    window.clearTimeout(buildTimer);
    window.clearTimeout(endTimer);
    clearArm();
    drag = null;
    challenge = next;
    difficulty = next.difficulty;
    boards = { ...boards, [next.difficulty]: next.board };
    hint = null; msg = ''; result = null; fx = null; help = false; run = null;
    phase = 'challenge';
  }
  /**
   * Leave the challenge session for Meawdoku's own Lobby. The in-memory difficulty / board numbers go back to the
   * device's saved lab prefs, so the Lobby shows what the player had before opening the link.
   */
  function leaveChallenge(): void {
    challenge = null;
    difficulty = stored && DIFFICULTIES.includes(stored.difficulty) ? stored.difficulty : 'easy';
    boards = { easy: 1, normal: 1, hard: 1, ...(stored?.boards ?? {}) };
    toLobby();
  }
  function lesson(kind: LessonKind): void { wake(); playTap(hear()); begin(difficulty, boards[difficulty], kind); }
  function resume(): void {
    if (!saved) return;
    wake(); playTap(hear());
    const s = saved;
    run = s.run; pick = s.pick;
    combo = { ...newCombo(), comboBonusTotal: s.comboBonus ?? 0, maxCombo: s.maxCombo ?? 0 }; comboPop = null; difficulty = s.run.puzzle.difficulty;
    const chosen = settingsFor(difficulty, s.profile);
    profileId = chosen.id; settings = chosen.values;
    hint = null; msg = ''; result = null; guideNudge = '';
    phase = 'play';
    last = performance.now();
  }
  function finish(): void {
    if (!run) return;
    hint = null;
    seasonAward = null;
    seasonWinStep = 'summary';
    seasonRights = 0;
    seasonContinueWaiting = false;
    const seq = ++seasonSeq;
    const tutorial = !!run.puzzle.tutorial;
    if (!tutorial) {
      combo = pauseCombo(combo, performance.now());
      const facts = runFacts(run, profileId, settings, combo);
      const out = finishRun(facts, run.puzzle.difficulty + '-' + (run.puzzle.board ?? 0));
      const checks = starChecklistFor(facts).items;
      let delta = 0;
      if (facts.won) {
        const rec = recordBoardStars(starBest, run.puzzle.difficulty, run.puzzle.board ?? 0, out.stars);
        starBest = rec.bank;
        delta = rec.delta;
        // Seasonal fish: 1 per win, +1 bonus on the first clear of this board in the season (positive-only).
        // Seasonal fish (season-fish 0.1.1): each leftover ปลาทู life is one draw right; all rights are drawn in one headless batch.
        const left = livesLeft(run, settings);
        const maxLives = settings.lives === 'off' ? 0 : Number(settings.lives);
        seasonRights = drawRightsFromLives(left, maxLives);
        seasonWinStep = seasonRights > 0 ? 'leftover' : 'summary';
        void awardSeasonFish({
          gameId: 'meawdoku', levelId: `${run.puzzle.difficulty}-${run.puzzle.board ?? 0}`,
          livesLeft: left, maxLives,
        }).then((a) => { if (seq !== seasonSeq) return; seasonAward = a; if (!a || a.count === 0) { seasonWinStep = 'summary'; seasonContinueWaiting = false; } else if (seasonContinueWaiting && seasonWinStep === 'leftover') { seasonContinueWaiting = false; seasonWinStep = 'cards'; } });
        void reportWin(meawdokuChallengeId(run.puzzle.difficulty, run.puzzle.board ?? 1, runIsChallenge), out.score, {
          stars: out.stars, bestCombo: combo.maxCombo, timeSec: facts.timeSec, mistakes: run.mistakes, hints: run.hintsUsed,
        });
      } else { standingSeq++; standing = null; standingState = 'idle'; }
      result = { stars: out.stars, score: out.score, timeBonus: out.timeBonus, timeBonusMode: out.timeBonusMode, timeBonusTier: out.timeBonusTier, lines: facts.won ? scoreBreakdownFor(facts).lines : [], won: facts.won, tutorial: false, lesson: null, checks, delta };
      onResult?.({ won: facts.won, stars: out.stars, difficulty: run.puzzle.difficulty, board: run.puzzle.board ?? 0 });
    } else result = { stars: 0, score: 0, timeBonus: 0, timeBonusMode: 'none', timeBonusTier: null, lines: [], won: run.status === 'won', tutorial: true, lesson: lessonOf(run.puzzle), checks: [], delta: 0 };
    writeJson(RUN_KEY, null); saved = null;
    breakdownOpen = false;
    if (run.status === 'won') { playWin(hear()); if (settings.sound) playSfx('win', MEAWDOKU_SOUND_PACK); } else playLose(hear());
    // A win lets the board celebration (cat wave + pastel confetti + twinkling mini stars) play before the dialog.
    const wait = dur(settings.animations, run.status === 'won' ? MOTION.win : 500);
    if (wait <= 0) phase = 'end';
    else endTimer = window.setTimeout(() => { phase = 'end'; }, wait);
  }
  function nextBoard(): void {
    const d = run?.puzzle.difficulty ?? difficulty;
    if (run?.puzzle.tutorial) { begin(d, boards[d], lessonOf(run.puzzle)); return; }
    // Progression is gated on clearing the board: a lost board never unlocks the next one.
    if (!result?.won) return;
    boards = { ...boards, [d]: (run?.puzzle.board ?? boards[d]) + 1 };
    begin(d, boards[d]);
  }
  /**
   * Back to Meawdoku's own Lobby (phase 'intro'). An unfinished board stays saved, so the Lobby offers Resume
   * right away; a finished board already cleared its save, so the Lobby lets the player pick again.
   */
  function toLobby(): void {
    window.clearTimeout(buildTimer);
    window.clearTimeout(endTimer);
    clearArm();
    drag = null;
    hint = null; msg = ''; result = null; fx = null; help = false;
    if (clearPage) { takeFirstClearPage(); clearPage = false; afterClear = null; }
    if (!challenge && phase === 'play' && run && run.status === 'play' && !run.puzzle.tutorial) {
      const s: Saved = { run: $state.snapshot(run) as Run, profile: profileId, pick, comboBonus: combo.comboBonusTotal, maxCombo: combo.maxCombo };
      writeJson(RUN_KEY, s); saved = s;
    }
    // A challenge session returns to its Challenge Intro, not the Lobby.
    if (challenge) { run = null; phase = 'challenge'; return; }
    phase = 'intro';
  }
  /** One step back: a board, the lesson, the building screen or a result returns to the Lobby; the Lobby leaves Meawdoku. */
  function stepBack(): void {
    if (phase === 'intro') { onExit(); return; }
    // Challenge Intro: a link opened from outside the app leaves Meawdoku; one opened from inside returns to the Lobby.
    if (phase === 'challenge') { if (challengeFromOutside) onExit(); else leaveChallenge(); return; }
    // A challenge board, its result or a lesson opened from the rules returns to the Challenge Intro first.
    if (challenge) { showChallengeIntro(challenge); return; }
    // Revision 4 (season-fish 0.1.3): Back on the card-draw screen returns to the leftover summary; Back on the leftover
    // summary or the final Score Summary returns to the Meawdoku Lobby.
    if (phase === 'end' && seasonWinStep === 'cards' && result?.won) { seasonWinStep = 'leftover'; return; }
    toLobby();
  }
  $effect(() => {
    backHandler = stepBack;
    statusBar?.setBack(stepBack);
    return () => statusBar?.setBack(null);
  });

  function replay(): void {
    if (!run) return;
    if (run.puzzle.tutorial) begin(run.puzzle.difficulty, 0, lessonOf(run.puzzle));
    else begin(run.puzzle.difficulty, run.puzzle.board ?? boards[run.puzzle.difficulty]);
  }

  $effect(() => {
    if (phase === 'play' && run && run.status === 'play') {
      const s: Saved = { run: $state.snapshot(run) as Run, profile: profileId, pick, comboBonus: combo.comboBonusTotal, maxCombo: combo.maxCombo };
      if (!challenge) { writeJson(RUN_KEY, s); saved = s; }
    }
  });

  function cellAt(x: number, y: number): number | null {
    const b = boardEl?.getBoundingClientRect();
    if (!b || !run) return null;
    if (x < b.left || y < b.top || x >= b.right || y >= b.bottom) return null;
    const size = run.puzzle.size;
    const c = Math.min(size - 1, Math.max(0, Math.floor(((x - b.left) / b.width) * size)));
    const r = Math.min(size - 1, Math.max(0, Math.floor(((y - b.top) / b.height) * size)));
    return r * size + c;
  }
  function clearArm(): void {
    arm = null;
  }
  /**
   * Double tap = cat (hamdoku). The second press of a double tap lands on the same cell within TAP_MS of the
   * first release. It takes back the X the first tap toggled (so undo treats the double tap as one step) and
   * places the cat.
   */
  function secondTap(cell: number): boolean {
    if (!run || settings.controls !== 'hamdoku' || !arm || arm.cell !== cell || performance.now() - arm.at >= TAP_MS) return false;
    const before = arm.before;
    arm = null;
    run = select(before.status === 'play' ? before : run, cell);
    commit(placeCat(run, settings, cell));
    return true;
  }
  function down(e: PointerEvent): void {
    if (!run || phase !== 'play' || run.status !== 'play' || hint) return;
    if (guided) { guideDown(e); return; }
    if (drag && drag.pointer !== e.pointerId) return; // a second finger does not interrupt the first
    wake();
    e.preventDefault();
    const cell = cellAt(e.clientX, e.clientY);
    if (cell == null) return;
    if (secondTap(cell)) { drag = null; return; }
    try { boardEl?.setPointerCapture(e.pointerId); } catch { /* capture is optional */ }
    drag = { pointer: e.pointerId, cells: [cell], erase: run.marks[cell] === 1, moved: false, origin: run, x: e.clientX, y: e.clientY };
  }
  function paintDrag(cell: number | null): void {
    if (!drag || !run) return;
    if (cell != null && !drag.cells.includes(cell)) drag.cells.push(cell);
    const next = dragX(drag.origin, drag.cells, drag.erase);
    if (next === run) return;
    run = next;
    flash(drag.erase ? 'xout' : 'drag', drag.cells.slice(), cell ?? drag.cells[0], 80);
    if (drag.erase) playRemoveX(hear());
    else { playDragX(hear(), drag.cells.length - 1); if (settings.sound) playSfx('markX', MEAWDOKU_SOUND_PACK); }
  }
  function move(e: PointerEvent): void {
    if (guided) { guideMove(e); return; }
    if (!drag || !run || e.pointerId !== drag.pointer) return;
    if (!drag.moved) {
      // Finger jitter (even a slip into the next cell) stays a tap; a drag starts once the finger travels DRAG_PX.
      const cell = cellAt(e.clientX, e.clientY);
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_PX) return;
      drag.moved = true;
      arm = null;
      paintDrag(cell);
      return;
    }
    const cell = cellAt(e.clientX, e.clientY);
    if (cell == null || drag.cells.includes(cell)) return;
    paintDrag(cell);
  }
  function up(e: PointerEvent): void {
    if (guided) { guideUp(e); return; }
    if (!drag || e.pointerId !== drag.pointer || !run) return;
    const d = drag;
    drag = null;
    if (d.moved) return;
    const cell = d.cells[0];
    if (settings.controls === 'modeToggle') {
      run = select(run, cell);
      if (run.marks[cell] === 2) return;
      if (run.mode === 'cat') commit(placeCat(run, settings, cell));
      else commit(toggleX(run));
      return;
    }
    if (secondTap(cell)) return;
    if (run.marks[cell] === 2) { run = select(run, cell); arm = null; return; }
    // A single tap toggles X at once; the double-tap window only remembers it for a possible second tap.
    const before = run;
    arm = { cell, at: performance.now(), before };
    commit(toggleX(select(run, cell)));
  }
  function cancel(e: PointerEvent): void {
    // The browser took the pointer (gesture, palm, notification). A still finger was a tap, so finish it as one;
    // a half-done drag is rolled back instead of leaving stray X marks.
    if (!drag || e.pointerId !== drag.pointer) return;
    if (guided) { guideCancel(e); return; }
    if (!drag.moved) { up(e); return; }
    const d = drag;
    drag = null;
    if (run && d.origin.status === 'play') run = d.origin;
  }

  function back(): void {
    if (!run) return;
    const next = undo(run, settings);
    if (next === run) return;
    const cells = changed(run.marks, next.marks);
    noteCatChanges(run.marks, next.marks);
    run = next;
    flash('undo', cells, cells[0] ?? -1, 150);
    playUndo(hear());
  }
  function wipe(): void {
    if (!run) return;
    const next = clearX(run);
    if (next === run) return;
    const cells = changed(run.marks, next.marks);
    run = next;
    flash('clear', cells, -1, 150);
    playClearX(hear());
  }
  function fill(): void {
    if (!run) return;
    const next = autoX(run);
    if (next === run) return;
    const cells = changed(run.marks, next.marks);
    run = next;
    flash('auto', cells, cells[0] ?? -1, 60 * Math.min(cells.length, 8));
    cells.forEach((_, i) => playDragX(hear(), i));
  }
  function askHint(): void {
    if (!run || hint) return;
    const source = hintBtn.source;
    if (source !== 'free' && source !== 'bag') { msg = t(source === 'empty' ? 'itemBag.hintEmpty' : 'meawdoku.msg.noHints'); return; }
    const got = showHint(run, settingsForHint(settings, source));
    if (!got) { msg = t('meawdoku.msg.noHints'); return; }
    run = got.run; hint = got.hint; hintFromBag = source === 'bag'; msg = '';
    playHintOpen(hear());
  }
  function cancelHint(): void { hint = null; hintFromBag = false; playHintCancel(hear()); }
  async function takeHint(): Promise<void> {
    if (!run || !hint || hintBusy) return;
    const h = hint;
    const fromBag = hintFromBag;
    if (fromBag) {
      // Spend one bulb only when the hint is accepted (cancelling the preview costs nothing).
      hintBusy = true;
      const spent = await consumeHintBulb('meawdoku');
      hintBusy = false;
      bulbs = hintBulbs();
      if (!spent.ok) { hint = null; hintFromBag = false; msg = t('itemBag.hintEmpty'); return; }
    }
    if (!run) return;
    hint = null; hintFromBag = false;
    commit(acceptHint(run, settingsForHint(settings, fromBag ? 'bag' : 'free'), h));
    playHintAccept(hear());
  }
  function flipMode(): void {
    if (!run) return;
    run = setMode(run, run.mode === 'x' ? 'cat' : 'x');
    playTap(hear());
  }

  // ---- Guided lesson input: only the instructed move on the highlighted cushions counts. ----
  let gdrag: { pointer: number; cell: number; x: number; y: number; moved: boolean; cells: number[] } | null = null;
  let garm: { cell: number; at: number } | null = null;
  function nudge(key: string): void {
    guideNudge = t('meawdoku.' + key);
    playTap(hear());
  }
  /** Commit guided marks; the lesson is won once every solution cat is placed (same rule as normal play). */
  function guideCommit(marks: number[], selected: number): void {
    if (!run) return;
    const before = run;
    const n = run.puzzle.size;
    let cats = 0;
    let solved = true;
    for (let i = 0; i < marks.length; i++) if (marks[i] === 2) { cats++; if (run.puzzle.solution[Math.floor(i / n)] !== i % n) solved = false; }
    guideNudge = '';
    commit({ ...run, marks, selected, status: solved && cats === n ? 'won' : run.status, history: [...run.history, { marks: before.marks.slice(), ruled: before.ruled.slice(), selected: before.selected }] });
  }
  function guideSet(cells: number[], mark: 0 | 1 | 2): void {
    if (!run) return;
    const marks = run.marks.slice();
    let changed = false;
    for (const c of cells) if (marks[c] !== mark) { marks[c] = mark; changed = true; }
    if (!changed) return;
    guideCommit(marks, cells[cells.length - 1] ?? run.selected);
  }
  /** Returns true when the tap was the instructed move. */
  function guideTap(cell: number, kind: 'tap' | 'double'): void {
    if (!run || !guide) return;
    const pending = guidePending;
    const wantsCat = guide.action === 'place_cat';
    if (!pending.includes(cell)) {
      nudge(guide.targetCells.includes(cell) ? 'guide.nudge.done' : 'guide.nudge.other');
      return;
    }
    if (settings.controls === 'modeToggle') {
      if (wantsCat && run.mode !== 'cat') { nudge('guide.nudge.needMode'); return; }
      if (!wantsCat && run.mode === 'cat') { nudge('guide.nudge.needMode'); return; }
      guideSet([cell], wantsCat ? 2 : guide.action === 'clear_x' ? 0 : 1);
      return;
    }
    if (wantsCat) {
      // The first tap of a double tap waits quietly for the second one.
      if (kind !== 'double') return;
      guideSet([cell], 2);
      return;
    }
    if (kind === 'double') { nudge('guide.nudge.needX'); return; }
    guideSet([cell], guide.action === 'clear_x' ? 0 : 1);
  }
  function guideDown(e: PointerEvent): void {
    if (!run) return;
    wake();
    e.preventDefault();
    const cell = cellAt(e.clientX, e.clientY);
    if (cell == null) return;
    if (settings.controls === 'hamdoku' && garm && garm.cell === cell && performance.now() - garm.at < TAP_MS) {
      garm = null;
      gdrag = null;
      guideTap(cell, 'double');
      return;
    }
    try { boardEl?.setPointerCapture(e.pointerId); } catch { /* optional */ }
    gdrag = { pointer: e.pointerId, cell, x: e.clientX, y: e.clientY, moved: false, cells: [cell] };
  }
  function guideMove(e: PointerEvent): void {
    if (!gdrag || e.pointerId !== gdrag.pointer) return;
    if (!gdrag.moved && Math.hypot(e.clientX - gdrag.x, e.clientY - gdrag.y) < DRAG_PX) return;
    gdrag.moved = true;
    garm = null;
    const cell = cellAt(e.clientX, e.clientY);
    if (cell != null && !gdrag.cells.includes(cell)) gdrag.cells.push(cell);
  }
  function guideFinishTap(cell: number): void {
    if (settings.controls === 'hamdoku') garm = { cell, at: performance.now() };
    guideTap(cell, 'tap');
  }
  function guideUp(e: PointerEvent): void {
    if (!gdrag || e.pointerId !== gdrag.pointer || !run) return;
    const d = gdrag;
    gdrag = null;
    if (!d.moved) { guideFinishTap(d.cell); return; }
    // A drag may mark X on several blinking cushions of an X step; anything else is a gentle nudge.
    if (!guide || guide.action === 'place_cat' || settings.controls === 'modeToggle' && run.mode === 'cat') { nudge('guide.nudge.other'); return; }
    const want = guide.action === 'clear_x' ? 0 : 1;
    const ok = d.cells.filter((c) => guidePending.includes(c));
    if (!ok.length || ok.length !== d.cells.length) { nudge('guide.nudge.other'); if (!ok.length) return; }
    guideSet(ok, want);
  }
  function guideCancel(e: PointerEvent): void {
    if (!gdrag || e.pointerId !== gdrag.pointer) return;
    const d = gdrag;
    if (!d.moved) { guideUp(e); return; }
    gdrag = null;
  }
  function guideKey(e: KeyboardEvent): void {
    if (!run) return;
    const size = run.puzzle.size;
    if (e.key === ' ' || e.key === 'Enter') {
      const cur = run.selected < 0 ? 0 : run.selected;
      guideTap(cur, e.key === 'Enter' ? 'double' : 'tap');
      e.preventDefault();
      return;
    }
    if (!e.key.startsWith('Arrow')) return;
    const cur = run.selected < 0 ? 0 : run.selected;
    const [dr, dc] = e.key === 'ArrowUp' ? [-1, 0] : e.key === 'ArrowDown' ? [1, 0] : e.key === 'ArrowLeft' ? [0, -1] : e.key === 'ArrowRight' ? [0, 1] : [0, 0];
    run = select(run, ((rowOf(size, cur) + dr + size) % size) * size + ((colOf(size, cur) + dc + size) % size));
    e.preventDefault();
  }
  function guideBack(): void {
    if (!run || !run.history.length) return;
    guideNudge = '';
    garm = null;
    back();
  }
  function guideSkip(): void {
    if (!run || !guide) return;
    const next = applyStep(run.marks, guide);
    guideCommit(next, run.selected);
  }
  function leaveLesson(): void {
    playTap(hear());
    if (challenge) { showChallengeIntro(challenge); return; }
    phase = 'intro';
    run = null;
    guideNudge = '';
  }

  function onKey(e: KeyboardEvent): void {
    if (phase !== 'play' || !run || hint || help || run.status !== 'play') return;
    if (guided) { guideKey(e); return; }
    const size = run.puzzle.size;
    if ((e.key === 'z' || e.key === 'Z') && !e.metaKey && !e.ctrlKey && !e.altKey) { back(); e.preventDefault(); return; }
    if (e.key === ' ' || e.key === 'Enter' || e.key === 'Backspace') {
      if (run.selected < 0) run = select(run, 0);
      if (e.key === ' ') commit(toggleX(run));
      else if (e.key === 'Enter') commit(placeCat(run, settings));
      else commit(erase(run));
      e.preventDefault();
      return;
    }
    if (!e.key.startsWith('Arrow')) return;
    const cur = run.selected < 0 ? 0 : run.selected;
    const r = rowOf(size, cur);
    const c = colOf(size, cur);
    const [dr, dc] = e.key === 'ArrowUp' ? [-1, 0] : e.key === 'ArrowDown' ? [1, 0] : e.key === 'ArrowLeft' ? [0, -1] : [0, 1];
    run = select(run, ((r + dr + size) % size) * size + ((c + dc + size) % size));
    e.preventDefault();
  }
  const hintText = (h: HintStep) => (getLocale() === 'en' ? h.messageEn : h.messageTh);
  function hintFocus(i: number): boolean {
    const board = run;
    if (!spot || !board) return true;
    const size = board.puzzle.size;
    if (spotPending.includes(i)) return true;
    if (spot.highlightRegions.some((h) => h.regionId === board.puzzle.regions[i])) return true;
    if (spot.highlightRows.includes(Math.floor(i / size) + 1)) return true;
    if (spot.highlightCols.includes((i % size) + 1)) return true;
    return spot.badges.some((b) => b.r * size + b.c === i);
  }
  function edge(i: number, dr: number, dc: number): boolean {
    if (!spot || !run) return false;
    const size = run.puzzle.size;
    const rg = run.puzzle.regions[i];
    if (!spot.highlightRegions.some((h) => h.regionId === rg)) return false;
    const r = Math.floor(i / size) + dr;
    const c = (i % size) + dc;
    if (r < 0 || c < 0 || r >= size || c >= size) return true;
    return run.puzzle.regions[r * size + c] !== rg;
  }
  const badgeAt = (i: number) => {
    if (!spot || !run) return null;
    const size = run.puzzle.size;
    return spot.badges.find((b) => b.r * size + b.c === i) ?? null;
  };

  let last = 0;
  let timer = 0;
  let challengeHashListener: (() => void) | null = null;
  onMount(() => {
    offBag = onBagChange(() => { bulbs = hintBulbs(); });
    void syncBag().then(() => { bulbs = hintBulbs(); });
    warm();
    registerMeawdokuSounds();
    startBgm(MEAWDOKU_SOUND_PACK);
    document.addEventListener('pointerdown', unlockAudio, true);
    if (challenge) showChallengeIntro(challenge);
    challengeHashListener = (): void => {
      const next = parseMeawdokuChallengeHash(location.hash);
      if (!next) return;
      showChallengeIntro(next);
    };
    window.addEventListener('hashchange', challengeHashListener);
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    timer = window.setInterval(() => {
      const now = performance.now();
      const dt = now - last; last = now;
      if (phase === 'play' && run && run.status === 'play' && document.visibilityState === 'visible' && !paused) {
        const next = tick(run, dt);
        if (next !== run) run = next;
      }
    }, 250);
  });
  onDestroy(() => { offBag?.(); stopBgm(); document.removeEventListener('pointerdown', unlockAudio, true); document.removeEventListener('visibilitychange', onVisibility); stopIdle(); if (comboRaf) cancelAnimationFrame(comboRaf); window.clearTimeout(popTimer); if (challengeHashListener) window.removeEventListener('hashchange', challengeHashListener); window.clearInterval(timer); window.clearTimeout(endTimer); window.clearTimeout(buildTimer); clearArm(); });

  let help = $state(false);
  // Random-interval idle animations for placed cats (nes-meawdoku-cat-idle-animation).
  // While a board is being played and at least one cat sits on it, wait a random 2.2-5.8 s, let one random placed
  // cat do one short cute motion, then wait again. Only the inner cat <img> moves, so taps still land on the cell.
  let idleCell = $state<number | null>(null);
  let idleMotion = $state<CatIdleMotion | null>(null);
  let idleWaitTimer = 0;
  let idlePlayTimer = 0;
  let idleLastKey: string | null = null;
  let idleLastMotion: CatIdleMotion | null = null;
  /** performance.now() when each cell's cat was placed, so a fresh placement keeps its pop. */
  const catPlacedAt = new Map<number, number>();
  const idleLive = $derived(playing && !still && !tabHidden && !paused && !help && !!run && run.marks.includes(2));

  function noteCatChanges(prev: readonly number[], next: readonly number[]): void {
    const now = performance.now();
    for (let i = 0; i < next.length; i++) {
      if (next[i] === 2 && prev[i] !== 2) catPlacedAt.set(i, now);
      else if (next[i] !== 2 && prev[i] === 2) catPlacedAt.delete(i);
    }
  }
  function clearIdleMotion(): void {
    window.clearTimeout(idlePlayTimer);
    idlePlayTimer = 0;
    idleCell = null;
    idleMotion = null;
  }
  function stopIdle(): void {
    window.clearTimeout(idleWaitTimer);
    idleWaitTimer = 0;
    clearIdleMotion();
  }
  function scheduleIdle(): void {
    window.clearTimeout(idleWaitTimer);
    idleWaitTimer = window.setTimeout(playIdle, pickIdleDelayMs());
  }
  function playIdle(): void {
    idleWaitTimer = 0;
    if (!idleLive || !run) { stopIdle(); return; }
    const now = performance.now();
    const marks = run.marks;
    const busy = fx;
    const keys: string[] = [];
    for (let i = 0; i < marks.length; i++) {
      if (marks[i] !== 2) continue;
      if (isFreshPlacement(catPlacedAt.get(i), now)) continue;
      if (busy?.kind === 'cat' && busy.cells.includes(i)) continue;
      if (busy?.kind === 'bad' && (busy.cells.includes(i) || busy.focus === i)) continue;
      keys.push(String(i));
    }
    const key = pickRandomPlacedCat(keys, idleLastKey);
    if (key !== null) {
      const motion = pickRandomIdleMotion(idleLastMotion);
      idleLastKey = key;
      idleLastMotion = motion;
      clearIdleMotion();
      idleCell = Number(key);
      idleMotion = motion;
      idlePlayTimer = window.setTimeout(clearIdleMotion, CAT_IDLE_MOTION_MS[motion]);
    }
    scheduleIdle();
  }
  $effect(() => {
    if (idleLive) { if (!idleWaitTimer) scheduleIdle(); }
    else stopIdle();
  });

  /** Lobby profile sheet (the ⚙️ round button); replaces the old <select> on the Lobby face. */
  let profileSheet = $state(false);
  /** Sound popover (BGM / SFX volume + quick mute), opened from the 🔊 button in the Lobby tools or the board top bar. */
  let soundOpen = $state(false);
  let clearPage = $state(false);
  let afterClear = $state<(() => void) | null>(null);
  function afterWin(action: () => void): void {
    if (result?.tutorial || !peekFirstClearPage()) { action(); return; }
    afterClear = action;
    clearPage = true;
  }
  function finishClear(): void {
    takeFirstClearPage();
    clearPage = false;
    const action = afterClear;
    afterClear = null;
    action?.();
  }
  const label = (c: number) => run ? t('meawdoku.cellLabel', { r: rowOf(run.puzzle.size, c) + 1, c: colOf(run.puzzle.size, c) + 1 }) : '';
  function hintLane(i: number): boolean {
    const board = run;
    if (!spot || !board) return false;
    const size = board.puzzle.size;
    if (spot.highlightRows.includes(Math.floor(i / size) + 1)) return true;
    if (spot.highlightCols.includes((i % size) + 1)) return true;
    return spot.highlightRegions.some((h) => h.regionId === board.puzzle.regions[i]);
  }
  function mood(i: number): string {
    if (!run) return 'normal';
    if (run.status === 'won') return 'happy';
    if (run.status === 'lost') return 'sad';
    if (fx?.kind === 'cat' && fx.cells.includes(i)) return 'happy';
    if (fx?.kind === 'bad' && fx.focus === i) return 'startled';
    return 'normal';
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="mwd" class:mwd-still={still} data-gameplay="minigame" data-testid="mwd-stage" data-phase={phase} data-difficulty={run?.puzzle.difficulty ?? difficulty} data-board={run?.puzzle.board ?? boards[difficulty]} data-mistakes={run?.mistakes ?? 0} data-hints={run?.hintsUsed ?? 0} data-profile={profileId} data-sfx={sfxReady ? 'ready' : 'wait'} data-controls={settings.controls} data-lesson={lessonKind ?? ""} data-combo={combo.combo} data-combo-bonus={combo.comboBonusTotal} data-max-combo={combo.maxCombo}>
  {#if phase === 'challenge' && challenge}
    <LabDialog testid="mg-howto-intro">
      <section class="mwd-card mwd-chal" data-testid="mwd-challenge-intro" data-difficulty={challenge.difficulty} data-board={challenge.board} data-record={challengeHasRecord ? 'yes' : 'no'}>
        <div class="mwd-hello" aria-hidden="true">{@render catFace('happy')}</div>
        <h2 class="mwd-chal-title" data-testid="mwd-challenge-title">{t('meawdoku.title')}</h2>
        <p class="mwd-chal-about" data-testid="mwd-challenge-about">{t('meawdoku.challengeAbout')}</p>
        <p class="mwd-chal-badge" data-testid="mwd-challenge-board">{t('meawdoku.diff.' + challenge.difficulty)} · {t('meawdoku.board', { n: challenge.board })}</p>
        {#if challengeHasRecord}
          <div class="mwd-chal-record" data-testid="mwd-challenge-record">
            <p class="mwd-chal-kicker">{t('meawdoku.challengeRecord')}</p>
            {#if challenge.stars !== null}
              <p class="mwd-stars mwd-chal-stars" data-testid="mwd-challenge-stars" data-stars={challenge.stars} aria-label={t('meawdoku.starsLabel', { n: challenge.stars })}>
                {#each [0, 1, 2] as s (s)}<span class:on={s < challenge.stars}>★</span>{/each}
              </p>
            {/if}
            <div class="mwd-chal-stats">
              {#if challenge.score !== null}
                <div class="mwd-chal-stat"><span>{t('meawdoku.challengeScore')}</span><b data-testid="mwd-challenge-score">{formatScore(challenge.score)}</b></div>
              {/if}
              {#if challenge.time !== null}
                <div class="mwd-chal-stat"><span>{t('meawdoku.challengeTime')}</span><b data-testid="mwd-challenge-time">{formatTime(challenge.time * 1000)}</b></div>
              {/if}
            </div>
          </div>
        {:else}
          <p class="mwd-chal-invite" data-testid="mwd-challenge-invite">{t('meawdoku.challengeInvite')}</p>
        {/if}
        <button type="button" class="mwd-primary mwd-chal-start" data-testid="mwd-challenge-start" onclick={startChallenge}>{t('meawdoku.challengeStart')}</button>
        <button type="button" class="mwd-ghost" data-testid="mwd-challenge-howto" onclick={() => (help = true)}>{t('meawdoku.howtoTitle')}</button>
      </section>
    </LabDialog>
  {:else if phase === 'intro'}
    <!-- Full-screen Lobby (nes-meawdoku-lobby-redesign): no dialog wrapper; watermark background, round utility pills,
         two widget cards (star bank + board leaderboard), cat mascot over the title badge, and the bottom CTA stack. -->
    <section class="mwd-lobby" data-testid="mwd-intro">
      <div class="mwd-lobby-bgwrap" aria-hidden="true">
      <svg class="mwd-lobby-bg" aria-hidden="true" focusable="false">
        <defs>
          <pattern id="mwd-lobby-pattern" width="132" height="132" patternUnits="userSpaceOnUse" patternTransform="rotate(-8)">
            <g class="mwd-wm" transform="translate(14 16) rotate(-12)">
              <ellipse cx="12" cy="17" rx="7.5" ry="6"/>
              <circle cx="3.5" cy="9" r="3"/><circle cx="9" cy="4.5" r="3.2"/><circle cx="15.5" cy="4.5" r="3.2"/><circle cx="21" cy="9" r="3"/>
            </g>
            <g class="mwd-wm" transform="translate(80 22) rotate(10)">
              <path d="M0 7c5-6 14-6 19 0-5 6-14 6-19 0z"/><path d="M18 7l7-5v10z"/>
              <circle cx="5" cy="6" r="1.1" class="mwd-wm-dot"/>
            </g>
            <path class="mwd-wm" transform="translate(40 84)" d="M9 0l2.6 5.6 6.1.7-4.5 4.2 1.2 6L9 13.5 3.6 16.5l1.2-6L.3 6.3l6.1-.7z"/>
            <g class="mwd-wm" transform="translate(92 92) rotate(14)">
              <ellipse cx="12" cy="17" rx="7.5" ry="6"/>
              <circle cx="3.5" cy="9" r="3"/><circle cx="9" cy="4.5" r="3.2"/><circle cx="15.5" cy="4.5" r="3.2"/><circle cx="21" cy="9" r="3"/>
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#mwd-lobby-pattern)"/>
      </svg>
      </div>

      <div class="mwd-lobby-tools" data-testid="mwd-lobby-tools">
        <span class="mwd-sound-lobby"><SoundButton label={t('meawdoku.sound')} testid="mwd-sound-btn" open={soundOpen} onclick={() => (soundOpen = !soundOpen)} /></span>
        <button type="button" class="mwd-round" data-testid="mwd-open-howto" aria-label={t('meawdoku.howtoTitle')} title={t('meawdoku.howtoTitle')} onclick={() => (help = true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 9.2a3.5 3.5 0 1 1 5.1 3.1c-1 .6-1.7 1.2-1.7 2.4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="18.2" r="1.5" fill="currentColor"/></svg>
        </button>
        <button type="button" class="mwd-round" data-testid="mwd-tutorial" aria-label={t('meawdoku.tutorial')} title={t('meawdoku.tutorial')} onclick={() => lesson('guide')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.5C10 5 7.4 4.6 4 5v13c3.4-.4 6 0 8 1.5 2-1.5 4.6-1.9 8-1.5V5c-3.4-.4-6 0-8 1.5z" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/><path d="M12 6.5v13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>
        </button>
        {#if profileChoices.length}
          <button type="button" class="mwd-round" class:on={!!pick} data-testid="mwd-profile-btn" aria-label={t('meawdoku.profileLabel')} title={t('meawdoku.profileLabel')} aria-haspopup="dialog" aria-expanded={profileSheet} onclick={() => (profileSheet = true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z" fill="none" stroke="currentColor" stroke-width="2.1"/><path d="M19.2 13.6a7.4 7.4 0 0 0 0-3.2l2-1.5-2-3.4-2.3 1a7.6 7.6 0 0 0-2.8-1.6L13.7 2h-3.4l-.4 2.9a7.6 7.6 0 0 0-2.8 1.6l-2.3-1-2 3.4 2 1.5a7.4 7.4 0 0 0 0 3.2l-2 1.5 2 3.4 2.3-1a7.6 7.6 0 0 0 2.8 1.6l.4 2.9h3.4l.4-2.9a7.6 7.6 0 0 0 2.8-1.6l2.3 1 2-3.4z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>
          </button>
        {/if}
      </div>

      <div class="mwd-lobby-widgets">
        <div class="mwd-widget mwd-widget-stars" data-testid="mwd-star-bank" data-total={bankTotal}>
          <svg class="mwd-widget-star" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4.5l5.9 12.3 13.5 1.8-9.9 9.4 2.5 13.4L24 35l-12 6.4 2.5-13.4-9.9-9.4 13.5-1.8z" /></svg>
          <b class="mwd-widget-num" aria-label={t('meawdoku.starBank', { n: bankTotal })}><span aria-hidden="true">★</span> {bankTotal}</b>
          <span class="mwd-widget-label">{t('meawdoku.lobbyStars')}</span>
        </div>
        <button type="button" class="mwd-widget mwd-widget-rank mwd-trophy" data-testid="mwd-lb-open" aria-label={t('meawdoku.lb.open', { board: boards[difficulty], diff: t('meawdoku.diff.' + difficulty) })} onclick={() => openLeaderboard(difficulty, boards[difficulty], lobbyIsChallenge)}>
          <svg class="mwd-podium" viewBox="0 0 72 48" aria-hidden="true">
            <rect class="p2" x="4" y="22" width="21" height="24" rx="4"/>
            <rect class="p1" x="25.5" y="12" width="21" height="34" rx="4"/>
            <rect class="p3" x="47" y="28" width="21" height="18" rx="4"/>
            <text x="14.5" y="38.5">2</text><text x="36" y="33">1</text><text x="57.5" y="41">3</text>
            <path class="crown" d="M29 8.5l2.2-5 2.6 3 2.2-4.5 2.2 4.5 2.6-3 2.2 5z"/>
          </svg>
          <span class="mwd-widget-label mwd-widget-title">{t('meawdoku.lobbyRank')}</span>
          <span class="mwd-widget-sub">{t('meawdoku.diff.' + difficulty)} · {t('meawdoku.board', { n: boards[difficulty] })}</span>
        </button>
        <button type="button" class="mwd-widget mwd-widget-season" style="--ssn-accent: {seasonNow.accent}" data-testid="mwd-season-card" data-season={seasonNow.id} data-unlocked={seasonProgress.unlocked} data-total-fish={seasonProgress.totalFish}
          aria-haspopup="dialog" aria-label={t('seasonFish.entryLabel', { season: seasonNow.title[getLocale() === 'en' ? 'en' : 'th'], n: seasonProgress.unlocked, total: seasonProgress.totalSpecies })} onclick={() => (seasonAlbumOpen = true)}>
          <span class="mwd-season-fish" aria-hidden="true">🐟</span>
          <span class="mwd-season-text">
            <span class="mwd-widget-label mwd-widget-title">{t('seasonFish.lobbyTitle')}</span>
            <span class="mwd-widget-sub" data-testid="mwd-season-name">{seasonNow.title[getLocale() === 'en' ? 'en' : 'th']}</span>
          </span>
          <span class="mwd-season-progress">
            <b data-testid="mwd-season-species">{t('seasonFish.speciesProgress', { n: seasonProgress.unlocked, total: seasonProgress.totalSpecies })}</b>
            <span class="mwd-widget-sub" data-testid="mwd-season-fish">{t('seasonFish.totalFish', { n: seasonProgress.totalFish })}</span>
          </span>
        </button>
      </div>

      <div class="mwd-lobby-hero">
        {#if !still}<SparkleStars count={6} seed={11} minSize={9} maxSize={16} margin={6} testid="mwd-lobby-sparkles" />{/if}
        <div class="mwd-lobby-cat" aria-hidden="true"><img src={lobbyCatUrl} alt="" draggable="false" data-testid="mwd-lobby-cat" /></div>
        <h2 class="mwd-lobby-title" data-testid="mwd-lobby-title">{t('meawdoku.title')}</h2>
      </div>

      <div class="mwd-lobby-cta">
        {#if saved}<button type="button" class="mwd-lobby-resume" data-testid="mwd-resume" onclick={resume}>{t('meawdoku.resume', { diff: t('meawdoku.diff.' + saved.run.puzzle.difficulty), n: saved.run.puzzle.tutorial ? 0 : saved.run.puzzle.board ?? 1 })}</button>{/if}
        <button type="button" class="mwd-lobby-play" data-testid="mwd-start" onclick={start}>{t('meawdoku.lobbyStart', { n: boards[difficulty] })}</button>
        <div class="mwd-lobby-seg" role="radiogroup" aria-label={t('meawdoku.diffLabel')} data-testid="mwd-diff">
          {#each DIFFICULTIES as d (d)}
            <button type="button" role="radio" aria-checked={d === difficulty} class:sel={d === difficulty} data-testid="mwd-diff-btn" data-diff={d} onclick={() => (difficulty = d)}><span>{t('meawdoku.diff.' + d)}</span><small class="mwd-seg-stars" data-testid="mwd-diff-stars" data-diff={d} data-stars={bankByDiff[d]}>{t('meawdoku.starBankDiff', { n: bankByDiff[d] })}</small></button>
          {/each}
        </div>
        <p class="mwd-rulesum mwd-lobby-spec" data-testid="mwd-rules">{lobbySpec(preview.values, difficulty)}</p>
      </div>

      {#if profileSheet}
        <div class="mwd-lobby-sheetbg" role="presentation" onclick={() => (profileSheet = false)}></div>
        <div class="mwd-lobby-sheet" role="dialog" aria-modal="true" aria-labelledby="mwd-profile-title" data-testid="mwd-profile-sheet">
          <p class="mwd-lobby-sheet-title" id="mwd-profile-title">{t('meawdoku.profileLabel')}</p>
          <div class="mwd-lobby-profiles" role="radiogroup" aria-labelledby="mwd-profile-title" data-testid="mwd-profile" data-value={pick}>
            <button type="button" role="radio" aria-checked={pick === ''} class:sel={pick === ''} data-testid="mwd-profile-opt" data-profile="" onclick={() => { pick = ''; profileSheet = false; }}>{t('meawdoku.profileAuto')}</button>
            {#each profileChoices as p (p.id)}
              <button type="button" role="radio" aria-checked={pick === p.id} class:sel={pick === p.id} data-testid="mwd-profile-opt" data-profile={p.id} onclick={() => { pick = p.id; profileSheet = false; }}>{textOf(p.label, p.id)}</button>
            {/each}
          </div>
          <button type="button" class="mwd-ghost" data-testid="mwd-profile-close" onclick={() => (profileSheet = false)}>{t('meawdoku.close')}</button>
        </div>
      {/if}
    </section>
  {:else if phase === 'end' && result && run}
    <!-- Full-screen Results (nes-meawdoku-fullscreen-results): replaces the win/lose dialog. Same full-bleed surface
         and watermark as the full-screen Lobby; the board is gone, so a Share sheet opened from here is the only sheet. -->
    <section class="mwd-results" data-testid="mwd-results" data-won={result.won ? 'yes' : 'no'} aria-labelledby="mwd-results-title">
      <div class="mwd-lobby-bgwrap" aria-hidden="true">
      <svg class="mwd-lobby-bg" aria-hidden="true" focusable="false">
        <defs>
          <pattern id="mwd-results-pattern" width="132" height="132" patternUnits="userSpaceOnUse" patternTransform="rotate(-8)">
            <g class="mwd-wm" transform="translate(14 16) rotate(-12)">
              <ellipse cx="12" cy="17" rx="7.5" ry="6"/>
              <circle cx="3.5" cy="9" r="3"/><circle cx="9" cy="4.5" r="3.2"/><circle cx="15.5" cy="4.5" r="3.2"/><circle cx="21" cy="9" r="3"/>
            </g>
            <g class="mwd-wm" transform="translate(80 22) rotate(10)">
              <path d="M0 7c5-6 14-6 19 0-5 6-14 6-19 0z"/><path d="M18 7l7-5v10z"/>
              <circle cx="5" cy="6" r="1.1" class="mwd-wm-dot"/>
            </g>
            <path class="mwd-wm" transform="translate(40 84)" d="M9 0l2.6 5.6 6.1.7-4.5 4.2 1.2 6L9 13.5 3.6 16.5l1.2-6L.3 6.3l6.1-.7z"/>
            <g class="mwd-wm" transform="translate(92 92) rotate(14)">
              <ellipse cx="12" cy="17" rx="7.5" ry="6"/>
              <circle cx="3.5" cy="9" r="3"/><circle cx="9" cy="4.5" r="3.2"/><circle cx="15.5" cy="4.5" r="3.2"/><circle cx="21" cy="9" r="3"/>
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#mwd-results-pattern)"/>
      </svg>
      </div>
      <div class="mwd-results-scroll">
        {#if result.won && !result.tutorial && seasonWinStep === 'leftover' && seasonRights > 0}
          <!-- Leftover summary (season-fish 0.1.3, Revision 4): what is left, as draw rights, then «ไปต่อ». -->
          <SeasonLeftoverSummary rights={seasonAward?.rights ?? seasonRights} plaTuSrc={plaTuUrl} onContinue={continueFromLeftover} />
        {:else if result.won && !result.tutorial && seasonWinStep === 'cards' && seasonAward}
          <!-- Card-draw screen (season-fish 0.1.3, Revision 4): face-down cards flip open one by one, then «ไปต่อ» to the Score Summary. -->
          <SeasonItemRewardScreen award={seasonAward} onAlbum={() => (seasonAlbumOpen = true)}
            onBack={() => (seasonWinStep = 'leftover')} onContinue={() => (seasonWinStep = 'summary')} />
        {:else}
        <section class="mwd-end" data-testid={result.won ? 'mwd-win' : 'mwd-lose'}>
          {#if result.won && !still}<WinCelebration preset="dialog" effects={{ starReveal: false }} sparkleCount={10} sparkleSeed={5} sparkleMargin={2} />{/if}
          <div class="mwd-hello" aria-hidden="true">
            {@render catFace(result.won ? 'happy' : 'sad')}
          </div>
          <p class="mwd-say" id="mwd-results-title">{result.lesson === 'trial' ? t('meawdoku.trialDone') : result.tutorial ? t('meawdoku.tutorialDone') : result.won ? t('meawdoku.win') : t('meawdoku.lose')}</p>
          {#if !result.tutorial}
            {#if result.won && result.checks.length}
              <!-- Win: one 3-column row; each large star carries its own condition label underneath (no second checklist). -->
              <div class="mwd-stars mwd-starwrap" data-testid="mwd-stars" data-stars={result.stars} aria-label={t('meawdoku.starsLabel', { n: result.stars })}>
                <ul class="mwd-stargrid" data-testid="mwd-star-checks">
                  {#each result.checks as c (c.id)}
                    <li class="mwd-starcol" class:on={c.earned} data-testid="mwd-star-check" data-check={c.id} data-earned={c.earned}><span class="mwd-star-glyph" class:on={c.earned} aria-hidden="true">★</span><span class="mwd-star-label">{textOf(c.label, c.id)}</span></li>
                  {/each}
                </ul>
              </div>
            {:else}
              <p class="mwd-stars" data-testid="mwd-stars" data-stars={result.stars} aria-label={t('meawdoku.starsLabel', { n: result.stars })}>
                {#each [0, 1, 2] as s (s)}<span class:on={result.checks[s] ? result.checks[s].earned : s < result.stars}>★</span>{/each}
              </p>
            {/if}
            {#if result.won && result.checks.length}
              {#if result.delta > 0}<p class="mwd-starnew" data-testid="mwd-star-new" data-delta={result.delta}>{t('meawdoku.starNew', { n: result.delta })}</p>{/if}
            {/if}
            {#if result.won && !still}<WinCelebration preset="dialog" effects={{ sparkles: false }} starSelector=".mwd-star-glyph.on, .mwd-stars > span.on" />{/if}
            <p class="mwd-final" data-testid="mwd-final-score">{t('meawdoku.score', { n: formatScore(result.score) })}</p>
            {#if result.won && result.lines.length}
              <!-- Score breakdown (nes-meawdoku-collapse-score-breakdown): collapsed by default right under the total score,
                   so the 3 action buttons including the share button stay on a 390x844 screen. -->
              <div class="mwd-breakbox" data-open={breakdownOpen ? 'yes' : 'no'}>
                <button type="button" class="mwd-break-toggle" data-testid="mwd-break-toggle" aria-expanded={breakdownOpen} aria-controls="mwd-breakdown" onclick={() => (breakdownOpen = !breakdownOpen)}>
                  <span>{breakdownOpen ? t('meawdoku.scoreHideDetail') : t('meawdoku.scoreShowDetail')}</span>
                  <span class="mwd-break-chev" aria-hidden="true">▾</span>
                </button>
                <dl class="mwd-break" id="mwd-breakdown" data-testid="mwd-breakdown" data-mode={result.timeBonusMode} hidden={!breakdownOpen}>
                  {#each result.lines as line (line.kind)}
                    <div class="mwd-break-row" data-testid={line.kind === 'combo' ? 'mwd-combo-bonus' : 'mwd-break-' + line.kind} data-kind={line.kind}>
                      <dt>{t(line.label, { n: line.count ?? 0, time: formatTime((line.timeSec ?? 0) * 1000), tier: line.detail ? t('meawdoku.tier.' + line.detail) : '' })}</dt>
                      <dd class:minus={line.delta < 0} class:zero={line.delta === 0}>{line.delta < 0 ? '−' + formatScore(Math.abs(line.delta)) : line.delta === 0 ? '0' : '+' + formatScore(line.delta)}</dd>
                    </div>
                  {/each}
                  <div class="mwd-break-row mwd-break-total" data-testid="mwd-break-total">
                    <dt>{t('meawdoku.scoreTotal')}</dt>
                    <dd>{formatScore(result.score)}</dd>
                  </div>
                </dl>
              </div>
            {/if}
            {#if result.won && seasonAward}
              <SeasonFishReward award={seasonAward} />
            {/if}
            {#if result.won && run}
              <button type="button" class="mwd-pct" data-testid="mwd-percentile" data-state={standingState} data-kind={standingCopy?.kind ?? ''} data-challenge-id={meawdokuChallengeId(run.puzzle.difficulty, run.puzzle.board ?? 1, runIsChallenge)} onclick={() => run && openLeaderboard(run.puzzle.difficulty, run.puzzle.board ?? 1, runIsChallenge)}>
                {#if runIsChallenge}<span aria-hidden="true">⚔️</span>{/if}<span aria-hidden="true">🏆</span>
                <span>{standingState === 'offline' ? t('meawdoku.lb.offlineShort') : standingCopy ? t(standingCopy.key, standingCopy.params) : t('meawdoku.lb.loading')}</span>
              </button>
              <dl class="mwd-runstats" data-testid="mwd-run-stats">
                <div data-testid="mwd-run-mistakes"><dt>{t('meawdoku.stat.mistakes')}</dt><dd>{run.mistakes}</dd></div>
                <div data-testid="mwd-run-hints"><dt>{t('meawdoku.stat.hints')}</dt><dd>{run.hintsUsed}</dd></div>
                <div data-testid="mwd-run-time"><dt>{t('meawdoku.stat.time')}</dt><dd>{formatTime(Math.round(run.elapsedMs / 1000) * 1000)}</dd></div>
                <div data-testid="mwd-run-combo"><dt>{t('meawdoku.stat.combo')}</dt><dd>x{combo.maxCombo}</dd></div>
              </dl>
            {/if}
            {#if !result.won}
              <p class="mwd-meta" data-testid="mwd-result">{#each resultParts as part, k (k)}<span class="mwd-stat">{k ? '· ' : ''}{part}</span>{' '}{/each}</p>
            {/if}
          {/if}
          <div class="mwd-row">
            <button type="button" class={result.won ? 'mwd-ghost' : 'mwd-primary'} data-testid="mwd-retry" onclick={() => afterWin(replay)}>{t('meawdoku.retry')}</button>
            {#if !result.tutorial && result.won}<button type="button" class="mwd-primary" data-testid="mwd-next" onclick={() => afterWin(nextBoard)}>{t('meawdoku.next')}</button>{/if}
            {#if result.lesson === 'guide' && result.won}<button type="button" class="mwd-primary" data-testid="mwd-guide-trial" onclick={() => lesson('trial')}>{t('meawdoku.tryTrial')}</button>{/if}
          </div>
          {#if result.won && !result.tutorial}<div class="mwd-share"><ShareAction payload={sharePayload} /></div>{/if}
          <button type="button" class="mwd-ghost" data-testid="mwd-close" onclick={() => afterWin(toLobby)}>{t('meawdoku.close')}</button>
        </section>
        {/if}
      </div>
    </section>
  {:else if phase === 'building'}
    <p class="mwd-building" data-testid="mwd-building" aria-live="polite">{t('meawdoku.building')}</p>
  {:else if run}
    <div class="mwd-top" data-testid="mwd-info">
      <span class="mwd-sound-top"><SoundButton label={t('meawdoku.sound')} testid="mwd-sound-btn" open={soundOpen} onclick={() => (soundOpen = !soundOpen)} /></span>
      <b class="mwd-badge">{guided ? t('meawdoku.tutorial') : trial ? t('meawdoku.trial') : t('meawdoku.diff.' + run.puzzle.difficulty)}</b>
      <span class="mwd-boardno">{guided ? t('meawdoku.tutorialPlay') : trial ? t('meawdoku.trialPlay') : t('meawdoku.board', { n: run.puzzle.board ?? 1 })}</span>
      <span class="mwd-score" data-testid="mwd-score">{t('meawdoku.score', { n: formatScore(phase === 'end' && result ? result.score : live) })}</span>
      {#if clock}<span class="mwd-clock" data-testid="mwd-clock">{clock}</span>{/if}
    </div>
    <div class="mwd-pills">
      <span class="mwd-pill" data-testid="mwd-placed"><span class="mwd-countcat">{@render catFace('normal')}</span><b>{placed}/{n}</b></span>
      {#if settings.lives === 'off'}
        <span class="mwd-pill" data-testid="mwd-lives" data-left="off">{t('meawdoku.livesOff', { n: run.mistakes })}</span>
      {:else}
        <span class="mwd-pill mwd-fish" data-testid="mwd-lives" data-left={fish} aria-label={t('meawdoku.lives')}>
          {#each Array.from({ length: Number(settings.lives) }, (_, i) => i) as i (i)}
            {@render plaTu(i >= (fish ?? 0), fx?.kind === 'bad' && i === run.mistakes - 1)}
          {/each}
        </span>
      {/if}
    </div>
    {@render ruleCards(true)}
    {#if !hint && guided && guide}
      <section class="mwd-hint mwd-coach" data-testid="mwd-guide" data-rule={guide.ruleId} data-step={guideStep} data-action={guide.action} data-targets={guidePending.join(',')} aria-live="polite">
        <span class="mwd-coach-step" data-testid="mwd-guide-step">{t('meawdoku.guide.step', { k: guideStep, n: guidePathStates.length })}</span>
        <p class="mwd-coach-where" data-testid="mwd-guide-where">{t('meawdoku.' + guideWhere(guide, settings.controls, guidePending.length), { n: guidePending.length })}</p>
        <p data-testid="mwd-guide-why">{hintText(guide)}</p>
        {#if guideNudge}<p class="mwd-coach-nudge" data-testid="mwd-guide-nudge">{guideNudge}</p>{/if}
      </section>
    {:else if trial && playing}
      <section class="mwd-hint mwd-coach" data-testid="mwd-trial-hint" data-rule={trialHint?.ruleId ?? 'none'} aria-live="polite">
        <span class="mwd-coach-step">{t('meawdoku.trialHint')}</span>
        <p data-testid="mwd-trial-hint-text">{trialLine}</p>
      </section>
    {/if}
    <div class="mwd-arena">
    <div class="mwd-mate" data-testid="mwd-mascot" data-mood={mascotMood} aria-hidden="true">
      {#if comboVisible && comboLabel}
        <!-- Combo callout floats above the companion cat's head: only the big bold praise word (Great!!, Perfect!!, …), no «คอมโบ xN» line. x1 has no praise word yet, so no callout. No countdown bar (decay still runs in combo.ts). -->
        <div class="mwd-combo hot" data-testid="mwd-combo" data-combo={combo.combo} data-frozen={comboFrozen ? 'yes' : 'no'} role="img" aria-label={t('meawdoku.combo', { n: combo.combo }) + ' · ' + comboLabel + '!!'}>
          {#key combo.combo}
            <span class="mwd-combo-body">
              <span class="mwd-combo-tier" data-testid="mwd-combo-tier">{comboLabel}!!</span>
            </span>
            <svg class="mwd-combo-spark l" viewBox="0 0 24 24"><path d="M12 0c1.2 7.2 4.8 10.8 12 12-7.2 1.2-10.8 4.8-12 12-1.2-7.2-4.8-10.8-12-12C7.2 10.8 10.8 7.2 12 0z"/></svg>
            <svg class="mwd-combo-spark r" viewBox="0 0 24 24"><path d="M12 0c1.2 7.2 4.8 10.8 12 12-7.2 1.2-10.8 4.8-12 12-1.2-7.2-4.8-10.8-12-12C7.2 10.8 10.8 7.2 12 0z"/></svg>
            <svg class="mwd-combo-spark t" viewBox="0 0 24 24"><path d="M12 0c1.2 7.2 4.8 10.8 12 12-7.2 1.2-10.8 4.8-12 12-1.2-7.2-4.8-10.8-12-12C7.2 10.8 10.8 7.2 12 0z"/></svg>
          {/key}
          {#if comboPop}{#key comboPop.id}<span class="mwd-combo-pop" data-testid="mwd-combo-pop">+{fmt(comboPop.n)}</span>{/key}{/if}
        </div>
      {/if}
      <svg class="mwd-paw" viewBox="0 0 32 28" aria-hidden="true"><ellipse cx="16" cy="19" rx="8" ry="6.2"/><ellipse cx="5.5" cy="12" rx="3.1" ry="3.8" transform="rotate(-25 5.5 12)"/><ellipse cx="12.3" cy="6.4" rx="3.2" ry="4" transform="rotate(-8 12.3 6.4)"/><ellipse cx="19.7" cy="6.4" rx="3.2" ry="4" transform="rotate(8 19.7 6.4)"/><ellipse cx="26.5" cy="12" rx="3.1" ry="3.8" transform="rotate(25 26.5 12)"/></svg>
      <span class="mwd-mate-bed"></span>
      <span class="mwd-mate-cat"><img class="mwd-cat mwd-mate-img {mascotMood}" src={MATE_ART[mascotMood] ?? lobbyCatUrl} alt="" draggable="false" /></span>
      {#if mascotMood === 'happy' || mascotMood === 'cheer'}<span class="mwd-mate-spark"></span>{/if}
      <svg class="mwd-paw flip" viewBox="0 0 32 28" aria-hidden="true"><ellipse cx="16" cy="19" rx="8" ry="6.2"/><ellipse cx="5.5" cy="12" rx="3.1" ry="3.8" transform="rotate(-25 5.5 12)"/><ellipse cx="12.3" cy="6.4" rx="3.2" ry="4" transform="rotate(-8 12.3 6.4)"/><ellipse cx="19.7" cy="6.4" rx="3.2" ry="4" transform="rotate(8 19.7 6.4)"/><ellipse cx="26.5" cy="12" rx="3.1" ry="3.8" transform="rotate(25 26.5 12)"/></svg>
    </div>
    <div class="mwd-tray">
      <div class="mwd-board" class:mwd-borders={settings.showRegionBorders} class:mwd-patterns={settings.regionPatterns} class:win={run.status === 'won'} class:lose={run.status === 'lost'} bind:this={boardEl} role="grid" tabindex="0" aria-label={t('meawdoku.boardLabel')} data-testid="mwd-board" style="--n: {run.puzzle.size}" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel}>
        {#each run.marks as mark, i (i)}
          {@const reg = run.puzzle.regions[i]}
          {@const c = i % run.puzzle.size}
          {@const r = Math.floor(i / run.puzzle.size)}
          <div
            class="mwd-cell p{reg}"
            class:bR={settings.showRegionBorders && c < run.puzzle.size - 1 && run.puzzle.regions[i + 1] !== reg}
            class:bB={settings.showRegionBorders && r < run.puzzle.size - 1 && run.puzzle.regions[i + run.puzzle.size] !== reg}
            class:sR={c < run.puzzle.size - 1 && run.puzzle.regions[i + 1] !== reg}
            class:sB={r < run.puzzle.size - 1 && run.puzzle.regions[i + run.puzzle.size] !== reg}
            class:sT={r > 0 && run.puzzle.regions[i - run.puzzle.size] !== reg}
            class:area={hl?.area.has(i)}
            class:around={hl?.around.has(i)}
            class:sel={run.selected === i}
            class:dim={!!spot && !hintFocus(i)}
            class:pt={edge(i, -1, 0)}
            class:pr={edge(i, 0, 1)}
            class:pb={edge(i, 1, 0)}
            class:pl={edge(i, 0, -1)}
            class:hintlane={hintLane(i)}
            class:hinted={!!spot && spotPending.includes(i)}
            class:pop={fx?.kind === 'cat' && fx.cells.includes(i)}
            class:bad={fx?.kind === 'bad' && fx.cells.includes(i)}
            role="gridcell"
            aria-label={label(i)}
            data-testid="mwd-cell"
            data-cell={i}
            data-mark={mark}
            data-region={reg}
            style="--cushion: {CUSHION[(cushionOf[reg] ?? reg) % CUSHION.length]}; --d: {(fx?.cells.indexOf(i) ?? 0) * (fx?.kind === 'auto' ? 60 : 0)}ms"
          >
            {#if mark === 2 || (fx?.kind === 'bad' && fx.focus === i)}
              {@render catFace(mood(i), mark === 2 && idleCell === i && idleMotion && !(fx?.kind === 'cat' && fx.cells.includes(i)) && !(fx?.kind === 'bad' && fx.cells.includes(i)) ? idleMotion : null)}
            {:else if mark === 1}
              {@render markX(!!fx && fx.cells.includes(i) && (fx.kind === 'xin' || fx.kind === 'auto'), !!fx && fx.kind === 'xout' && fx.cells.includes(i), !!spot && spot.action === 'clear_x' && spotPending.includes(i))}
            {:else if spot?.action === 'place_cat' && spotPending.includes(i)}
              <span class="mwd-ghost">{@render catFace('happy')}</span>
            {:else if spot?.action === 'mark_x' && spotPending.includes(i)}
              {@render markX(false, false, true)}
            {/if}
            {#if c < run.puzzle.size - 1 && run.puzzle.regions[i + 1] !== reg}<i class="mwd-seam v"></i>{/if}
            {#if r < run.puzzle.size - 1 && run.puzzle.regions[i + run.puzzle.size] !== reg}<i class="mwd-seam h"></i>{/if}
            {#if badgeAt(i)}
              <span class="mwd-tag" class:area={badgeAt(i)?.kind === 'area'}>{badgeAt(i)?.text}</span>
            {/if}
          </div>
        {/each}
        {#if run.status === 'won' && !still}
          <WinCelebration preset="board" scope={boardEl} waveSelector=".mwd-cell .mwd-cat" waveOptions={{ order: 'diagonal', size: run.puzzle.size, each: 0.08, hop: 12 }} confettiTokens={WIN_CONFETTI_TOKENS} sparkleCount={14} sparkleSeed={run.puzzle.size * 11} />
        {/if}
      </div>
    </div>
    </div>
    <p class="mwd-msg" data-testid="mwd-msg" aria-live="polite">{msg}</p>
    {#if phase === 'play' && run.status === 'play'}
      {#if hint}
        <div class="mwd-row mwd-hint-actions">
          <button type="button" class="mwd-ghost" data-testid="mwd-hint-cancel" onclick={cancelHint}>{t('meawdoku.cancel')}</button>
          <button type="button" class="mwd-primary mwd-apply" data-testid="mwd-hint-accept" onclick={takeHint}>{t('meawdoku.accept')}</button>
        </div>
      {:else if guided}
        <div class="mwd-tools" data-testid="mwd-guide-tools">
          <button type="button" class="mwd-tool" data-testid="mwd-guide-exit" onclick={leaveLesson}>{t('meawdoku.guide.exit')}</button>
          <button type="button" class="mwd-tool" data-testid="mwd-guide-back" disabled={!run.history.length} onclick={guideBack}>{t('meawdoku.guide.back')}</button>
          <button type="button" class="mwd-tool" data-testid="mwd-guide-skip" onclick={guideSkip}>{t('meawdoku.guide.skip')}</button>
          <button type="button" class="mwd-tool" data-testid="mwd-guide-replay" onclick={replay}>{t('meawdoku.guide.replay')}</button>
          {#if settings.controls === 'modeToggle'}
            <button type="button" class="mwd-tool" class:on={run.mode === 'cat'} aria-pressed={run.mode === 'cat'} data-testid="mwd-mode" onclick={flipMode}>{run.mode === 'cat' ? t('meawdoku.modeCat') : t('meawdoku.modeX')}</button>
          {/if}
        </div>
      {:else}
        <div class="mwd-tools mwd-iconbar" data-testid="mwd-tools">
          {#if settings.undo}<button type="button" class="mwd-tool mwd-iconbtn mwd-ic-undo" data-testid="mwd-undo" disabled={!run.history.length} onclick={back} aria-label={t('meawdoku.undo')} title={t('meawdoku.undo')}><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M12.5 8.5 6 15l6.5 6.5" /><path d="M6.5 15h12.2a7 7 0 1 1 0 14H13" /></svg></button>{/if}
          {#if settings.maxHints !== 0 && !trial}{@const hintName = hintBtn.source === 'bag' ? t('itemBag.hintFromBag', { n: hintBtn.badge }) : hintBtn.source === 'empty' ? t('itemBag.hintEmpty') : left === Infinity ? t('meawdoku.hint') : t('meawdoku.hintLeft', { n: left })}<button type="button" class="mwd-tool mwd-iconbtn mwd-ic-hint" class:mwd-hint-bag={hintBtn.source === 'bag'} data-testid="mwd-hint-btn" data-hint-source={hintBtn.source} disabled={hintBtn.disabled || !!hint} onclick={askHint} aria-label={hintName} title={hintName}><svg viewBox="0 0 32 32" aria-hidden="true"><path class="bulb" d="M16 4.5a8.2 8.2 0 0 0-4.9 14.8c.9.7 1.4 1.6 1.5 2.7h6.8c.1-1.1.6-2 1.5-2.7A8.2 8.2 0 0 0 16 4.5z" /><path class="shine" d="M12.2 9.4a4.6 4.6 0 0 1 2.6-2" /><path class="base" d="M12.8 24.4h6.4M13.8 27h4.4" /><path class="ray" d="M16 1.6v1.2M5.6 6.2l.9.9M26.4 6.2l-.9.9M3.2 15.4h1.3M27.5 15.4h1.3" /></svg>{#if hintBtn.source === 'bag'}<span class="mwd-hint-bagtag" aria-hidden="true">🎒</span>{/if}<span class="mwd-hint-badge" class:zero={hintBtn.disabled} class:bag={hintBtn.source === 'bag'} data-testid="mwd-hint-count" aria-hidden="true">{hintBtn.badge === Infinity ? '∞' : hintBtn.badge}</span></button>{/if}
          <button type="button" class="mwd-tool mwd-iconbtn mwd-ic-clear" data-testid="mwd-clear" onclick={wipe} aria-label={t('meawdoku.clearX')} title={t('meawdoku.clearX')}><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6.5 9h19" /><path d="M12.5 9V6.8a1.8 1.8 0 0 1 1.8-1.8h3.4a1.8 1.8 0 0 1 1.8 1.8V9" /><path d="M8.8 9.2 10 25.2a2.6 2.6 0 0 0 2.6 2.4h6.8a2.6 2.6 0 0 0 2.6-2.4l1.2-16" /><path class="xin" d="m13.4 14.6 5.2 6.4M18.6 14.6l-5.2 6.4" /></svg></button>
          {#if canShareBoard && !run.puzzle.tutorial && (run.puzzle.board ?? 0) > 0}<button type="button" class="mwd-tool mwd-share-board" data-testid="mwd-share-board" disabled={boardSharing} onclick={() => void shareBoard()}>{t('meawdoku.shareBoard')}</button>{/if}
          {#if settings.autoX}<button type="button" class="mwd-tool" data-testid="mwd-autox" onclick={fill}>{t('meawdoku.autoX')}</button>{/if}
          {#if settings.controls === 'modeToggle'}
            <button type="button" class="mwd-tool" class:on={run.mode === 'cat'} aria-pressed={run.mode === 'cat'} data-testid="mwd-mode" onclick={flipMode}>{run.mode === 'cat' ? t('meawdoku.modeCat') : t('meawdoku.modeX')}</button>
          {/if}
        </div>
      {/if}
    {/if}
  {/if}
  {#if soundOpen}
    <!-- Compact sound popover: BGM / SFX volume + quick mute, right inside Meawdoku (central sound module controls). -->
    <div class="mwd-sound-bg" role="presentation" data-testid="mwd-sound-bg" onclick={() => (soundOpen = false)}></div>
    <div class="mwd-sound-pop" class:lobby={phase === 'intro'} role="dialog" aria-label={t('meawdoku.sound')} data-testid="mwd-sound-pop">
      <div class="mwd-sound-head">
        <p class="mwd-sound-title">{t('meawdoku.sound')}</p>
        <button type="button" class="mwd-sound-close" data-testid="mwd-sound-close" aria-label={t('meawdoku.soundClose')} onclick={() => (soundOpen = false)}>✕</button>
      </div>
      <SoundSettingsControls compact previewPack={MEAWDOKU_SOUND_PACK} />
    </div>
  {/if}
</div>
{#if seasonAlbumOpen}
  <SeasonFishAlbum onClose={() => (seasonAlbumOpen = false)} />
{/if}
{#if lbOpen}
  <BoardLeaderboardSheet board={lbOpen.challengeId} difficulty={lbOpen.difficulty} boardNo={lbOpen.board} isChallenge={lbOpen.isChallenge} onClose={() => (lbOpen = null)} />
{/if}
{#if help}
  <LabDialog testid="mwd-help">
    <section class="mwd-card mwd-help" data-testid="mwd-help-card">
      <h2 class="mwd-say">{t('meawdoku.howtoTitle')}</h2>
      {@render ruleCards(false)}
      <p class="mwd-kicker">{t('meawdoku.controls')}</p>
      <ul class="mwd-ctrls">
        <li><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="var(--mwd-eye)"/></svg><span>{t('meawdoku.ctrl.tap')}</span></li>
        <li><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="12" r="3" fill="var(--mwd-eye)"/><circle cx="16" cy="12" r="3" fill="var(--mwd-stripe)"/></svg><span>{t('meawdoku.ctrl.double')}</span></li>
        <li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 16c4-1 8-6 14-8" fill="none" stroke="var(--mwd-eye)" stroke-width="2" stroke-linecap="round"/><path d="M15 6l4 2-3 3" fill="none" stroke="var(--mwd-eye)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>{t('meawdoku.ctrl.drag')}</span></li>
      </ul>
      <p class="mwd-kicker" data-testid="mwd-help-stars-title">{t('meawdoku.starRulesTitle')} · {t('meawdoku.diff.' + helpDiff)}</p>
      <ul class="mwd-starlist" data-testid="mwd-help-stars" data-diff={helpDiff}>
        {#each helpStars as c, k (c.id)}<li data-check={c.id}><span class="mwd-check-star" aria-hidden="true">★</span><span>{k + 1}. {textOf(c.label, c.id)}</span></li>{/each}
      </ul>
      <p class="mwd-kicker" data-testid="mwd-help-combo-title">{t('meawdoku.comboRulesTitle')} · {t('meawdoku.diff.' + helpDiff)}</p>
      <ul class="mwd-starlist" data-testid="mwd-help-combo" data-diff={helpDiff}>
        {#if helpCombo.comboDecaySec > 0}
          <li><span>{t('meawdoku.comboRules', { sec: helpCombo.comboDecaySec, pts: helpCombo.comboStepPoints, p2: helpCombo.comboStepPoints * 2 })}</span></li>
          <li><span>{t('meawdoku.comboRulesTiers')}</span></li>
        {:else}
          <li><span>{t('meawdoku.comboRulesOff')}</span></li>
        {/if}
      </ul>
      <ul class="mwd-howto" data-testid="mwd-help-tips">
        <li>{t('meawdoku.tip.life')}</li>
        <li>{t('meawdoku.tip.mode')}</li>
      </ul>
      {#if phase !== 'challenge'}<button type="button" class="mwd-ghost" data-testid="mwd-help-lesson" onclick={() => { help = false; lesson('trial'); }}>{t('meawdoku.tryLesson')}</button>{/if}
      <button type="button" class="mwd-primary" data-testid="mwd-help-close" onclick={() => (help = false)}>{t('meawdoku.gotIt')}</button>
    </section>
  </LabDialog>
{/if}
{#if clearPage}
  <FirstClearPage gameLabel={t('meawdoku.title')} onContinue={finishClear} />
{/if}

{#snippet catFace(kind: string, idle: CatIdleMotion | null = null)}
  <img class="mwd-cat {kind}" class:mwd-idle-wiggle={idle === 'wiggle'} class:mwd-idle-hop={idle === 'hop'} class:mwd-idle-squish={idle === 'squish'} class:mwd-idle-peek={idle === 'peek'} data-idle={idle ?? undefined} src={CAT_ICON[kind] ?? catIconNormalUrl} alt="" draggable="false" />
{/snippet}

{#snippet ruleIcon(dark: readonly number[])}
  <svg class="mwd-ricon" viewBox="0 0 36 36" aria-hidden="true">
    {#each [0, 1, 2, 3, 4, 5, 6, 7, 8] as i (i)}
      {@const box = ruleCell(i)}
      {#if dark.includes(i)}
        <rect x={box.x} y={box.y} width="10" height="10" rx="2.2" fill="var(--mwd-eye)"/>
        <path d={`M${box.x + 2.5} ${box.y + 2.5}l5 5M${box.x + 7.5} ${box.y + 2.5}l-5 5`} stroke="var(--mwd-catch)" stroke-width="1.35" stroke-linecap="round"/>
      {:else if i !== 4}
        <rect x={box.x} y={box.y} width="10" height="10" rx="2.2" fill="var(--mwd-tile)"/>
      {:else}
        <rect x={box.x} y={box.y} width="10" height="10" rx="2.2" fill="var(--mwd-fur)"/>
        <g class="mini" transform={`translate(${box.x + 0.4} ${box.y - 0.2})`}>
          <path class="fur" d="M1.7 3.5C1.3 1.6 2.4.7 3.4 1.2 4 1.6 3.9 2.8 3.3 3.4z"/>
          <path class="fur" d="M7.5 3.5C7.9 1.6 6.8.7 5.8 1.2 5.2 1.6 5.3 2.8 5.9 3.4z"/>
          <ellipse class="fur" cx="4.6" cy="5.7" rx="3.5" ry="3"/>
          <ellipse class="ink" cx="3.3" cy="5.5" rx=".72" ry=".85"/>
          <ellipse class="ink" cx="5.9" cy="5.5" rx=".72" ry=".85"/>
          <circle class="catch" cx="3.05" cy="5.2" r=".28"/>
          <circle class="catch" cx="5.65" cy="5.2" r=".28"/>
          <path class="nose" d="M4.6 6.3 4.15 6.9h.9z"/>
        </g>
      {/if}
    {/each}
  </svg>
{/snippet}

{#snippet plaTu(dim: boolean, flipping: boolean)}
  <img class="mwd-mack" class:gone={dim} class:flip={flipping} src={plaTuUrl} alt="" />
{/snippet}

{#snippet markX(draw: boolean, out: boolean, ghost: boolean)}
  <svg class="mwd-x" class:draw class:out class:ghost viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="var(--mwd-eye)" stroke-width="3.4" stroke-linecap="round"/>
  </svg>
{/snippet}

{#snippet ruleCards(withInfo: boolean)}
  <div class="mwd-stripbox" class:mwd-slot-hint={withInfo && !!hint}>
    {#if withInfo}
      <button type="button" class="mwd-ibtn" data-testid="mwd-rules-btn" aria-label={t('meawdoku.rulesBtn')} onclick={() => (help = true)}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="5.1" r=".9" fill="currentColor"/><path d="M8 7.3v4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
      </button>
    {/if}
    <ol class="mwd-strip" data-testid={withInfo ? 'mwd-strip' : 'mwd-intro-rules'}>
      {#each RULE_CARDS as card (card.id)}
        <li class="mwd-rule" data-testid="mwd-rule" data-rule={card.id}>
          {@render ruleIcon(card.dark)}
          <span>{t(card.label)}</span>
        </li>
      {/each}
    </ol>
    {#if withInfo && hint}
      <!-- Active hint takes over the rules-strip slot (same box, same height) so the board never shifts. -->
      <section class="mwd-hint mwd-hint-slot" data-testid="mwd-hint" data-rule={hint.ruleId} aria-live="polite">
        <p data-testid="mwd-hint-why">{hintText(hint)}</p>
      </section>
    {/if}
  </div>
{/snippet}

<style>
  .mwd {
    position: absolute; inset: 0; display: flex; flex-direction: column; gap: 6px; padding: 8px 8px 10px; box-sizing: border-box;
    background: var(--surface); color: var(--text); overflow: hidden;
  }
  .mwd-card { margin: auto 8px; padding: 14px; border-radius: 18px; background: var(--hud); color: var(--text); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 10px; box-shadow: 0 10px 24px color-mix(in srgb, var(--shade) 18%, transparent); }
  /* Challenge Intro: warm cream card, espresso ink, compact challenger record (no breakdown). */
  .mwd-chal { background: var(--mwd-paper, var(--hud)); color: var(--mwd-eye, var(--text)); border-color: var(--mwd-ink-18, var(--border)); text-align: center; gap: 8px; }
  .mwd-chal-title { margin: 0; font-size: 26px; font-weight: 900; line-height: 1.2; }
  .mwd-chal-about { margin: 0; font-size: var(--fs-sm, 13px); line-height: 1.45; color: color-mix(in srgb, var(--mwd-eye, var(--text)) 82%, transparent); }
  .mwd-chal-badge { margin: 2px auto 0; padding: 3px 12px; border-radius: 999px; background: var(--mwd-eye, var(--text)); color: var(--mwd-fur, var(--surface)); font-size: 13px; font-weight: 800; }
  .mwd-chal-record { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 14px; background: var(--mwd-cream, var(--surface)); border: 1px solid var(--mwd-ink-12, var(--border)); }
  .mwd-chal-kicker { margin: 0; font-size: 12px; font-weight: 800; letter-spacing: 0.02em; opacity: 0.8; }
  .mwd-chal-stars { font-size: 30px; }
  .mwd-chal-stars .on { color: color-mix(in srgb, var(--mwd-apply) 70%, var(--text)); -webkit-text-stroke: 1px color-mix(in srgb, var(--mwd-ink) 75%, transparent); paint-order: stroke fill; text-shadow: 0 1px 0 color-mix(in srgb, var(--mwd-ink) 45%, transparent); }
  .mwd-chal-stats { display: flex; justify-content: center; gap: 10px; }
  .mwd-chal-stat { flex: 1; display: flex; flex-direction: column; gap: 2px; padding: 6px 4px; border-radius: 10px; background: color-mix(in srgb, var(--mwd-paper, var(--hud)) 70%, transparent); }
  .mwd-chal-stat span { font-size: 12px; opacity: 0.8; }
  .mwd-chal-stat b { font-size: 22px; font-variant-numeric: tabular-nums; }
  .mwd-chal-invite { margin: 0; padding: 10px 12px; border-radius: 14px; background: var(--mwd-cream, var(--surface)); border: 1px dashed var(--mwd-ink-18, var(--border)); font-weight: 700; }
  .mwd-chal-start { min-height: 50px; font-size: 17px; margin-top: 4px; }
  .mwd-hello .mwd-cat { width: 84px; height: 84px; }
  .mwd-howto { margin: 0; padding: 6px 10px 6px 22px; border-radius: 12px; border: 1px dashed color-mix(in srgb, var(--accent) 70%, var(--border)); font-size: var(--fs-sm, 13px); line-height: 1.45; }
  .mwd-howto li { margin: 4px 0; }
  .mwd-rulesum, .mwd-msg, .mwd-meta, .mwd-say { margin: 0; }
  .mwd-rulesum, .mwd-msg, .mwd-meta { font-size: var(--fs-sm, 13px); color: var(--text-muted); text-align: center; }
  .mwd-say { font-weight: 800; text-align: center; }
  .mwd-primary, .mwd-ghost, .mwd-tool { min-height: 44px; border-radius: 12px; font: inherit; font-weight: 800; border: 1px solid var(--border); padding: 0 12px; }
  .mwd-primary { background: var(--accent); color: var(--accent-ink); }
  .mwd-ghost, .mwd-tool { background: var(--hud); color: var(--text); }
  .mwd-tool { font-size: var(--fs-sm, 13px); }
  .mwd-tool.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
  button:disabled { opacity: 0.45; }
  button:focus-visible, .mwd-cell:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .mwd-row { display: flex; gap: 8px; }
  .mwd-row > * { flex: 1; }
  /* Same outer height as the .mwd-tools bar (44 px buttons + 6 px padding) so swapping to ยกเลิก / ใช้คำใบ้ does not move the board. */
  .mwd-row.mwd-hint-actions { padding: 6px 0; }
  .mwd-building { margin: auto; color: var(--text-muted); }
  .mwd-top { display: flex; align-items: center; gap: 6px; min-height: 26px; font-size: 12px; font-variant-numeric: tabular-nums; }
  .mwd-badge { border-radius: 999px; background: var(--mwd-eye); color: var(--mwd-fur); padding: 2px 8px; font-size: 11px; }
  .mwd-boardno { flex: 1; min-width: 0; font-weight: 800; color: var(--mwd-eye); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mwd-pills { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .mwd-pill { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 32px; border-radius: 999px; background: var(--mwd-cream); box-shadow: 0 2px 8px var(--mwd-ink-12); font-weight: 800; color: var(--mwd-eye); }
  .mwd-countcat { width: 22px; height: 22px; display: grid; }
  .mwd-countcat :global(.mwd-cat) { width: 22px; height: 22px; }
  .mwd-clock, .mwd-score { font-weight: 800; white-space: nowrap; }
  .mwd-score, .mwd-final { color: var(--coin, var(--accent)); }
  /* HUD score: same warm, high-contrast mix as the win dialog score. */
  .mwd-top .mwd-score { color: color-mix(in srgb, var(--mwd-apply) 40%, var(--text)); }
  .mwd-final { margin: 0; text-align: center; font-size: 20px; font-weight: 800; }
  /* Mackerel lives: ~25% smaller than the 32 px icons so they sit comfortably inside the pill with air above and below. */
  .mwd-fish { display: flex; align-items: center; justify-content: center; gap: 4px; padding: 4px 10px; box-sizing: border-box; }
  .mwd-mack { width: 24px; height: 24px; object-fit: contain; display: block; }
  .mwd-mack.gone { opacity: 0.28; filter: grayscale(1); }
  .mwd-mack.flip { animation: mwd-flip 400ms ease; }
  .mwd-stripbox { position: relative; border-radius: 14px; background: var(--mwd-paper); border: 1px solid var(--mwd-ink-12); padding: 6px 8px 6px 6px; }
  .mwd-strip { list-style: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; margin: 0; padding: 0; }
  .mwd-rule { margin: 0; display: flex; align-items: center; gap: 4px; min-width: 0; }
  .mwd-rule span { font-size: 10px; font-weight: 800; line-height: 1.15; color: var(--mwd-eye); }
  .mwd-ricon { width: 34px; height: 34px; flex: none; }
  .mwd-ricon .fur { fill: var(--mwd-fur); stroke: var(--mwd-eye); stroke-width: 0.45; stroke-linejoin: round; }
  .mwd-ricon .ink { fill: var(--mwd-eye); }
  .mwd-ricon .catch { fill: var(--mwd-catch); }
  .mwd-ricon .nose { fill: var(--mwd-nose); }
  .mwd-ibtn { position: absolute; top: -6px; right: -4px; width: 22px; height: 22px; border-radius: 999px; border: 1px solid var(--mwd-ink-18); background: var(--mwd-fur); color: var(--mwd-eye); padding: 0; display: grid; place-items: center; }
  .mwd-ibtn svg { width: 14px; height: 14px; }
  /* Play area: the companion strip and a tray that hugs the board, centred together so no tall empty card is left. */
  .mwd-arena { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; gap: 6px; container-type: size; }
  .mwd-tray {
    flex: 0 1 auto; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 9px; border-radius: 20px;
    background:
      linear-gradient(180deg, color-mix(in srgb, var(--mwd-wood) 55%, var(--mwd-cream)), color-mix(in srgb, var(--mwd-wood) 80%, var(--mwd-wood-edge)));
    border: 2px solid var(--mwd-wood-edge);
    box-shadow:
      inset 0 2px 0 color-mix(in srgb, var(--mwd-fur-highlight) 70%, transparent),
      inset 0 -3px 0 color-mix(in srgb, var(--mwd-wood-edge) 70%, transparent),
      inset 0 0 0 5px color-mix(in srgb, var(--mwd-cream) 55%, transparent),
      0 8px 18px var(--mwd-ink-18);
  }
  /* Top band (46px) is reserved for the combo callout above the companion cat's head, so the badge never overlaps the ears or the rules strip. */
  .mwd-mate { flex: none; position: relative; display: flex; align-items: flex-end; justify-content: center; gap: 14px; height: 112px; padding-top: 46px; box-sizing: border-box; pointer-events: none; }
  .mwd-mate-cat { display: block; position: relative; z-index: 1; width: 86px; height: 64px; margin-bottom: -4px; }
  .mwd-mate-cat .mwd-mate-img { position: absolute; left: 0; bottom: 0; width: 100%; height: auto; }
  /* Little round cushion the companion sits on. */
  .mwd-mate-bed { position: absolute; left: 50%; bottom: 0; width: 118px; height: 22px; transform: translateX(-50%); border-radius: 50%; background: linear-gradient(180deg, color-mix(in srgb, var(--mwd-wood) 45%, var(--mwd-cream)), var(--mwd-wood)); border: 2px solid var(--mwd-wood-edge); box-shadow: inset 0 2px 0 color-mix(in srgb, var(--mwd-fur-highlight) 60%, transparent), 0 3px 5px var(--mwd-ink-14); }
  .mwd-mate-cat :global(.mwd-cat) { width: 100%; height: 100%; }
  .mwd-mate[data-mood='cheer'] .mwd-mate-cat { animation: mwd-cheer 700ms ease-in-out infinite alternate; }
  .mwd-mate[data-mood='startled'] .mwd-mate-cat { animation: mwd-shake 400ms ease; }
  .mwd-mate[data-mood='happy'] .mwd-mate-cat { animation: mwd-hop 350ms ease; }
  .mwd-paw { width: 28px; height: 25px; margin-bottom: 6px; fill: var(--mwd-wood-edge); opacity: 0.75; }
  .mwd-paw.flip { transform: scaleX(-1) rotate(12deg); }
  .mwd-paw:not(.flip) { transform: rotate(-12deg); }
  .mwd-mate-spark { position: absolute; left: calc(50% + 28px); top: 0; z-index: 2; width: 14px; height: 14px; background: var(--mwd-spark); clip-path: polygon(50% 0, 61% 38%, 100% 50%, 61% 62%, 50% 100%, 39% 62%, 0 50%, 39% 38%); animation: mwd-spark 900ms ease; }
  @keyframes mwd-cheer { from { transform: translateY(0) rotate(-3deg); } to { transform: translateY(-5px) rotate(3deg); } }
  @keyframes mwd-hop { 0% { transform: translateY(0); } 40% { transform: translateY(-6px); } 100% { transform: translateY(0); } }
  .mwd-board {
    position: relative; width: min(100%, 100cqh - 118px, 560px); aspect-ratio: 1; max-height: 100%;
    display: grid; grid-template-columns: repeat(var(--n), 1fr); grid-template-rows: repeat(var(--n), 1fr);
    gap: 3px; border-radius: 10px; background: transparent; touch-action: none; user-select: none;
  }
  .mwd-cell {
    position: relative; min-width: 0; min-height: 0; display: flex; align-items: center; justify-content: center;
    background-color: var(--cushion); border-radius: 9px;
  }
  /* Soft pillow depth: light from the top, a gentle shade at the bottom, and a tiny lift off the tray. */
  .mwd-cell::before {
    content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; z-index: 0;
    background: linear-gradient(180deg, color-mix(in srgb, var(--mwd-fur-highlight) 34%, transparent), transparent 42%, color-mix(in srgb, var(--mwd-ink) 11%, transparent));
    box-shadow:
      inset 0 1.5px 0 color-mix(in srgb, var(--mwd-fur-highlight) 55%, transparent),
      inset 0 -2px 0 color-mix(in srgb, var(--mwd-ink) 13%, transparent),
      0 1.5px 2px color-mix(in srgb, var(--mwd-ink) 14%, transparent);
  }
  .mwd-cell > :global(*) { position: relative; z-index: 1; }
  /* Gentle seams between different cushions: a soft stitched line in the gap. */
  .mwd-cell.sR { border-top-right-radius: 5px; border-bottom-right-radius: 5px; }
  .mwd-cell.sL { border-top-left-radius: 5px; border-bottom-left-radius: 5px; }
  .mwd-cell.sB { border-bottom-left-radius: 5px; border-bottom-right-radius: 5px; }
  .mwd-cell.sT { border-top-left-radius: 5px; border-top-right-radius: 5px; }
  .mwd-cell.sR::after, .mwd-cell.sB::after { content: ''; position: absolute; inset: 0; pointer-events: none; z-index: 0; }
  .mwd-seam { position: absolute; pointer-events: none; z-index: 0; border-radius: 2px; background: color-mix(in srgb, var(--mwd-ink) 55%, var(--mwd-wood-edge)); opacity: 0.42; }
  .mwd-seam.v { top: 16%; bottom: 16%; right: -2.5px; width: 2px; }
  .mwd-seam.h { left: 16%; right: 16%; bottom: -2.5px; height: 2px; }
  .mwd-borders .bR .mwd-seam.v { width: 3px; right: -3px; top: 2%; bottom: 2%; background: var(--mwd-ink); opacity: 0.55; }
  .mwd-borders .bB .mwd-seam.h { height: 3px; bottom: -3px; left: 2%; right: 2%; background: var(--mwd-ink); opacity: 0.55; }
  /* showRegionBorders: noticeably stronger, darker band on the cushion edge, drawn over the pillow shading. */
  .mwd-borders .bR::before { box-shadow: inset -3.5px 0 0 var(--mwd-ink-28), inset 0 1.5px 0 color-mix(in srgb, var(--mwd-fur-highlight) 55%, transparent), inset 0 -2px 0 color-mix(in srgb, var(--mwd-ink) 13%, transparent), 0 1.5px 2px color-mix(in srgb, var(--mwd-ink) 14%, transparent); }
  .mwd-borders .bB::before { box-shadow: inset 0 -3.5px 0 var(--mwd-ink-28), inset 0 1.5px 0 color-mix(in srgb, var(--mwd-fur-highlight) 55%, transparent), 0 1.5px 2px color-mix(in srgb, var(--mwd-ink) 14%, transparent); }
  .mwd-borders .bR.bB::before { box-shadow: inset -3.5px 0 0 var(--mwd-ink-28), inset 0 -3.5px 0 var(--mwd-ink-28), inset 0 1.5px 0 color-mix(in srgb, var(--mwd-fur-highlight) 55%, transparent), 0 1.5px 2px color-mix(in srgb, var(--mwd-ink) 14%, transparent); }
  .mwd-patterns .p0 { background-image: repeating-linear-gradient(45deg, transparent 0 6px, var(--mwd-ink-16) 6px 7px); }
  .mwd-patterns .p1 { background-image: radial-gradient(circle, var(--mwd-ink-28) 1px, transparent 1.5px); background-size: 8px 8px; }
  .mwd-patterns .p2 { background-image: repeating-linear-gradient(0deg, transparent 0 5px, var(--mwd-ink-16) 5px 6px); }
  .mwd-patterns .p3 { background-image: repeating-linear-gradient(90deg, transparent 0 5px, var(--mwd-ink-16) 5px 6px); }
  .mwd-patterns .p4 { background-image: repeating-linear-gradient(-45deg, transparent 0 7px, var(--mwd-ink-16) 7px 8px); }
  .mwd-patterns .p5 { background-image: radial-gradient(circle at 30% 30%, var(--mwd-ink-20) 1.2px, transparent 1.6px); background-size: 9px 9px; }
  .mwd-patterns .p6 { background-image: repeating-linear-gradient(45deg, transparent 0 3px, var(--mwd-ink-12) 3px 4px), repeating-linear-gradient(-45deg, transparent 0 3px, var(--mwd-ink-12) 3px 4px); }
  .mwd-patterns .p7 { background-image: linear-gradient(var(--mwd-ink-14) 1px, transparent 1px); background-size: 100% 6px; }
  .mwd-patterns .p8 { background-image: linear-gradient(90deg, var(--mwd-ink-14) 1px, transparent 1px); background-size: 6px 100%; }
  .mwd-patterns .p9 { background-image: repeating-radial-gradient(circle at 50% 50%, transparent 0 3px, var(--mwd-ink-14) 3px 4px); }
  .mwd-cell.area { box-shadow: inset 0 0 0 100px color-mix(in srgb, var(--foam) 28%, transparent); }
  .mwd-cell.around { box-shadow: inset 0 0 0 100px color-mix(in srgb, var(--mwd-ink) 10%, transparent); }
  .mwd-cell.sel { box-shadow: inset 0 0 0 3px var(--accent); }
  .mwd-cell.hintrel { box-shadow: inset 0 0 0 100px color-mix(in srgb, var(--success) 28%, transparent); }
  .mwd-cell.hintlane { box-shadow: inset 0 0 0 100px color-mix(in srgb, var(--mwd-spark) 42%, transparent); }
  .mwd-cell.dim { filter: saturate(0.45) brightness(0.95); opacity: 0.62; }
  .mwd-cell.pt { --et: 3px; }
  .mwd-cell.pr { --er: 3px; }
  .mwd-cell.pb { --eb: 3px; }
  .mwd-cell.pl { --el: 3px; }
  .mwd-cell.pt, .mwd-cell.pr, .mwd-cell.pb, .mwd-cell.pl {
    box-shadow: inset 0 var(--et, 0px) 0 var(--mwd-catch), inset calc(var(--er, 0px) * -1) 0 0 var(--mwd-catch), inset 0 calc(var(--eb, 0px) * -1) 0 var(--mwd-catch), inset var(--el, 0px) 0 0 var(--mwd-catch);
  }
  .mwd-tag { position: absolute; top: 1px; left: 1px; min-width: 14px; height: 14px; padding: 0 3px; border-radius: 999px; background: var(--mwd-eye); color: var(--mwd-fur); font-size: 9px; font-weight: 800; line-height: 14px; text-align: center; z-index: 2; }
  /* Guided / hint target: the cushion stays steady with a calm static ring; only the preview cat / X inside blinks. */
  .mwd-cell.hinted { box-shadow: inset 0 0 0 3px var(--success); }
  .mwd-ghost { display: flex; width: 100%; height: 100%; align-items: center; justify-content: center; opacity: 0.88; }
  .mwd-x.ghost { opacity: 0.95; filter: drop-shadow(0 0 0.6px var(--mwd-catch)) drop-shadow(0 0 0.6px var(--mwd-catch)); }
  /* Only the preview cat / X blinks, so the "blinking" target is obvious on a phone while the cushion stays still. */
  .mwd-cell.hinted .mwd-ghost, .mwd-cell.hinted .mwd-x.ghost { animation: mwd-ghost-blink 1s ease-in-out infinite; }
  .mwd-cell.pop { animation: mwd-squash 350ms ease; }
  .mwd-cell.bad { animation: mwd-shake 400ms ease; }
  .mwd-x { width: 48%; height: 48%; }
  .mwd-kicker { margin: 0; font-size: 12px; font-weight: 800; color: var(--mwd-eye); }
  .mwd-ctrls { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  .mwd-ctrls li { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; }
  .mwd-ctrls svg { width: 28px; height: 28px; flex: none; background: var(--mwd-cream); border-radius: 8px; }
  .mwd-note { margin: 0; font-size: 12px; color: var(--text-muted); text-align: center; }
  .mwd-help { gap: 8px; }
  .mwd-help .mwd-ricon { width: 40px; height: 40px; }
  .mwd-x.draw { animation: mwd-xin 120ms cubic-bezier(.2, .8, .2, 1) both; animation-delay: var(--d); }
  .mwd-x.out { animation: mwd-xout 100ms ease both; }
  .mwd-cat { width: 84%; height: 84%; object-fit: contain; overflow: visible; filter: drop-shadow(0 1px 0.5px var(--mwd-cat-shadow)); pointer-events: none; user-select: none; }
  .mwd-cat .fur { fill: var(--mwd-fur); stroke: var(--mwd-eye); stroke-width: 1.7; stroke-linejoin: round; stroke-linecap: round; }
  .mwd-cat .inner { fill: var(--mwd-ear-pink); stroke: none; }
  .mwd-cat .warm { fill: var(--mwd-fur-warm); stroke: none; opacity: 0.55; }
  .mwd-cat .hi { fill: var(--mwd-fur-highlight); stroke: none; opacity: 0.8; }
  .mwd-cat .stripe { fill: none; stroke: var(--mwd-stripe); stroke-width: 1.8; stroke-linecap: round; }
  .mwd-cat .stripe.soft { stroke: var(--mwd-stripe-soft); }
  .mwd-cat .blush { fill: var(--mwd-blush); stroke: none; opacity: 0.92; }
  .mwd-cat .ink { fill: var(--mwd-eye); stroke: none; }
  .mwd-cat .catch { fill: var(--mwd-catch); stroke: none; }
  .mwd-cat .nose { fill: var(--mwd-nose); stroke: none; }
  .mwd-cat .line { fill: none; stroke: var(--mwd-eye); stroke-width: 1.55; stroke-linecap: round; stroke-linejoin: round; }
  .mwd-cat .whisker { fill: none; stroke: var(--mwd-eye); stroke-width: 1.05; stroke-linecap: round; opacity: 0.72; }
  .mwd-cat .smile { fill: var(--mwd-nose); stroke: var(--mwd-eye); stroke-width: 1.2; }
  .mwd-cat .spark { fill: var(--mwd-spark); stroke: var(--mwd-eye); stroke-width: 0.6; stroke-linejoin: round; }
  .mwd-cat .eye-o { fill: var(--mwd-fur-highlight); stroke: var(--mwd-eye); stroke-width: 1.35; }
  .mwd-cat .sweat { fill: var(--mwd-sweat); stroke: var(--mwd-eye); stroke-width: 1; stroke-linejoin: round; }
  .mwd-cat .tear { fill: none; stroke: var(--mwd-fish); stroke-width: 1.3; }
  .mwd-cat .face { display: none; }
  .mwd-cat.normal .face-normal, .mwd-cat.happy .face-happy, .mwd-cat.startled .face-startled, .mwd-cat.sad .face-sad { display: inline; }
  .mwd-cat .joy { stroke-width: 2.15; }
  .mwd-cat .ear-l { transform-origin: 20px 22px; animation: mwd-ear 3.4s ease-in-out infinite; }
  .mwd-cat .ear-r { transform-origin: 44px 22px; animation: mwd-ear 3.4s ease-in-out 0.45s infinite; }
  .mwd-cat.sad .ear-l { animation: none; transform: rotate(-16deg); }
  .mwd-cat.sad .ear-r { animation: none; transform: rotate(16deg); }
  .mwd-cell.pop .mwd-cat { animation: mwd-pop 350ms cubic-bezier(.2, .8, .2, 1); }
  /* Placed-cat idle motions: short, transform-only, on the inner icon. The placement pop above wins while it plays. */
  .mwd-cell .mwd-cat.mwd-idle-wiggle { transform-origin: 50% 85%; animation: mwd-idle-wiggle 800ms ease-in-out; }
  .mwd-cell .mwd-cat.mwd-idle-hop { transform-origin: 50% 100%; animation: mwd-idle-hop 760ms ease-in-out; }
  .mwd-cell .mwd-cat.mwd-idle-squish { transform-origin: 50% 100%; animation: mwd-idle-squish 720ms ease-in-out; }
  .mwd-cell .mwd-cat.mwd-idle-peek { transform-origin: 50% 80%; animation: mwd-idle-peek 840ms ease-in-out; }
  .mwd-cell.pop .mwd-cat.mwd-idle-wiggle, .mwd-cell.pop .mwd-cat.mwd-idle-hop,
  .mwd-cell.pop .mwd-cat.mwd-idle-squish, .mwd-cell.pop .mwd-cat.mwd-idle-peek { animation: mwd-pop 350ms cubic-bezier(.2, .8, .2, 1); }
  @keyframes mwd-idle-wiggle { 0%, 100% { transform: rotate(0deg); } 25% { transform: rotate(-8deg); } 55% { transform: rotate(8deg); } 80% { transform: rotate(-4deg); } }
  @keyframes mwd-idle-hop { 0%, 100% { transform: translateY(0) scale(1, 1); } 30% { transform: translateY(0) scale(1.06, 0.92); } 60% { transform: translateY(-5px) scale(0.96, 1.06); } 82% { transform: translateY(0) scale(1.03, 0.97); } }
  @keyframes mwd-idle-squish { 0%, 100% { transform: scale(1, 1); } 35% { transform: scale(1.10, 0.90); } 70% { transform: scale(0.94, 1.08); } }
  @keyframes mwd-idle-peek { 0%, 100% { transform: rotate(0deg) translateY(0); } 30% { transform: rotate(10deg) translateY(-2px); } 55% { transform: rotate(10deg) translateY(-2px); } 80% { transform: rotate(-7deg); } }
  .mwd-board.lose { filter: saturate(0.7) brightness(0.92); }
  .mwd-tools { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 6px; padding: 6px; border-radius: 16px; background: var(--mwd-cream); box-shadow: 0 4px 12px var(--mwd-ink-12); }
  .mwd-tools .mwd-tool { white-space: nowrap; padding: 0 6px; background: var(--mwd-fur); color: var(--mwd-eye); border-color: transparent; box-shadow: 0 2px 0 var(--mwd-ink-12); border-radius: 12px; }
  /* Gameplay helper bar as cozy rounded-square icon cards (Undo / Hint / Clear X). Same outer height as the old text bar
     (52 px cards + 2 px padding = 44 px buttons + 6 px padding), so the board and the hint Cancel / Accept row keep their place.
     The tutorial bar keeps its text buttons. */
  .mwd-tools.mwd-iconbar { display: flex; justify-content: center; align-items: center; gap: 18px; padding: 2px 6px; background: transparent; box-shadow: none; }
  .mwd-tools.mwd-iconbar .mwd-tool:not(.mwd-iconbtn) { flex: 0 1 auto; min-width: 64px; min-height: 52px; padding: 0 12px; }
  .mwd-tools.mwd-iconbar .mwd-iconbtn {
    position: relative; flex: none; width: 56px; height: 52px; min-height: 52px; padding: 0; display: grid; place-items: center;
    border-radius: 16px; background: var(--mwd-cream); border: 1.5px solid var(--mwd-ink-12);
    box-shadow: 0 3px 0 var(--mwd-ink-14), 0 6px 12px var(--mwd-ink-12);
    transition: transform 90ms ease, box-shadow 90ms ease;
  }
  .mwd-tools.mwd-iconbar .mwd-iconbtn:active:not(:disabled) { transform: translateY(2px); box-shadow: 0 1px 0 var(--mwd-ink-14), 0 2px 6px var(--mwd-ink-12); }
  .mwd-iconbtn svg { width: 32px; height: 32px; display: block; fill: none; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
  .mwd-ic-undo svg { stroke: color-mix(in srgb, var(--mwd-c8) 62%, var(--mwd-fish)); }
  .mwd-ic-clear svg { stroke: color-mix(in srgb, var(--mwd-apply) 62%, var(--mwd-x)); }
  .mwd-ic-clear svg .xin { stroke-width: 2.4; }
  .mwd-ic-hint svg .bulb { fill: color-mix(in srgb, var(--mwd-spark) 70%, var(--mwd-apply)); stroke: color-mix(in srgb, var(--mwd-apply) 72%, var(--mwd-eye)); stroke-width: 2.2; }
  .mwd-ic-hint svg .shine { stroke: var(--mwd-fur-highlight); stroke-width: 2; }
  .mwd-ic-hint svg .base { stroke: color-mix(in srgb, var(--mwd-wood-edge) 60%, var(--mwd-eye)); stroke-width: 2.6; }
  .mwd-ic-hint svg .ray { stroke: color-mix(in srgb, var(--mwd-apply) 80%, var(--mwd-spark)); stroke-width: 2.2; }
  .mwd-hint-badge {
    position: absolute; top: 1px; right: 1px; min-width: 19px; height: 19px; padding: 0 5px; box-sizing: border-box;
    display: grid; place-items: center; border-radius: 999px;
    background: color-mix(in srgb, var(--mwd-apply) 82%, var(--mwd-eye)); color: var(--mwd-apply-ink);
    border: 1.5px solid var(--mwd-cream); font-size: 11px; font-weight: 900; line-height: 1; font-variant-numeric: tabular-nums;
  }
  /* item-bag: bag fallback badge (bulbs left in the bag) is marked with a small bag tag and the accent colour. */
  .mwd-hint-badge.bag { background: var(--coin, var(--accent)); color: var(--coin-ink, var(--accent-ink)); }
  .mwd-hint-bagtag { position: absolute; bottom: 0; left: 1px; font-size: 11px; line-height: 1; }
  .mwd-ic-hint { position: relative; }
  .mwd-hint-badge.zero { background: color-mix(in srgb, var(--mwd-eye) 35%, var(--mwd-cream)); }
  .mwd-still .mwd-iconbtn { transition: none; }
  .mwd-hint { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 16px; background: var(--mwd-cream); box-shadow: 0 6px 16px var(--mwd-ink-16); }
  .mwd-apply { background: var(--mwd-apply); color: var(--mwd-apply-ink); border-color: transparent; border-radius: 999px; }
  .mwd-hint p { margin: 0; line-height: 1.45; }
  /* Hint in the rules-strip slot: the strip stays in flow but invisible, so the slot keeps its exact height. */
  .mwd-slot-hint > .mwd-strip, .mwd-slot-hint > .mwd-ibtn { visibility: hidden; }
  .mwd-hint.mwd-hint-slot { position: absolute; inset: 0; justify-content: center; gap: 0; padding: 2px 10px; border-radius: 13px; background: var(--mwd-paper); box-shadow: none; overflow: hidden; }
  .mwd-hint.mwd-hint-slot p { font-size: 12px; font-weight: 700; line-height: 1.2; text-align: center; color: var(--mwd-eye); display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; overflow: hidden; }
  .mwd-coach { gap: 3px; }
  .mwd-coach-step { align-self: flex-start; border-radius: 999px; background: var(--mwd-eye); color: var(--mwd-fur); padding: 1px 8px; font-size: 11px; font-weight: 800; }
  .mwd-coach-where { font-weight: 800; color: var(--mwd-eye); }
  .mwd-coach-nudge { font-weight: 700; color: color-mix(in srgb, var(--mwd-apply) 40%, var(--text)); }
  .mwd-pct { display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; min-height: 40px; padding: 6px 12px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--mwd-apply) 55%, var(--border)); background: color-mix(in srgb, var(--mwd-apply) 20%, var(--mwd-cream)); color: var(--text); font-weight: 800; font-size: var(--fs-sm, 13px); cursor: pointer; }
  .mwd-pct[data-state='offline'] { opacity: 0.75; font-weight: 600; }
  .mwd-runstats { margin: 0; display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  .mwd-runstats div { display: flex; flex-direction: column-reverse; align-items: center; gap: 1px; padding: 5px 2px; border-radius: 10px; background: var(--mwd-cream); }
  .mwd-runstats dt { font-size: 11px; color: var(--text-muted); white-space: nowrap; }
  .mwd-runstats dd { margin: 0; font-weight: 800; font-variant-numeric: tabular-nums; }
  /* Results content: no card chrome any more; it sits directly on the full-screen Results surface. */
  .mwd-end { position: relative; display: flex; flex-direction: column; gap: 7px; width: 100%; max-width: 400px; margin: auto; padding: 4px 0; box-sizing: border-box; color: var(--text); }
  .mwd:has(> .mwd-results) { padding: 0; gap: 0; }
  .mwd-results {
    position: relative; flex: 1; min-height: 0; overflow: hidden; overflow: clip; box-sizing: border-box;
    display: flex; flex-direction: column;
    background:
      radial-gradient(120% 70% at 50% 0%, color-mix(in srgb, var(--mwd-cream) 55%, var(--surface)), transparent 70%),
      var(--surface);
    color: var(--text);
  }
  .mwd-results-scroll {
    position: relative; z-index: 1; flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior-y: contain;
    display: flex; flex-direction: column; box-sizing: border-box;
    padding: 12px 20px max(14px, env(safe-area-inset-bottom));
    animation: mwd-lobby-pop 280ms cubic-bezier(0.2, 0.9, 0.3, 1.2) both;
  }
  .mwd-results .mwd-hello .mwd-cat { width: 80px; height: 80px; }
  .mwd-results .mwd-say { font-size: 22px; }
  .mwd-results .mwd-star-glyph { font-size: 34px; }
  .mwd-results .mwd-stargrid { max-width: 300px; }
  /* Star condition labels: small Thai text reads cramped and blobby when bold, so keep it regular/medium. */
  .mwd-results .mwd-star-label { font-size: 12.5px; font-weight: 400; line-height: 1.35; }
  .mwd-results .mwd-starcol.on .mwd-star-label { font-weight: 500; }
  /* The earned-star outline (-webkit-text-stroke on .mwd-stars .on) was inherited by the labels inside an earned
     column, which made the small Thai text look thick and blobby. Labels get no stroke or shadow. */
  .mwd-results .mwd-star-label { -webkit-text-stroke: 0; text-shadow: none; }
  /* Other small Thai labels on Results: ease the heaviest weights a little. */
  .mwd-results .mwd-starnew { font-weight: 600; }
  .mwd-results .mwd-pct { font-weight: 600; }
  .mwd-results .mwd-runstats dt { font-weight: 400; }
  .mwd-results .mwd-runstats div { padding: 6px 2px; }
  .mwd-results .mwd-break { padding: 7px 12px; gap: 2px; }
  .mwd-results .mwd-row > button, .mwd-results .mwd-end > .mwd-ghost, .mwd-results :global(.mg-share) { min-height: 46px; border-radius: 999px; }
  /*
   * Dark mode: the cream stat / breakdown / rank panels stay light in every theme, so their text uses the
   * always-dark Meawdoku ink instead of --text (which turns light on the dark "case" theme). Earned star labels
   * sit straight on the page surface, so they follow --text.
   */
  .mwd-results .mwd-starcol.on .mwd-star-label { color: var(--text); }
  .mwd-results .mwd-pct, .mwd-results .mwd-runstats dd, .mwd-results .mwd-break dt, .mwd-results .mwd-break-total dd { color: var(--mwd-ink, var(--text)); }
  .mwd-results .mwd-runstats dt { color: color-mix(in srgb, var(--mwd-ink, var(--text)) 72%, var(--mwd-cream)); }
  .mwd-results .mwd-break dd { color: color-mix(in srgb, var(--mwd-apply) 45%, var(--mwd-ink, var(--text))); }
  .mwd-results .mwd-break dd.minus, .mwd-results .mwd-break dd.zero { color: var(--mwd-ink, var(--text)); }
  .mwd-still .mwd-results-scroll { animation: none; }
  @media (prefers-reduced-motion: reduce) {
    .mwd-results-scroll { animation: none; }
  }
  @media (max-height: 760px) {
    .mwd-results .mwd-hello .mwd-cat { width: 76px; height: 76px; }
    .mwd-end { gap: 7px; }
  }
  .mwd-stars { position: relative; margin: 0; text-align: center; font-size: 28px; letter-spacing: 4px; color: var(--text-muted); }
  .mwd-stars > span { display: inline-block; }
  .mwd-hello { position: relative; display: flex; justify-content: center; }
  .mwd-end :global(.fx-sparkles) { inset: -6px; }
  /* Stars and score: warm amber stays bright on the dark case theme; on light cards it deepens toward the card's ink. */
  .mwd-end .mwd-stars .on { color: color-mix(in srgb, var(--mwd-apply) 70%, var(--text)); -webkit-text-stroke: 1px color-mix(in srgb, var(--mwd-ink) 75%, transparent); paint-order: stroke fill; text-shadow: 0 1px 0 color-mix(in srgb, var(--mwd-ink) 45%, transparent); }
  .mwd-end .mwd-final { color: color-mix(in srgb, var(--mwd-apply) 40%, var(--text)); }
  .mwd-stat { white-space: nowrap; }
  .mwd-break { margin: 0; padding: 6px 10px; border-radius: 12px; background: var(--mwd-cream); display: flex; flex-direction: column; gap: 2px; font-size: var(--fs-sm, 13px); }
  .mwd-break-row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  .mwd-break dt { margin: 0; text-align: left; color: var(--text); font-weight: 600; }
  .mwd-break dd { margin: 0; text-align: right; font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; color: color-mix(in srgb, var(--mwd-apply) 40%, var(--text)); }
  .mwd-break dd.minus, .mwd-break dd.zero { color: var(--text); }
  .mwd-break-tier { margin-left: 0.25em; color: var(--text-muted); font-weight: 600; }
  .mwd-break-total { margin-top: 3px; padding-top: 3px; border-top: 1px solid var(--border); }
  .mwd-break-total dt, .mwd-break-total dd { font-weight: 800; }
  /* Collapsible score breakdown under the total score (collapsed by default). The toggle is a small warm cream pill
     that hugs its label; the panel opens right beneath it, above the percentile line. */
  .mwd-breakbox { display: flex; flex-direction: column; align-items: stretch; gap: 6px; margin-top: -3px; }
  .mwd-break-toggle {
    align-self: center; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    min-height: 36px; padding: 4px 16px; border-radius: 999px; cursor: pointer; touch-action: manipulation;
    border: 1px solid color-mix(in srgb, var(--mwd-apply) 38%, var(--border));
    background: color-mix(in srgb, var(--mwd-apply) 10%, var(--mwd-cream));
    color: var(--mwd-ink, var(--text)); font: inherit; font-size: var(--fs-sm, 13px); font-weight: 600; line-height: 1.3;
  }
  .mwd-break-toggle:hover { background: color-mix(in srgb, var(--mwd-apply) 18%, var(--mwd-cream)); }
  .mwd-break-chev { display: inline-block; font-size: 12px; line-height: 1; transition: transform 160ms ease; }
  .mwd-breakbox[data-open="yes"] .mwd-break-chev { transform: rotate(180deg); }
  .mwd-still .mwd-break-chev { transition: none; }
  @media (prefers-reduced-motion: reduce) { .mwd-break-chev { transition: none; } }
  /* Author display rules would otherwise override the UA [hidden] rule. */
  .mwd-break[hidden] { display: none; }
  .mwd-seg-stars { font-size: 11px; font-weight: 700; color: var(--text-muted); }
  /* Win dialog: 3 equal columns, one large star each with its condition label directly below. */
  .mwd-starwrap { width: 100%; }
  /* Columns pulled together and centred instead of spread across the dialog; each column stays wide enough for the normal/hard goal label to wrap into 2 lines. */
  .mwd-stargrid { list-style: none; margin: 0 auto; padding: 0; width: 100%; max-width: 248px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 2px 8px; letter-spacing: 0; align-items: start; }
  .mwd-starcol { display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 0; text-align: center; }
  .mwd-star-glyph { font-size: 30px; line-height: 1.1; letter-spacing: 0; }
  .mwd-end .mwd-star-glyph.on { color: color-mix(in srgb, var(--mwd-apply) 70%, var(--text)); -webkit-text-stroke: 1px color-mix(in srgb, var(--mwd-ink) 75%, transparent); paint-order: stroke fill; text-shadow: 0 1px 0 color-mix(in srgb, var(--mwd-ink) 45%, transparent); }
  .mwd-star-label { font-size: 11.5px; line-height: 1.3; font-weight: 600; color: var(--text-muted); text-wrap: balance; overflow-wrap: anywhere; }
  .mwd-starcol.on .mwd-star-label { color: var(--mwd-ink, var(--text)); font-weight: 700; }
  .mwd-check-star { width: 1.1em; text-align: center; }
  .mwd-starlist { list-style: none; margin: 0; padding: 6px 10px; border-radius: 12px; background: color-mix(in srgb, var(--mwd-apply, var(--accent)) 10%, var(--hud)); display: flex; flex-direction: column; gap: 2px; font-size: var(--fs-sm, 13px); }
  .mwd-starlist li { display: flex; align-items: center; gap: 6px; }
  .mwd-starlist .mwd-check-star { color: color-mix(in srgb, var(--mwd-apply) 70%, var(--text)); }
  .mwd-starnew { margin: 0; align-self: center; padding: 1px 10px; border-radius: 999px; font-weight: 800; font-size: var(--fs-sm, 13px); background: color-mix(in srgb, var(--mwd-apply, var(--accent)) 22%, var(--hud)); color: var(--text); }
  .mwd-share { display: flex; }
  .mwd-share > :global(.mg-share) { flex: 1; }
  @keyframes mwd-xin { from { transform: scale(0.4); opacity: 0; } to { transform: scale(1); opacity: 1; } }
  @keyframes mwd-xout { to { transform: scale(0.4); opacity: 0; } }
  @keyframes mwd-pop { 0% { transform: translateY(-20%) scale(0.55); } 60% { transform: translateY(0) scale(1.08); } 100% { transform: none; } }
  @keyframes mwd-squash { 40% { transform: scale(0.96, 0.92); } 100% { transform: none; } }
  @keyframes mwd-shake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-3px); } 75% { transform: translateX(3px); } }
  @keyframes mwd-flip { 0% { transform: rotate(0); opacity: 1; } 100% { transform: rotate(-50deg); opacity: 0.3; } }
  @keyframes mwd-ghost-blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.12; } }
  @keyframes mwd-ear { 0%, 72%, 100% { transform: rotate(0deg); } 80% { transform: rotate(-8deg); } 88% { transform: rotate(4deg); } }
  @keyframes mwd-spark { from { opacity: 0; transform: scale(0.8); } 40% { opacity: 1; } to { opacity: 0; transform: scale(1.15); } }
  /* Combo callout: centred horizontally over the companion cat, sitting in the reserved 46 px band above its ears. Only the big bold praise word. */
  .mwd-combo {
    position: absolute; left: 50%; top: 1px; bottom: auto; transform: translateX(-50%); z-index: 3;
    display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 96px; max-width: min(300px, 88vw); min-height: 40px;
    padding: 3px 18px 4px; box-sizing: border-box;
    border-radius: 16px; background: var(--mwd-cream); box-shadow: 0 2px 8px var(--mwd-ink-12); pointer-events: none;
    font-weight: 900; color: var(--mwd-eye);
  }
  .mwd-combo.hot { background: color-mix(in srgb, var(--mwd-apply) 22%, var(--mwd-cream)); }
  .mwd-combo-body { display: flex; flex-direction: column; align-items: center; transform-origin: 50% 100%; animation: mwd-combo-in 460ms cubic-bezier(0.2, 0.9, 0.3, 1) both; }
  .mwd-combo-tier {
    display: block; white-space: nowrap; text-align: center; line-height: 1.15; font-size: 26px; font-weight: 900; font-style: italic; letter-spacing: 0.2px;
    color: color-mix(in srgb, var(--mwd-apply) 78%, var(--mwd-eye));
    -webkit-text-stroke: 0.6px color-mix(in srgb, var(--mwd-apply) 60%, var(--mwd-eye)); paint-order: stroke fill;
    text-shadow: 0 1.5px 0 color-mix(in srgb, var(--mwd-eye) 22%, transparent);
  }
  /* Spring pop-in: overshoot, a playful tilt, then a small settle bounce. */
  @keyframes mwd-combo-in {
    0% { opacity: 0; transform: scale(0.3) rotate(-10deg) translateY(6px); }
    45% { opacity: 1; transform: scale(1.22) rotate(5deg) translateY(-2px); }
    68% { transform: scale(0.93) rotate(-3deg); }
    84% { transform: scale(1.05) rotate(1.5deg); }
    100% { opacity: 1; transform: none; }
  }
  /* Mini 4-point sparkles flanking the combo text, bursting outward on each rise. */
  .mwd-combo-spark { position: absolute; fill: var(--mwd-spark); stroke: color-mix(in srgb, var(--mwd-apply) 55%, var(--mwd-eye)); stroke-width: 1.2; stroke-linejoin: round; opacity: 0; pointer-events: none; }
  .mwd-combo-spark.l { left: -13px; top: 4px; width: 15px; height: 15px; animation: mwd-combo-spark-l 620ms ease-out 60ms both; }
  .mwd-combo-spark.r { right: -12px; bottom: 3px; width: 13px; height: 13px; animation: mwd-combo-spark-r 620ms ease-out 120ms both; }
  .mwd-combo-spark.t { right: 14px; top: -9px; width: 9px; height: 9px; animation: mwd-combo-spark-t 560ms ease-out 180ms both; }
  @keyframes mwd-combo-spark-l {
    0% { opacity: 0; transform: translate(8px, 4px) scale(0.2) rotate(-30deg); }
    35% { opacity: 1; transform: translate(0, 0) scale(1.25) rotate(0deg); }
    70% { opacity: 1; transform: translate(-2px, -2px) scale(1) rotate(15deg); }
    100% { opacity: 0; transform: translate(-5px, -5px) scale(0.4) rotate(30deg); }
  }
  @keyframes mwd-combo-spark-r {
    0% { opacity: 0; transform: translate(-8px, -4px) scale(0.2) rotate(30deg); }
    35% { opacity: 1; transform: translate(0, 0) scale(1.25) rotate(0deg); }
    70% { opacity: 1; transform: translate(2px, 2px) scale(1) rotate(-15deg); }
    100% { opacity: 0; transform: translate(5px, 4px) scale(0.4) rotate(-30deg); }
  }
  @keyframes mwd-combo-spark-t {
    0% { opacity: 0; transform: translateY(5px) scale(0.2); }
    35% { opacity: 1; transform: translateY(0) scale(1.3) rotate(20deg); }
    100% { opacity: 0; transform: translateY(-4px) scale(0.4) rotate(45deg); }
  }
  /* +bonus floats up just to the right of the callout, above the cat, never onto it. */
  .mwd-combo-pop { position: absolute; left: calc(100% + 4px); top: -4px; padding: 1px 6px; border-radius: 999px; background: var(--mwd-apply); color: var(--mwd-cream); font-size: 11px; white-space: nowrap; animation: mwd-combo-pop 900ms ease forwards; }
  @keyframes mwd-combo-pop { 0% { opacity: 0; transform: translateY(6px) scale(0.7); } 20% { opacity: 1; transform: scale(1.1); } 35% { transform: none; } 75% { opacity: 1; } 100% { opacity: 0; transform: translateY(-10px); } }
  .mwd-still .mwd-combo-body, .mwd-still .mwd-combo-spark, .mwd-still .mwd-combo-pop { animation: none; }
  .mwd-still .mwd-combo-spark { opacity: 0; }
  @media (prefers-reduced-motion: reduce) {
    .mwd-combo-body, .mwd-combo-spark, .mwd-combo-pop { animation: none !important; }
    .mwd-combo-spark { opacity: 0; }
  }
  .mwd-still .mwd-mate-cat, .mwd-still .mwd-mate-spark { animation: none !important; }
  .mwd-still .mwd-x, .mwd-still .mwd-cell, .mwd-still .mwd-cat, .mwd-still .mwd-mack, .mwd-still .mwd-spark, .mwd-still .ear-l, .mwd-still .ear-r,
  .mwd-still .mwd-cell.hinted .mwd-ghost, .mwd-still .mwd-cell.hinted .mwd-x.ghost { animation: none !important; }
  @media (prefers-reduced-motion: reduce) {
    .mwd-x, .mwd-cell, .mwd-cat, .mwd-mack, .mwd-spark, .ear-l, .ear-r,
    .mwd-cell.hinted .mwd-ghost, .mwd-cell.hinted .mwd-x.ghost { animation: none !important; }
  }
  /* Reduced motion / animations off: the preview stops blinking and stays visible on the steady ringed cushion. */

  /* ===== Full-screen Lobby (nes-meawdoku-lobby-redesign) ===== */
  .mwd:has(> .mwd-lobby) { padding: 0; gap: 0; }
  .mwd-lobby {
    position: relative; flex: 1; min-height: 0; overflow: hidden; overflow: clip; box-sizing: border-box;
    display: flex; flex-direction: column; align-items: center;
    padding: 12px 16px max(14px, env(safe-area-inset-bottom));
    background:
      radial-gradient(120% 70% at 50% 0%, color-mix(in srgb, var(--mwd-cream) 55%, var(--surface)), transparent 70%),
      var(--surface);
    color: var(--text);
  }
  .mwd-lobby-bgwrap { position: absolute; inset: 0; overflow: hidden; overflow: clip; pointer-events: none; z-index: 0; }
  .mwd-lobby-bg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; opacity: 0.13; }
  .mwd-lobby-bg .mwd-wm { fill: var(--mwd-wood-edge); }
  .mwd-lobby-bg .mwd-wm-dot { fill: var(--surface); }
  .mwd-lobby > :not(.mwd-lobby-bgwrap):not(.mwd-lobby-sheetbg):not(.mwd-lobby-sheet) { position: relative; z-index: 1; }

  /* Sound button: same round cozy pill as the Lobby tools; compact in the board top bar so the row keeps its height. */
  .mwd-sound-lobby { display: contents; --snd-btn-size: 40px; --snd-btn-border: 2px solid color-mix(in srgb, var(--mwd-wood-edge) 70%, var(--border)); --snd-btn-bg: color-mix(in srgb, var(--mwd-cream) 80%, var(--surface)); --snd-btn-shadow: 0 3px 0 color-mix(in srgb, var(--mwd-wood-edge) 75%, var(--border)), 0 5px 10px var(--mwd-ink-12); color: var(--mwd-eye); }
  .mwd-sound-lobby :global(.snd-btn) { color: var(--mwd-eye); }
  .mwd-sound-top { display: inline-flex; margin-right: 2px; }
  .mwd-sound-top :global(.snd-btn) { width: 26px; height: 26px; color: var(--mwd-eye); border: 1.5px solid color-mix(in srgb, var(--mwd-wood-edge) 70%, var(--border)); background: color-mix(in srgb, var(--mwd-cream) 80%, var(--surface)); box-shadow: 0 2px 0 color-mix(in srgb, var(--mwd-wood-edge) 75%, var(--border)); }
  .mwd-sound-bg { position: absolute; inset: 0; z-index: 30; background: transparent; }
  /* Board: below the GOD float bubble (top-right) so the popover close stays tappable. */
  .mwd-sound-pop {
    position: absolute; z-index: 31; top: 92px; right: 8px; width: min(270px, calc(100% - 16px)); box-sizing: border-box;
    display: flex; flex-direction: column; gap: 8px; padding: 10px 12px 12px; border-radius: 18px;
    background: color-mix(in srgb, var(--mwd-cream) 88%, var(--surface)); color: var(--mwd-eye);
    border: 2px solid color-mix(in srgb, var(--mwd-wood-edge) 80%, var(--border));
    box-shadow: 0 5px 0 color-mix(in srgb, var(--mwd-wood-edge) 70%, var(--border)), 0 14px 26px var(--mwd-ink-20);
  }
  .mwd-sound-pop.lobby { top: 56px; right: 14px; }
  .mwd-sound-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .mwd-sound-title { margin: 0; font-weight: 900; }
  .mwd-sound-close { width: 30px; height: 30px; padding: 0; border-radius: 999px; border: 1.5px solid color-mix(in srgb, var(--mwd-wood-edge) 70%, var(--border)); background: transparent; color: inherit; cursor: pointer; font: inherit; }
  .mwd-lobby-tools { align-self: stretch; display: flex; justify-content: flex-end; gap: 8px; min-height: 40px; padding-right: 68px; box-sizing: border-box; }
  .mwd-round {
    width: 40px; height: 40px; padding: 0; border-radius: 999px; display: grid; place-items: center; cursor: pointer;
    border: 2px solid color-mix(in srgb, var(--mwd-wood-edge) 70%, var(--border));
    background: color-mix(in srgb, var(--mwd-cream) 80%, var(--surface));
    color: var(--mwd-eye);
    box-shadow: 0 3px 0 color-mix(in srgb, var(--mwd-wood-edge) 75%, var(--border)), 0 5px 10px var(--mwd-ink-12);
  }
  .mwd-round svg { width: 22px; height: 22px; }
  .mwd-round.on { background: color-mix(in srgb, var(--mwd-apply) 28%, var(--mwd-cream)); }
  .mwd-round:active { transform: translateY(2px); box-shadow: 0 1px 0 color-mix(in srgb, var(--mwd-wood-edge) 75%, var(--border)); }

  .mwd-lobby-widgets { align-self: stretch; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 14px; max-width: 520px; width: 100%; }
  .mwd-widget {
    min-height: 124px; padding: 10px 8px 12px; border-radius: 22px; box-sizing: border-box;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
    border: 2px solid color-mix(in srgb, var(--mwd-wood-edge) 80%, var(--border));
    color: var(--mwd-eye); font: inherit; text-align: center;
  }
  .mwd-widget-stars {
    background: linear-gradient(180deg, color-mix(in srgb, var(--mwd-spark) 55%, var(--mwd-cream)), color-mix(in srgb, var(--mwd-spark) 22%, var(--mwd-cream)));
    box-shadow: 0 5px 0 color-mix(in srgb, var(--mwd-wood-edge) 70%, var(--mwd-spark)), 0 9px 16px var(--mwd-ink-12);
  }
  .mwd-widget-star { width: 46px; height: 46px; }
  .mwd-widget-star path { fill: var(--mwd-spark); stroke: color-mix(in srgb, var(--mwd-apply) 70%, var(--mwd-eye)); stroke-width: 2.4; stroke-linejoin: round; }
  .mwd-widget-num { font-size: 30px; line-height: 1.1; font-weight: 900; letter-spacing: 0.5px; color: var(--mwd-eye); }
  .mwd-widget-num span { color: color-mix(in srgb, var(--mwd-apply) 75%, var(--mwd-eye)); }
  .mwd-widget-label { font-size: 13px; font-weight: 800; color: color-mix(in srgb, var(--mwd-eye) 82%, var(--mwd-cream)); }
  .mwd-widget-rank {
    cursor: pointer;
    background: linear-gradient(180deg, color-mix(in srgb, var(--mwd-c5) 42%, var(--mwd-cream)), color-mix(in srgb, var(--mwd-c5) 18%, var(--mwd-cream)));
    border-color: color-mix(in srgb, var(--mwd-c5) 55%, var(--mwd-wood-edge));
    box-shadow: 0 5px 0 color-mix(in srgb, var(--mwd-c5) 45%, var(--mwd-wood-edge)), 0 9px 16px var(--mwd-ink-12);
  }
  .mwd-widget-rank:active { transform: translateY(3px); box-shadow: 0 2px 0 color-mix(in srgb, var(--mwd-c5) 45%, var(--mwd-wood-edge)); }
  .mwd-podium { width: 78px; height: 52px; }
  .mwd-podium rect { stroke: var(--mwd-eye); stroke-width: 1.8; stroke-linejoin: round; }
  .mwd-podium .p1 { fill: var(--mwd-spark); }
  .mwd-podium .p2 { fill: color-mix(in srgb, var(--mwd-fish) 35%, var(--mwd-cream)); }
  .mwd-podium .p3 { fill: color-mix(in srgb, var(--mwd-apply) 45%, var(--mwd-cream)); }
  .mwd-podium text { font-size: 13px; font-weight: 900; text-anchor: middle; fill: var(--mwd-eye); font-family: inherit; }
  .mwd-podium .crown { fill: var(--mwd-apply); stroke: var(--mwd-eye); stroke-width: 1.4; stroke-linejoin: round; }
  .mwd-widget-season {
    grid-column: 1 / -1; cursor: pointer; flex-direction: row; justify-content: flex-start; gap: 12px; min-height: 64px; padding: 8px 14px; text-align: left;
    background: linear-gradient(180deg, color-mix(in srgb, var(--ssn-accent) 30%, var(--mwd-cream)), color-mix(in srgb, var(--ssn-accent) 12%, var(--mwd-cream)));
    border-color: color-mix(in srgb, var(--ssn-accent) 55%, var(--mwd-wood-edge));
    box-shadow: 0 5px 0 color-mix(in srgb, var(--ssn-accent) 40%, var(--mwd-wood-edge)), 0 9px 16px var(--mwd-ink-12);
  }
  .mwd-widget-season:active { transform: translateY(3px); box-shadow: 0 2px 0 color-mix(in srgb, var(--ssn-accent) 40%, var(--mwd-wood-edge)); }
  .mwd-season-fish { font-size: 32px; line-height: 1; }
  .mwd-season-text { display: flex; flex-direction: column; align-items: flex-start; flex: 1; min-width: 0; }
  .mwd-season-progress { display: flex; flex-direction: column; align-items: flex-end; }
  .mwd-season-progress b { font-size: 16px; font-weight: 900; color: var(--mwd-eye); }
  .mwd-widget-title { font-size: 15px; color: var(--mwd-eye); }
  .mwd-widget-sub { font-size: 11px; font-weight: 700; color: color-mix(in srgb, var(--mwd-eye) 75%, var(--mwd-cream)); }

  .mwd-lobby-hero { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; width: 100%; padding: 6px 0; }
  /* New lobby mascot (512×403 art): sits above the title pill; only the bottom curve of the two paws
     (lowest ~5% of the art, below the chin line at ~94%) rests on the pill's top border. */
  .mwd-lobby-cat {
    position: relative; z-index: 2; width: 176px; margin-bottom: -8px; display: flex; justify-content: center;
    filter: drop-shadow(0 4px 4px var(--mwd-cat-shadow));
    transform-origin: 50% 100%;
    animation: mwd-lobby-breathe 3s ease-in-out infinite;
  }
  .mwd-lobby-cat img { display: block; width: 100%; height: auto; pointer-events: none; user-select: none; }
  .mwd-lobby-title {
    position: relative; z-index: 1; margin: 0; padding: 14px 34px 12px; border-radius: 999px;
    font-size: 40px; line-height: 1.1; font-weight: 900; letter-spacing: 1px;
    color: var(--mwd-eye);
    background: color-mix(in srgb, var(--mwd-cream) 88%, var(--surface));
    border: 3px solid color-mix(in srgb, var(--mwd-wood-edge) 85%, var(--border));
    box-shadow: 0 5px 0 color-mix(in srgb, var(--mwd-wood-edge) 80%, var(--border)), 0 12px 22px var(--mwd-ink-14);
    text-shadow: 0 2px 0 color-mix(in srgb, var(--mwd-fur-warm) 80%, transparent);
  }

  .mwd-lobby-cta { width: 100%; max-width: 340px; display: flex; flex-direction: column; align-items: stretch; gap: 10px; padding-top: 8px; }
  .mwd-lobby-play {
    min-height: 62px; border-radius: 999px; cursor: pointer; font: inherit; font-size: 22px; font-weight: 900; letter-spacing: 0.3px;
    color: var(--mwd-apply-ink);
    background: linear-gradient(180deg, color-mix(in srgb, var(--mwd-apply) 88%, var(--mwd-spark)), var(--mwd-apply));
    border: 2px solid color-mix(in srgb, var(--mwd-apply) 60%, var(--mwd-eye));
    box-shadow: 0 6px 0 color-mix(in srgb, var(--mwd-apply) 55%, var(--mwd-eye)), 0 12px 20px var(--mwd-ink-16);
    text-shadow: 0 1px 0 color-mix(in srgb, var(--mwd-eye) 35%, transparent);
  }
  .mwd-lobby-play:active { transform: translateY(4px); box-shadow: 0 2px 0 color-mix(in srgb, var(--mwd-apply) 55%, var(--mwd-eye)); }
  .mwd-lobby-resume {
    min-height: 40px; border-radius: 999px; cursor: pointer; font: inherit; font-size: 14px; font-weight: 800;
    color: var(--mwd-eye); background: color-mix(in srgb, var(--mwd-c3) 30%, var(--mwd-cream));
    border: 2px solid color-mix(in srgb, var(--mwd-c3) 45%, var(--mwd-wood-edge));
    box-shadow: 0 3px 0 color-mix(in srgb, var(--mwd-c3) 40%, var(--mwd-wood-edge));
  }
  .mwd-lobby-seg {
    display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 5px; border-radius: 999px;
    background: color-mix(in srgb, var(--mwd-wood) 32%, var(--surface));
    border: 2px solid color-mix(in srgb, var(--mwd-wood-edge) 70%, var(--border));
    box-shadow: inset 0 2px 3px var(--mwd-ink-12);
  }
  .mwd-lobby-seg button {
    min-height: 46px; display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.15;
    padding: 3px 4px; border-radius: 999px; border: 2px solid transparent; cursor: pointer;
    background: transparent; color: var(--text); font: inherit; font-weight: 800;
  }
  .mwd-lobby-seg button.sel {
    background: color-mix(in srgb, var(--mwd-cream) 90%, var(--surface));
    border-color: color-mix(in srgb, var(--mwd-apply) 70%, var(--mwd-wood-edge));
    color: var(--mwd-eye);
    box-shadow: 0 3px 0 color-mix(in srgb, var(--mwd-wood-edge) 70%, var(--border));
  }
  .mwd-lobby-seg .mwd-seg-stars { color: var(--text-muted); }
  .mwd-lobby-seg button.sel .mwd-seg-stars { color: color-mix(in srgb, var(--mwd-apply) 60%, var(--mwd-eye)); }
  .mwd-lobby-spec { font-size: 12.5px; font-weight: 700; color: var(--text-muted); }

  .mwd-lobby-sheetbg { position: absolute; inset: 0; z-index: 5; background: var(--scrim); }
  .mwd-lobby-sheet {
    position: absolute; z-index: 6; top: 60px; right: 14px; width: min(260px, calc(100% - 28px)); box-sizing: border-box;
    display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 18px;
    background: color-mix(in srgb, var(--mwd-cream) 85%, var(--surface)); color: var(--mwd-eye);
    border: 2px solid color-mix(in srgb, var(--mwd-wood-edge) 80%, var(--border));
    box-shadow: 0 5px 0 color-mix(in srgb, var(--mwd-wood-edge) 70%, var(--border)), 0 14px 26px var(--mwd-ink-20);
  }
  .mwd-lobby-sheet-title { margin: 0; font-weight: 900; text-align: center; }
  .mwd-lobby-profiles { display: flex; flex-direction: column; gap: 6px; max-height: 50vh; overflow: auto; }
  .mwd-lobby-profiles button {
    min-height: 42px; border-radius: 12px; cursor: pointer; font: inherit; font-weight: 800; text-align: left; padding: 0 12px;
    border: 2px solid color-mix(in srgb, var(--mwd-wood-edge) 55%, var(--border));
    background: color-mix(in srgb, var(--mwd-paper) 80%, var(--surface)); color: var(--mwd-eye);
  }
  .mwd-lobby-profiles button.sel { border-color: var(--mwd-apply); box-shadow: 0 0 0 2px color-mix(in srgb, var(--mwd-apply) 60%, transparent); }

  @media (max-height: 870px) {
    .mwd-lobby-widgets { margin-top: 10px; }
    .mwd-widget { min-height: 112px; }
    .mwd-lobby-title { font-size: 36px; }
    .mwd-lobby-play { min-height: 58px; }
  }
  @media (max-height: 760px) {
    .mwd-widget { min-height: 100px; }
    .mwd-lobby-title { font-size: 32px; padding: 8px 28px 10px; }
  }
  @media (min-width: 700px) {
    .mwd-lobby-widgets { margin-top: 20px; }
  }
  /* Season card (meawdoku 0.1.8): it is one horizontal row, but the short-viewport rules above set
     min-height 112px / 100px on every .mwd-widget, which stretched it and left empty space above and
     below its two text lines. Keep it compact on every viewport; 56px stays a comfortable tap target. */
  .mwd-widget.mwd-widget-season { min-height: 56px; padding: 6px 14px; }
  .mwd-widget-season .mwd-season-fish { font-size: 28px; }

  /* ===== Lobby animations: entrance pop, cat breathing, watermark drift (off when still / reduced motion) ===== */
  @keyframes mwd-lobby-breathe {
    0%, 100% { transform: translateY(0) scale(1, 1) rotate(0deg); }
    50% { transform: translateY(-3px) scale(1.012, 1.028) rotate(-0.8deg); }
  }
  @keyframes mwd-lobby-pop {
    from { opacity: 0; transform: translateY(10px) scale(0.94); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  @keyframes mwd-lobby-drift {
    from { transform: translate3d(0, 0, 0); }
    to { transform: translate3d(-66px, -66px, 0); }
  }
  .mwd-lobby-widgets { animation: mwd-lobby-pop 260ms cubic-bezier(0.2, 0.9, 0.3, 1.2) both; }
  .mwd-lobby-hero { animation: mwd-lobby-pop 280ms 80ms cubic-bezier(0.2, 0.9, 0.3, 1.2) both; }
  .mwd-lobby-cta { animation: mwd-lobby-pop 260ms 170ms cubic-bezier(0.2, 0.9, 0.3, 1.2) both; }
  .mwd-lobby-tools { animation: mwd-lobby-pop 240ms both; }
  .mwd-lobby-bg { inset: -66px; width: calc(100% + 132px); height: calc(100% + 132px); animation: mwd-lobby-drift 48s linear infinite alternate; }
  .mwd-still .mwd-lobby-cat, .mwd-still .mwd-lobby-widgets, .mwd-still .mwd-lobby-hero, .mwd-still .mwd-lobby-cta,
  .mwd-still .mwd-lobby-tools, .mwd-still .mwd-lobby-bg { animation: none; }
  @media (prefers-reduced-motion: reduce) {
    .mwd-lobby-cat, .mwd-lobby-widgets, .mwd-lobby-hero, .mwd-lobby-cta, .mwd-lobby-tools, .mwd-lobby-bg { animation: none; }
  }
  @media (max-height: 870px) {
    .mwd-lobby-cat { width: 164px; margin-bottom: -7px; }
  }
  @media (max-height: 760px) {
    .mwd-lobby-cat { width: 150px; margin-bottom: -6px; }
  }
</style>
