<script lang="ts">
  import { onMount, setContext } from 'svelte';
  import { t, setLocale, getLocale, type Locale } from './lib/i18n';
  import { localizedField, localizedList, localizedPair } from './lib/localized';
  import { showBagAndNotebook, showHouseMapHud } from './lib/hudIcons';
  import EditorView from './components/EditorView.svelte';
  import AssetBrowser from './components/AssetBrowser.svelte';
  import CalendarPanel from './components/CalendarPanel.svelte';
  import PhotoPanel from './components/PhotoPanel.svelte';
  import { isDesignLocked, themeForDesign, type CalendarState } from './lib/calendarDecor';
  import { ComicPanel, FlowView, createFlow, loadFlow, NotebookPanel, HelperPanel, MapPanel, isEventSceneBackScreen } from './modules/event-core';
  import { DockLayout, applyPreset, dockLeftOffset, dockRightOffset, dockRuntime, hasPinnedSide, layoutPortraitDock, normalizeDockPrefs, pinnedSideCount, type DockPresetId } from './modules/dock';
  import { declaredEventTheme, isEventSurface, resolveTheme, ThemeSheet } from './modules/theme';
  import { parseTheme, type ThemeId } from './lib/themeIds';
  import { ItemBox, bagPopPending } from './modules/item-box';
  // item-bag 0.1.0: shared consumable helper items (หลอดไฟคำใบ้) shown in the existing bag under the ตัวช่วย tab.
  import { HelperBagTab, onBagChange, readBag, syncBag } from './modules/item-bag';
  import { createBackSentinel } from './lib/backStack';
  import { ACHIEVEMENTS_PAGE_FLAG, AchievementsPage, buildCatalog, fetchAchievements, fetchWallet, readAchievements, readWallet, unlocksOf, WALLET_EVENT, walletStacks, type AchievementRowData, type Wallet } from './modules/gamification';
  import { KIDO_UI_SCREENS_FLAG, PlayerDossierKido, type DossierBagRow } from './modules/kido-ui-bridge';
  import { readPlayerId } from './lib/playerId';
  import { isHubLabGame } from './modules/event-core/practiceUnlock';
  import { registerEventOpener } from './modules/event-core';
  import { Case02View, CASE02_FLAG, RECIPE_BOOK_ID, ZODIAC_COLLECTION, ZODIAC_STAR_SLUGS } from './modules/event-02';
  import { LAB_GAMES, LAB_TITLE_KEYS, loadLab, loadMeawdokuChallenge, isMeawdokuChallengeRoute } from './lib/labGames';
  import { can } from './modules/policy';
  import { GameSettingsSheet, setGodSettingsCtx, godCall, settingsErrorCode } from './modules/settings';
  import type { Component } from 'svelte';
  import GameStatusBar from './modules/minigame-core/GameStatusBar.svelte';
  import GamePlayHeader from './modules/minigame-core/GamePlayHeader.svelte';
  import Onboarding from './components/Onboarding.svelte';
  import Prologue from './components/Prologue.svelte';
  import RoomView from './components/RoomView.svelte';
  import { SeasonEntryIcon } from './modules/season-fish';
  import ShowcaseView from './components/ShowcaseView.svelte';
  import SettingsPanel from './components/SettingsPanel.svelte';
  import Sheet from './components/Sheet.svelte';
  import LoadingDialog from './components/LoadingDialog.svelte';
  import VersionBadge from './components/VersionBadge.svelte';
  import PullRefresh from './components/PullRefresh.svelte';
  import StreakPanel from './components/StreakPanel.svelte';
  import { offlineState } from './lib/offline.svelte';
  import StreakCelebrateDialog from './components/StreakCelebrateDialog.svelte';
  import LineMergeSheet from './components/LineMergeSheet.svelte';
  import { pendingMerge } from './lib/lineAuth';
  import { shouldAskLine } from './lib/lineAsk';
  import { applyFreshLoginNav, consumeFreshLogin, consumeResumeLogin, isHomeHash } from './lib/freshLogin';
  import { checkInStreak, clearPendingCheckinCelebrate, readStreak, refreshStreak, setStreakAppListening, STREAK_EVENT, takePendingCheckinCelebrate, takeStreakCelebrate, type StreakCache, type StreakCelebrate } from './lib/cloudSync';
  import { dismissCelebrate, offerCelebrate, setCelebrateRoomHold, subscribeCelebrate } from './lib/streakGate';
  import { CompatibilityGate, MINIGAME_SETTINGS_KEY, setFirstClearStore, setShareEveryGameEnabled, onMinigameResult, STATUS_BAR_KEY, MinigameHost, SCENE_PORTRAIT_PROFILE, type CompatStatus, type MinigameSettingsApi, type MetroControl, type PlayMeta, type StatusBarApi } from './modules/minigame-core';
  import { awardFromResult, setRewardStore } from './modules/item';
  import './modules/item/discover';
  import { bangkokDay, dayLabel, emptyRecord, viewOf } from './lib/streak';
  import { loadGameComponent } from './lib/moduleLoader';
  import { BooksGame, booksCounts, isBooksHotspot, isBooksRoute, parseBooks, type BooksState } from './modules/books';
  import { InviteGate } from './modules/invite';
  import { JoinRoom, LandingView, ShareSheet, shareCodeFromLocation, shareUrlFor } from './modules/share';
  import { ChallengeView, LeaderboardView, parseChallengeHash } from './modules/challenge';
  import { minigameRoute } from './modules/minigame-core';
  import { loadPlayerRoom } from './lib/loadRoom';
  import { readSave, writeSave } from './lib/save';
  import { DECOR_PHOTO, GRANDPA_PHOTO_SLUG, KEEPSAKE_SHELF_ID, isGrandpaPhoto, photoPlaced, shouldPlayPhotoPlacement, type GrandpaPhotoState } from './lib/decor';
  import { itemBySlug, itemCopy } from './modules/item';
  import { appBase, appStorage } from './lib/deployment';
  import { buildInfo } from './lib/buildInfo';
  import {
    GodFloat,
    GodLogin,
    effectiveAccess,
    hasAction,
    godButtonVisible,
    godFloatVisible,
    hasGodPet,
    loadFloatPrefs,
    planVersionUnlock,
    preferPasswordSession,
    probeWithRetry,
    probeGodAccess,
    readActAs,
    readCachedGodAccess,
    readStayOut,
    writeCachedGodAccess,
    parseGodAccess,
    saveFloatPrefs,
    validActAs,
    writeActAs,
    sessionRead,
    sessionRemove,
    sessionWrite,
    writeStayOut,
    type FloatPrefs,
    type InspectPage,
  } from './modules/god-mode';
  import type { Role } from './lib/roles';
  import type { CalendarEntity, PlayerRoom, SaveV1, TextSize } from './lib/types';

  let room = $state<PlayerRoom | null>(null);
  const initialSave = readSave();
  const freshLogin = consumeFreshLogin(appStorage);
  const resumeLogin = consumeResumeLogin(appStorage);
  // Identity change or post-logout resume: open the room, not a leftover event/minigame stage.
  if (freshLogin || resumeLogin) {
    applyFreshLoginNav(initialSave);
    writeSave(initialSave);
    if (!isHomeHash(window.location.hash)) {
      history.replaceState(null, '', `${location.pathname}${location.search}#/`);
    }
  }
  let save = $state<SaveV1>(initialSave);
  setLocale(save.player.locale ?? 'th');
  $effect(() => {
    const _ = getLocale();
    document.documentElement.lang = _;
    document.title = t('app.title');
  });
  let error = $state<string | null>(null);
  let linePending = $state(pendingMerge());
  let overlay = $state<null | 'calendar' | 'settings' | 'decor' | 'photo' | 'streak' | 'join-room' | 'theme' | 'room-bag' | 'achievements' | 'kido-dossier'>(null);
  /** Achievement rules with this player's earn counts (server list, cached); the streak card shows the streak tiers, the Achievement page all of them. */
  let achievements = $state<AchievementRowData[]>(readAchievements());
  let wallet = $state<Wallet>(readWallet());
  let helperCounts = $state<Record<string, number>>(readBag().counts);
  const walletBag = $derived(walletStacks(wallet));
  let streak = $state<StreakCache | null>(readStreak());
  /** Cached server view with wins still waiting for the server applied, or a local empty board until the server answers. */
  const streakView = $derived(streak?.view ?? viewOf(emptyRecord(), bangkokDay(Date.now())));
  // The streak-complete screen is owned by lib/streakGate: held while a win dialog or a "play again" gate is open.
  let celebrate = $state<StreakCelebrate | null>(null);
  $effect(() => subscribeCelebrate((c) => (celebrate = c)));
  /** Name shown on the splash/loading screen between two sessions of a minigame. */
  const gameLabel = (id: string): string => (['stirfry', 'piano', 'typing', 'typist', 'books'].includes(id) ? t(`${id}.title`) : t(`challenge.game.${id}`));
  function openStreak(): void {
    overlay = 'streak';
    void fetchAchievements().then((rows) => (achievements = rows));
    void (async () => {
      // Today not counted yet (e.g. the check-in failed on entry): try the check-in again from the panel.
      const cached = readStreak()?.view;
      if (!cached || cached.state !== 'done' || cached.today !== dayLabel(bangkokDay(Date.now()))) await checkInStreak({ retry: true });
      const next = await refreshStreak();
      streak = next;
    })();
  }
  function closeCelebrate(): void {
    clearPendingCheckinCelebrate();
    dismissCelebrate();
  }
  /** Offer the counted check-in celebration that is still waiting (e.g. counted before this page loaded). */
  function offerPendingCheckin(): void {
    const pending = takePendingCheckinCelebrate();
    if (pending) offerCelebrate(pending);
  }
  let decorSlotId = $state<string | null>(null);
  let selectedId = $state<string | null>(null);
  let hintId = $state<string | null>(null);
  let toast = $state<string | null>(null);
  let tutorIndex = $state(0);
  let showTutor = $state(!save.player.onboardingComplete);

  let toastTimer = 0;
  let hintTimer = 0;
  let hintTier = 0;
  let route = $state(window.location.hash);
  let landingCode = $state(shareCodeFromLocation());
  function dismissLanding(goHome = true): void {
    landingCode = null;
    if (goHome) history.pushState(null, '', `${appBase()}/`);
  }
  /** Last known God access: cache first (non-secret), then GET /me in the background. */
  const cachedAccess = readCachedGodAccess();
  let godRole = $state<Role | null>(cachedAccess?.role ?? null);
  let godActions = $state<string[]>(cachedAccess?.actions ?? []);
  let settingsOwner = $state<string | null>(null);
  const godReady = $derived(hasGodPet(godActions));
  // "Act as another role": a view-only preview of a LOWER role on this page. Session-only, never sent to a server,
  // and dropped the moment it is not below the real role. The GOD float and the Settings control stay on the real access.
  const actStore = { getItem: sessionRead, setItem: sessionWrite, removeItem: sessionRemove };
  let actingAs = $state<Role | null>(readActAs(actStore, cachedAccess?.role ?? null));
  const effective = $derived(effectiveAccess({ role: godRole, actions: godActions }, actingAs));
  /** Lab games: the role policy (lab:view) for the role this page acts as, so «view as player» hides them. */
  const labAllowed = $derived(can(effective.role, 'lab:view', effective.actions));
  const godSettings = $state({
    visible: false,
    canWrite: false,
    request: godCall,
    open: (owner: string) => { settingsOwner = owner; },
    onFlash: (msg: string) => showToast(msg),
    errorCode: settingsErrorCode,
  });
  setGodSettingsCtx(godSettings);
  $effect(() => {
    godSettings.visible = can(effective.role, 'feature:settings-admin', effective.actions) && can(effective.role, 'settings:configure', effective.actions);
    godSettings.canWrite = can(effective.role, 'settings:configure', effective.actions);
  });
  /** Achievement page: behind `feature:achievements-page` (on for God, off for players), judged for the role this page acts as. */
  const achievementsOn = $derived(can(effective.role, ACHIEVEMENTS_PAGE_FLAG, effective.actions));
  const kidoUiScreensOn = $derived(can(effective.role, KIDO_UI_SCREENS_FLAG, effective.actions));
  /** feature:settings-menu (ui-controls 0.1.0): the categorised Settings menu. God only for now; «view as player» shows the old sheet. */
  const settingsMenu = $derived(can(effective.role, 'feature:settings-menu', effective.actions));
  /** feature:corporate-connect (corporate-connect 0.1.0): Corporate Connect panel in Settings. God only for now. */
  const corporateConnectOn = $derived(can(effective.role, 'feature:corporate-connect', effective.actions));
  /** feature:first-run-login: sign-in landing (LINE or start fresh) on the first-run / logged-out screen. God only for now. */
  const firstRunLogin = $derived(can(effective.role, 'feature:first-run-login', effective.actions));
  /** feature:sticker-album (item-box 1.3.0): stickers go into one album slot, grouped by collection, with a grid/list view. God only for now. */
  const stickerAlbum = $derived(can(effective.role, 'feature:sticker-album', effective.actions) ? 'sticker' : null);
  /** feature:back-stack (nes-back-navigation-stack): Back and the device back gesture step back one level along what the player opened. God only for now. */
  const backStackOn = $derived(can(effective.role, 'feature:back-stack', effective.actions));
  $effect(() => { session.setBackStack(backStackOn); });
  $effect(() => {
    setShareEveryGameEnabled(can(effective.role, 'feature:share-every-game', effective.actions));
  });
  function setActingAs(next: Role | null): void {
    actingAs = validActAs(next, godRole);
    writeActAs(actStore, actingAs);
  }
  $effect(() => {
    if (actingAs && validActAs(actingAs, godRole) === null) setActingAs(null);
  });
  let stayOut = $state(readStayOut(sessionRead));
  let godUnlockSheet = $state<'none' | 'login' | 'offline'>('none');
  let floatPrefs = $state<FloatPrefs>(loadFloatPrefs((key) => appStorage.getItem(key)));
  // Prologue only on a plain home entry, never for deep links (challenge, practice, leaderboard...).
  // After logout (nes-logout resumeLogin) or a fresh identity switch, open the first-run / room path.
  const homeEntry = ['', '#', '#/'].includes(window.location.hash);
  let showPrologue = $state(homeEntry && (!save.player.prologueSeen || resumeLogin));
  let prologueKey = $state(0);
  // First run only: a replay from Settings never asks about LINE (Settings -> Connect covers it).
  // feature:first-run-login and post-logout resume always offer the LINE landing before the name step.
  let askLine = $state(showPrologue && (shouldAskLine() || resumeLogin || firstRunLogin));
  const startAtLine = resumeLogin && (shouldAskLine() || resumeLogin);
  /** Leaving for LINE sign-in from the prologue: keep it marked seen so a bound (not adopted) save does not replay it. */
  function markPrologueSeen(): void {
    save.player.prologueSeen = true;
    commit();
  }
  function finishPrologue(): void {
    showPrologue = false;
    save.player.prologueSeen = true;
    commit();
  }
  const showcasing = $derived(route.startsWith('#/showcase'));
  const editing = $derived(route.startsWith('#/editor'));
  const browsing = $derived(route.startsWith('#/assets'));
  /** feature:case-02 (event-02 0.1.0): Case 02 «ลิ้นชักหมายเลข 7» opens from the event picker as its own view. God only for now; the case-01 lock does not apply to flag holders. */
  const case02On = $derived(can(effective.role, CASE02_FLAG, effective.actions));
  const playingCase02 = $derived(case02On && route.startsWith('#/case-02'));
  /** Case 02 rooms on the Case 01 house map (spots with flag feature:case-02). */
  $effect(() => session.setFlags(case02On ? [CASE02_FLAG] : []));
  $effect(() => registerEventOpener('case-02', () => {
    if (!case02On) return false;
    window.location.hash = '#/case-02';
    return true;
  }));
  const mini = $derived(minigameRoute(route));
  /** `#/play/<id>` of a GOD-only lab game that has its own view (stirfry-grandma and the four lab games). */
  const labRouteId = $derived(LAB_GAMES.find((g) => g.hasView && !isHubLabGame(g.id) && route.split('?')[0] === `#/play/${g.id}`)?.id ?? null);
  const playingLab = $derived(labRouteId !== null);
  /** Meawdoku Challenge link: opens Meawdoku on the linked difficulty and board for anyone (no lab:view needed). */
  const meawdokuChallenge = $derived(isMeawdokuChallengeRoute(route));
  /** The current hash route was pushed by the app after load, so one history entry above it is the screen that opened it (feature:back-stack). */
  let routeFromApp = false;
  const playingStirfry = $derived(mini === 'rhythm' && route.startsWith('#/play/stirfry') && !playingLab);
  const playingPiano = $derived(mini === 'rhythm' && route.startsWith('#/play/piano'));
  const playingTyping = $derived(mini === 'rhythm' && route.startsWith('#/play/typing'));
  const playingTypist = $derived(mini === 'rhythm' && route.startsWith('#/play/typist'));
  const playingBooks = $derived(mini === 'rhythm' && isBooksRoute(route));
  const challenge = $derived(mini === 'challenge' ? parseChallengeHash(route) : null);
  const showingBoard = $derived(mini === 'leaderboard');
  const fullscreenGame = $derived(playingStirfry || playingPiano || playingTyping || playingTypist || playingBooks || playingLab || meawdokuChallenge || !!challenge || showingBoard);
  const library = $derived(save.player.books ?? parseBooks(undefined, save.player.bookmark));
  const shelfCounts = $derived(booksCounts(library));
  const sceneCompat: CompatStatus = $state({ ok: true, issue: null });

  /** feature:back-stack: leave a hash route the app pushed by popping it, so Back lands on the screen that opened it (not a guessed parent). */
  function popRoute(): boolean {
    if (!backStackOn || !routeFromApp || isHomeHash(route)) return false;
    history.back();
    return true;
  }

  /**
   * Practice-card link `#/practice/<slug>` (copyPracticeLink for crossword, jigsaw and slide cards, which have no route):
   * open that card exactly as tapping it does (openPractice applies the same unlock rules and shows the lock toast).
   */
  function openPracticeCardLink(hash: string): void {
    const m = /^#\/practice\/([^?]+)\??/.exec(hash);
    if (!m) return;
    let slug = m[1]!;
    try { slug = decodeURIComponent(slug); } catch { /* keep raw */ }
    // After session.use has restored the saved screen (it queues that in a microtask).
    setTimeout(() => { void session.openPractice(slug); }, 0);
  }

  function toPractice(): void {
    if (popRoute()) return;
    window.location.hash = '';
    route = '';
    void session.go('practice');
  }

  /** Leave a lab hash route and return to the screen that opened it (practice list or the player's room). */
  function leaveLab(): void {
    // feature:back-stack: a lab opened from inside the app sits one history entry above the screen that opened it.
    if (popRoute()) return;
    window.location.hash = '';
    route = '';
    const fromPractice = session.context === 'practice' || session.practice || session.screen === 'practice';
    const dest = fromPractice ? 'practice' : 'player-room';
    if (session.screen !== dest) void session.go(dest);
  }

  function toRoom(): void {
    if (popRoute()) return;
    window.location.hash = '';
    route = '';
    void session.go('player-room');
  }

  /** Case 02: Grandma's recipe book goes into the library once (books state syncs with the player's save). */
  function addRecipeBook(): void {
    if (library.books.some((b) => b.id === RECIPE_BOOK_ID)) return;
    persistBooks({ ...library, books: [...library.books, { id: RECIPE_BOOK_ID, title: t('case02.book.title'), author: t('case02.book.author'), status: 'want', shelves: [], source: 'manual', addedAt: Date.now() }] });
    showToast(t('case02.book.added'));
  }

  function persistBooks(next: BooksState): void {
    save = { ...save, player: { ...save.player, books: next } };
    writeSave(save);
  }

  const calendar = $derived.by((): CalendarEntity | null => {
    const found = room?.objects.find((obj) => obj.kind === 'calendar');
    return found && found.kind === 'calendar' ? found : null;
  });
  const themeId = $derived.by(() => {
    if (!calendar) return '';
    const saved = save.player.calendarTheme;
    if (saved && calendar.themes.some((theme) => theme.id === saved)) return saved;
    return calendar.theme;
  });
  const decorHotspot = $derived(
    room?.hotspots.find((hotspot) => hotspot.kind === 'decor-slot' && hotspot.id === decorSlotId) ?? null,
  );

  const session = createFlow((progress) => {
    save.flow = progress;
    save.knowledge.evidence = [...progress.evidence];
    if ((progress.caseDone || progress.cleared) && !save.knowledge.solvedCaseIds.includes('case-01')) {
      save.knowledge.solvedCaseIds = [...save.knowledge.solvedCaseIds, 'case-01'];
    }
    commit();
  });

  function commit(): void {
    writeSave($state.snapshot(save));
  }

  // Daily check-in (nes-streak-daily-checkin) can count the day while the player is still in the prologue (incl. the
  // LINE question), the tutorial, a share landing page, the invite gate, the LINE merge sheet, or a deep-linked
  // lab/hub game (those show while session.screen is still 'player-room'). Hold the celebration with the app-level
  // hold until the player is back in My Room; unlike the round gate, that hold is also respected by the
  // MinigameHost "next round" path.
  let inviteGateShown = $state(false);
  $effect(() => {
    const sync = () => { inviteGateShown = !!document.querySelector('[data-testid="invite-gate"]'); };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  });
  const celebrateHold = $derived(
    showPrologue || showTutor || !!landingCode || !!linePending || inviteGateShown
    || fullscreenGame || playingCase02 || showcasing || editing || browsing || !room
    || session.screen !== 'player-room',
  );
  $effect(() => {
    setCelebrateRoomHold(celebrateHold);
    if (!celebrateHold) offerPendingCheckin();
    return () => setCelebrateRoomHold(false);
  });

  const statusSolid = $derived(!fullscreenGame && ['practice', 'level-map', 'notebook', 'case-board', 'event-select', 'difficulty'].includes(session.screen));

  /** Games whose first clear is an achievement: the minigame menu's cards this player can see (lab games only for God), one per game. */
  const achGames = $derived.by(() => {
    const seen = new Set<string>();
    const out: { game: string; title: string }[] = [];
    for (const card of session.flow?.practice ?? []) {
      if (card.future || seen.has(card.game) || !session.cardVisible(card)) continue;
      seen.add(card.game);
      out.push({ game: card.game, title: session.gameTitle(card.game) });
    }
    return out;
  });
  const achInput = $derived({ rows: achievements, metricValues: { streak_in_a_row: streakView.clean ?? 0 }, games: achGames, firstClears: session.achievements, collections: case02On ? [{ id: ZODIAC_COLLECTION, items: ZODIAC_STAR_SLUGS, owned: session.storage }] : [] });
  const achCatalog = $derived(buildCatalog(achInput));
  const dossierBagRows = $derived.by<DossierBagRow[]>(() => {
    const rows: DossierBagRow[] = [];
    for (const id of walletBag.ids) {
      rows.push({ id: `w-${id}`, name: id, kind: 'currency', qty: walletBag.counts[id] ?? 1 });
    }
    for (const id of session.storage) {
      rows.push({ id: `s-${id}`, name: id, kind: 'item', qty: 1 });
    }
    return rows;
  });
  function openAchievements(): void {
    overlay = 'achievements';
    void fetchAchievements().then((rows) => (achievements = rows));
  }

  let viewportW = $state(typeof window === 'undefined' ? 480 : window.innerWidth);
  let viewportH = $state(typeof window === 'undefined' ? 800 : window.innerHeight);
  const eventSurface = $derived(isEventSurface({
    context: session.context,
    playMode: session.playMode,
    showCaseUi: session.showCaseUi,
  }));
  const eventTheme = $derived(declaredEventTheme(session.flow, session.runEventId));
  const activeTheme = $derived(resolveTheme({
    surface: eventSurface ? 'event' : 'hub',
    playerTheme: save.player.uiTheme,
    eventTheme,
  }));
  const dockPrefs = $derived(normalizeDockPrefs(save.player.dock));
  const eventDockable = $derived(session.showCaseUi);
  const dockChrome = $derived(layoutPortraitDock(viewportW, viewportH, { sideCount: pinnedSideCount(dockPrefs) }));
  const dockWide = $derived(eventDockable && dockChrome.mode !== 'hidden');
  const dockOffset = $derived(dockLeftOffset(dockChrome, hasPinnedSide(dockPrefs, 'left')));
  const dockRight = $derived(dockRightOffset(dockChrome, hasPinnedSide(dockPrefs, 'right')));

  function setUiTheme(id: ThemeId): void {
    save.player.uiTheme = parseTheme(id);
    commit();
  }

  function setDockPreset(preset: DockPresetId): void {
    save.player.dock = applyPreset(preset, save.player.dock);
    commit();
  }

  $effect(() => {
    dockRuntime.wide = dockWide;
    if (dockWide && session.overlay === 'bag') {
      dockRuntime.rightTab = 'bag';
      session.closeOverlay();
    }
  });

  function showToast(message: string): void {
    toast = message;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast = null;
    }, 2200);
  }

  /** The practice list shows lab cards while the role has lab:view and the GOD float shows (local toggle on, not signed out). No Lab button: the list is the only door. */
  const labListed = $derived(labAllowed && floatPrefs.on && !stayOut);
  $effect(() => session.setLabAccess(labListed));

  type ExitGameComponent = Component<{ onExit: () => void }>;
  let HubGameView = $state<{ id: string; Comp: ExitGameComponent } | null>(null);
  const hubGameRouteId = $derived(
    playingStirfry ? 'stirfry' : playingPiano ? 'piano' : playingTypist ? 'typist' : playingTyping ? 'typing' : null,
  );
  $effect(() => {
    const id = hubGameRouteId;
    if (!id) {
      HubGameView = null;
      return;
    }
    let cancelled = false;
    const loader =
      id === 'stirfry'
        ? () => loadGameComponent<{ onExit: () => void }>('stirfry', 'StirFryGame', () => import('./modules/stirfry'))
        : id === 'piano'
          ? () => loadGameComponent<{ onExit: () => void }>('piano', 'PianoGame', () => import('./modules/piano'))
          : id === 'typist'
            ? () => loadGameComponent<{ onExit: () => void }>('typist', 'TypistGame', () => import('./modules/typist'))
            : () => loadGameComponent<{ onExit: () => void }>('typing', 'TypingGame', () => import('./modules/typing'));
    void loader().then((Comp) => {
      if (!cancelled) HubGameView = { id, Comp };
    });
    return () => { cancelled = true; };
  });

  let LabView = $state<Component<{ onClose: () => void }> | null>(null);
  $effect(() => {
    const id = labRouteId;
    if (!id) {
      if (meawdokuChallenge) {
        let cancelledChallenge = false;
        void loadMeawdokuChallenge().then((view) => { if (!cancelledChallenge) LabView = view; });
        return () => { cancelledChallenge = true; };
      }
      LabView = null;
      return;
    }
    // GOD only while the module is tagged isLab (the acting role counts). A deep link from anyone else goes back to the practice list.
    // Cold load with no cached access: labAllowed is false until GET /api/god/me answers. Wait for that first check
    // instead of bouncing a God recipient of a shared lab link (star-spin party, quiz-dash live join, lab cards).
    if (!labAllowed && !godAccessSettled && !labWaitExpired) return;
    if (!labAllowed) {
      // The wait ran out before the God check answered: refuse like a non-God link, but remember the link so a late
      // God answer can still open it (a God recipient on a very slow network is not lost to the practice list).
      if (!godAccessSettled) labLinkTimedOut = route;
      showToast(t('event.lockedFromChallenge'));
      toPractice();
      return;
    }
    let cancelled = false;
    void loadLab(id, true).then((view) => { if (!cancelled) LabView = view; });
    return () => { cancelled = true; };
  });

  function onCalendarEntry(message: string, kind?: string): void {
    if (kind === 'daily-practice') {
      overlay = null;
      session.enterPractice();
      return;
    }
    showToast(message);
  }

  function choose(id: string): void {
    if (!room) return;
    const hotspot = room.hotspots.find((item) => item.id === id);
    selectedId = null;
    if (!hotspot) return;
    if (hotspot.kind === 'decor-slot') {
      decorSlotId = hotspot.id;
      // once the story has placed Grandpa's photo, the shelf opens its own panel (put away / back)
      overlay = hotspot.id === KEEPSAKE_SHELF_ID && photoPlaced(save.player.decor) ? 'photo' : 'decor';
    } else if (hotspot.action === 'event-select') void session.go('event-select');
    else if (hotspot.action === 'practice') session.enterPractice();
    else if (hotspot.action === 'calendar') overlay = 'calendar';
    else if (hotspot.action === 'case-board') void session.go('notebook');
    else if (hotspot.action === 'storage') session.openStorage();
    else if (isBooksHotspot(hotspot.action)) window.location.hash = '#/play/books';
  }

  function onBack(): void {
    if (placingPhoto) {
      finishPlacement();
      return;
    }
    if (overlay) {
      overlay = null;
      return;
    }
    if (session.screen !== 'player-room') {
      void session.back();
      return;
    }
    if (room) showToast(localizedField(room.hud, 'hereToast', getLocale()));
  }

  function onHint(): void {
    if (session.screen !== 'player-room') {
      session.exploreHint();
      return;
    }
    if (!room) return;
    hintTier = hintTier >= 2 ? 1 : hintTier + 1;
    save.knowledge.exploreHints += 1;
    commit();
    const lines = localizedList(room.hud, 'hintLines', getLocale());
    const line = lines[hintTier - 1] ?? lines[0];
    showToast(line);
    window.clearTimeout(hintTimer);
    if (hintTier === 2) {
      hintId = room.hud.hintTarget;
      hintTimer = window.setTimeout(() => {
        hintId = null;
      }, 2500);
    } else {
      hintId = null;
    }
  }

  function setTextSize(size: TextSize): void {
    save.player.textSize = size;
    commit();
  }

  function setSound(enabled: boolean): void {
    save.player.soundEnabled = enabled;
    commit();
    showToast(enabled ? t('app.sound.enabled') : t('app.sound.disabled'));
  }

  const minigameSettings: MinigameSettingsApi = {
    get soundEnabled() { return save.player.soundEnabled; },
    setSound,
  };
  setContext(MINIGAME_SETTINGS_KEY, minigameSettings);

  let barTimer = $state<string | null>(null);
  let barMetro = $state<MetroControl | null>(null);
  let barDetail = $state<string | null>(null);
  let barBackOverride = $state<(() => void) | null>(null);
  let barTitleOverride = $state<string | null>(null);
  let barMeta = $state<PlayMeta | null>(null);
  const statusBar: StatusBarApi = {
    setTimer(label) { barTimer = label; },
    setMetronome(ctrl) { barMetro = ctrl; },
    setDetail(text) { barDetail = text; },
    setBack(fn) { barBackOverride = fn; },
    setTitle(text) { barTitleOverride = text; },
    setMeta(next) { barMeta = next; },
  };
  setContext(STATUS_BAR_KEY, statusBar);

  function setPlayerLocale(next: Locale): void {
    setLocale(next);
    save.player.locale = next;
    save.player.localeSource = 'user';
    commit();
  }

  function setTheme(id: string): void {
    save.player.calendarTheme = id;
    commit();
  }

  /** Change what hangs on the wall; a design also switches the panel to its matching skin. */
  function setCalendarWall(next: CalendarState): void {
    if (!calendar || isDesignLocked(next, save.knowledge.solvedCaseIds)) return;
    save.player.room = { ...save.player.room, calendar: next };
    const theme = themeForDesign(calendar.themes, next);
    if (theme) save.player.calendarTheme = theme;
    commit();
  }

  function canPlacePhoto(slotId: string | null): boolean {
    return !!slotId && slotId === KEEPSAKE_SHELF_ID;
  }

  function placeGrandpaPhoto(): boolean {
    if (photoPlaced(save.player.decor)) return false;
    const next = { ...save.player.decor };
    for (const key of Object.keys(next)) {
      if (isGrandpaPhoto(next[key])) next[key] = null;
    }
    next[KEEPSAKE_SHELF_ID] = DECOR_PHOTO;
    save.player.decor = next;
    save.player.room = { ...save.player.room, grandpaPhoto: 'shelf' };
    commit();
    return true;
  }

  function placeReward(): void {
    if (!canPlacePhoto(decorSlotId) || !session.reward) return;
    if (!placeGrandpaPhoto()) return;
    overlay = null;
    showToast(t('toast.photoPlaced'));
  }

  const albumPhotoItem = $derived(itemBySlug(GRANDPA_PHOTO_SLUG));

  const placingPhoto = $derived(
    !showTutor
      && !showPrologue
      && session.ready
      && session.overlay !== 'trip-summary'
      && session.overlay !== 'storage'
      && shouldPlayPhotoPlacement({
        placed: photoPlaced(save.player.decor),
        screen: session.screen,
        reward: session.reward,
        cleared: session.cleared,
        caseDone: session.caseDone,
      }),
  );
  // Lightbulb only where a hint actually exists (t898u): the player's room, event rooms
  // with spots, and story/practice puzzles. Menus, comics, case board, notebook, album,
  // prologue/LINE/naming, and standalone minigames have no hint control.
  const hintScreens = [
    'player-room',
    'house-map', 'living-room', 'study', 'kitchen', 'kitchen-close',
    'table', 'tray', 'grandma', 'uncle', 'star-box',
    'crossword', 'jigsaw', 'slide',
  ];
  const showAppHint = $derived(
    !editing && !browsing && !fullscreenGame && !showcasing && !placingPhoto && !showPrologue
    && hintScreens.includes(session.screen)
  );
  const appHintLabel = $derived(
    session.screen === 'player-room' && room
      ? localizedField(room.hud, 'hintLabel', getLocale())
      : t('event.hint')
  );
  function onAppHint(): void {
    if (session.screen === 'crossword' || session.screen === 'jigsaw' || session.screen === 'slide') {
      session.puzzleHint();
      return;
    }
    onHint();
  }
  const atRootHome = $derived(
    !fullscreenGame && !showcasing && !showingBoard && !landingCode
    && session.screen === 'player-room'
    && !overlay && !placingPhoto && !session.overlay
  );
  const appBarTitle = $derived.by(() => {
    if (barTitleOverride) return barTitleOverride;
    if (meawdokuChallenge) return t('meawdoku.title');
    if (playingLab && labRouteId) {
      const key = LAB_TITLE_KEYS[labRouteId];
      if (key) return t(key);
    }
    if (playingStirfry) return gameLabel('stirfry');
    if (playingPiano) return gameLabel('piano');
    if (playingTyping) return gameLabel('typing');
    if (playingTypist) return gameLabel('typist');
    if (playingBooks) return gameLabel('books');
    if (challenge) return gameLabel(challenge.game);
    if (showingBoard) return t('board.title');
    if (showPrologue) return '';
    if (showcasing && room) return localizedField(room, 'title', getLocale());
    if (!room) return t('app.roomOpening');
    if (session.screen === 'player-room') return localizedField(room, 'title', getLocale());
    return session.title;
  });
  const appBarBack = $derived.by(() => {
    if (barBackOverride) return barBackOverride;
    // Lab games are hash routes; session.back() would leave the hash and remount the lab.
    if (playingLab || meawdokuChallenge) return leaveLab;
    if (showingBoard) return toPractice;
    // feature:back-stack: a full-screen game with no back of its own (stir-fry, challenge) leaves its route; session.back() would only move the screen behind it.
    if (backStackOn && fullscreenGame) return playingBooks ? toRoom : toPractice;
    if (landingCode) return () => dismissLanding(true);
    if (atRootHome) return undefined;
    // Event scenes render their own bottom-right back; keep the status bar for hub / minigame / menu exit.
    if (isEventSceneBackScreen(session.screen)) return undefined;
    return navBack;
  });

  // feature:back-stack: while there is something to step back to (a room window, the bag detail, an opened screen) one
  // sentinel history entry stays on the stack, so the device back gesture and Back both pop ONE level. Event runs keep their own guard.
  const backSentinel = createBackSentinel(window);
  const canStepBack = $derived(backStackOn && !session.leaveGuardActive && (placingPhoto || !!overlay || !!session.overlay || session.screen !== 'player-room'));
  $effect(() => { backSentinel.sync(canStepBack); });
  function onBackPop(): void {
    if (backSentinel.popped()) onBack();
    else if (backSentinel.onSentinel()) backSentinel.sync(canStepBack); // landed on a stale sentinel: drop it if nothing is left to step back to
  }
  /** The Back button: pop through the browser history when the stack owns it, so the button and the device gesture are one path. */
  function navBack(): void {
    if (backStackOn && bagPopPending()) { history.back(); return; }
    if (backStackOn && backSentinel.onSentinel()) { history.back(); return; }
    onBack();
  }
  const sceneExit = $derived(placingPhoto || overlay || session.screen !== 'player-room' ? navBack : undefined);
  /** Wish #19: the streak sheet and the streak celebration stay portrait-only. No "continue in landscape". */
  const streakPortraitOnly = $derived((overlay === 'streak' && session.screen === 'player-room') || celebrate !== null);

  function finishPlacement(): void {
    placeGrandpaPhoto();
    session.showToast(t('toast.photoPlaced'));
  }

  /** Put the photo away or back. Only player.room changes; the placed decor (story record) stays. */
  function setGrandpaPhoto(next: GrandpaPhotoState): void {
    if (!photoPlaced(save.player.decor) || save.player.room.grandpaPhoto === next) return;
    save.player.room = { ...save.player.room, grandpaPhoto: next };
    commit();
    showToast(t(next === 'stored' ? 'toast.photoStored' : 'toast.photoBack'));
  }

  function decorBody(): string {
    if (!decorHotspot || decorHotspot.kind !== 'decor-slot') return t('decor.empty');
    const placed = save.player.decor[decorHotspot.id];
    if (isGrandpaPhoto(placed)) return t('decor.photo');
    if (placed) return placed;
    if (session.reward && decorHotspot.id === KEEPSAKE_SHELF_ID) return t('decor.ready');
    if (session.reward) return t('decor.shelfOnly');
    return localizedField(decorHotspot, 'emptyHint', getLocale());
  }

  function decorActionLabel(): string {
    if (!decorHotspot || decorHotspot.kind !== 'decor-slot') return '';
    if (!session.reward || save.player.decor[decorHotspot.id]) return '';
    return decorHotspot.id === KEEPSAKE_SHELF_ID ? t('decor.place') : '';
  }

  function finishTutor(): void {
    if (!room) return;
    if (tutorIndex >= room.onboarding.length - 1) {
      showTutor = false;
      save.player.onboardingComplete = true;
      commit();
      return;
    }
    tutorIndex += 1;
  }

  function setFloat(next: FloatPrefs): void {
    floatPrefs = next;
    saveFloatPrefs((key, value) => appStorage.setItem(key, value), next);
  }

  function setStayOut(on: boolean): void {
    writeStayOut(sessionWrite, sessionRemove, on);
    stayOut = on;
  }

  function toggleGod(): void {
    const on = !floatPrefs.on;
    if (on) setStayOut(false);
    setFloat({ ...floatPrefs, on });
  }

  function applyGodAccess(access: { role: Role; actions: string[] } | null): void {
    godRole = access?.role ?? null;
    godActions = access?.actions ?? [];
    writeCachedGodAccess(access ? parseGodAccess(access) : null);
  }

  function showGodBubble(access: { role: Role; actions: string[] }): void {
    applyGodAccess(access);
    setStayOut(false);
    setFloat({ ...floatPrefs, on: true });
  }

  // One refresh at a time: focus, Settings open and login can all ask at once. Sharing the in-flight result is client-only state.
  // `force` (right after a login) queues one more run behind the in-flight one, which may have started before the cookie existed.
  let godRefresh: Promise<void> | null = null;
  let godEpoch = 0;
  function refreshGodAccess(force = false): Promise<void> {
    if (godRefresh && !force) return godRefresh;
    const run: Promise<void> = (godRefresh ?? Promise.resolve()).then(runGodRefresh).finally(() => { if (godRefresh === run) godRefresh = null; });
    godRefresh = run;
    return run;
  }

  async function runGodRefresh(): Promise<void> {
    // When this device has no cached god_pet:use, try the admin cookie alone first
    // so a still-valid nes_god session is not hidden by the player bearer.
    // A failed probe (network / 5xx) is retried within about a second, not on the next focus.
    let cookieFailed = false;
    const epoch = godEpoch;
    const stale = () => epoch !== godEpoch; // a login finished meanwhile: its answer is newer than this run
    if (!hasGodPet(godActions)) {
      const cookie = await probeWithRetry(() => probeGodAccess({ cookieOnly: true }));
      if (stale()) return;
      if (cookie.kind === 'ok' && hasGodPet(cookie.access.actions)) {
        preferPasswordSession(true);
        applyGodAccess(cookie.access);
        return;
      }
      // Cookie rejected: stop hiding the player bearer. Cookie route broken: ask with the bearer instead.
      if (cookie.kind === 'denied') preferPasswordSession(false);
      cookieFailed = cookie.kind === 'error';
    }
    const probe = await probeWithRetry(() => probeGodAccess(cookieFailed ? { bearerOnly: true } : undefined));
    if (stale()) return;
    if (probe.kind === 'denied') applyGodAccess(null);
    else if (probe.kind === 'ok' && !(cookieFailed && hasGodPet(godActions) && !hasGodPet(probe.access.actions))) applyGodAccess(probe.access);
  }

  async function onVersionUnlock(): Promise<void> {
    const plan = await planVersionUnlock({
      offline: offlineState.offline,
      actions: godActions,
      role: godRole,
      probeCookie: () => probeGodAccess({ cookieOnly: true }),
    });
    if (plan.kind === 'offline') {
      godUnlockSheet = 'offline';
      return;
    }
    if (plan.kind === 'bubble') {
      if (plan.preferCookie) preferPasswordSession(true);
      showGodBubble(plan.access);
      return;
    }
    godUnlockSheet = 'login';
    void refreshGodAccess().then(() => {
      if (hasGodPet(godActions)) {
        godUnlockSheet = 'none';
        showGodBubble({ role: godRole ?? 'player', actions: godActions });
      }
    });
  }

  function openSettings(): void {
    if (overlay === 'settings') {
      overlay = null;
      return;
    }
    // Open immediately. Waiting for GET /api/god/me used to hold the sheet
    // closed for several seconds on a slow mobile connection.
    overlay = 'settings';
    void refreshGodAccess();
  }

  const inspectPage = $derived.by((): InspectPage => ({
    page: { screen: fullscreenGame ? route : session.screen, title: session.title, route },
    room: room
      ? {
          id: room.id,
          slug: room.slug,
          title: room.title,
          hotspots: $state.snapshot(room.hotspots),
          objects: $state.snapshot(room.objects),
        }
      : null,
    scene: session.scene,
    hotspots: session.spots,
    event: {
      context: session.context,
      slot: session.slot,
      evidence: [...session.evidence],
      solved: session.solved,
      deduced: session.deduced,
      reward: session.reward,
      poster: session.poster,
      caseDone: session.caseDone,
      mapUnlocked: session.mapUnlocked,
      stateCheck: session.stateCheck,
      difficulty: session.difficulty,
      subtitle: session.subtitle,
    },
    save: $state.snapshot(save),
    versions: buildInfo(),
  }));

  /** True once the first God access check after load has settled (ok, denied or failed). Lab deep links wait for it before being refused. */
  let godAccessSettled = $state(false);
  /** The bounded wait for that first check ran out (the check itself may still be pending). */
  let labWaitExpired = $state(false);
  /** Lab deep link refused only because the wait ran out; reopened if the late answer says God. */
  let labLinkTimedOut = $state<string | null>(null);
  /** Longest a lab deep link waits for the first God access check before falling back to the non-God behavior. */
  const LAB_GOD_WAIT_MS = 8000;
  $effect(() => {
    const late = labLinkTimedOut;
    if (!late || !godAccessSettled) return;
    labLinkTimedOut = null;
    // Reopen only if the visitor is still where the refusal left them and has not opened another route.
    if (labAllowed && isHomeHash(window.location.hash)) window.location.hash = late;
  });
  onMount(() => {
    const ac = new AbortController();
    const labWait = window.setTimeout(() => { labWaitExpired = true; }, LAB_GOD_WAIT_MS);
    void refreshGodAccess().catch(() => {}).finally(() => { godAccessSettled = true; window.clearTimeout(labWait); });
    const onFocus = () => { if (!ac.signal.aborted) void refreshGodAccess(); };
    window.addEventListener('focus', onFocus);
    loadPlayerRoom()
      .then((loaded) => {
        if (!ac.signal.aborted) room = loaded;
      })
      .catch((reason: unknown) => {
        if (!ac.signal.aborted) error = reason instanceof Error ? reason.message : t('app.roomOpenFailed');
      });
    const onHash = () => {
      const was = route;
      route = window.location.hash;
      if (route.startsWith('#/practice/')) openPracticeCardLink(route);
      // a route reached by a hash change after load was pushed by the app; a deep link / reload was not
      if (isHomeHash(route)) routeFromApp = false;
      else if (isHomeHash(was)) routeFromApp = true;
    };
    const onResize = () => { viewportW = window.innerWidth; viewportH = window.innerHeight; };
    onResize();
    window.addEventListener('resize', onResize);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onBackPop);
    const onStreak = (event: Event) => {
      streak = readStreak();
      const detail = (event as CustomEvent<{ counted?: boolean; batteryGranted?: boolean; refilled?: boolean; view?: typeof streakView }>).detail;
      const offer = takeStreakCelebrate({ ...detail, view: detail?.view ?? streak?.view });
      if (offer) offerCelebrate(offer);
      const unlocks = unlocksOf(detail);
      if (unlocks.length) {
        const name = unlocks.map((u) => t(`gam.ach.${u.metricKey}.name`, { n: u.threshold })).join(', ');
        showToast(t('gam.toast.achieved', { name }));
        void fetchAchievements().then((rows) => (achievements = rows));
      }
    };
    const onWallet = () => { wallet = readWallet(); };
    window.addEventListener(WALLET_EVENT, onWallet);
    void fetchWallet().then((w) => (wallet = w));
    const offBag = onBagChange(() => { helperCounts = readBag().counts; });
    void syncBag().then((b) => (helperCounts = b.counts));
    window.addEventListener(STREAK_EVENT, onStreak);
    setStreakAppListening(true);
    // First-clear rule (minigame-core hook): the player's save holds the achievement; the menu reads it from there.
    // The full-screen achievement page is shown by WinResultDialog / FirstClearPage after the win dialog.
    setFirstClearStore({ has: (id) => session.achievements.includes(id), add: (grant) => session.addFirstClear(grant) });
    // Item-module rewards: games only publish a result; this module decides and grants (e.g. constellation stickers into storage).
    setRewardStore({
      has: (id) => session.storage.includes(id) || session.bag.includes(id),
      add: (id) => { session.addKeepable(id); },
    });
    const stopRewards = onMinigameResult((event) => { awardFromResult(event); });
    void refreshStreak().then((next) => {
      if (!ac.signal.aborted) streak = next;
    });
    loadFlow()
      .then((loaded) => {
        if (ac.signal.aborted) return;
        session.use(loaded.flow, loaded.screens, save.flow);
        const hash = window.location.hash;
        openPracticeCardLink(hash);
        if (hash === '#ending-comic' || hash === '#/ending-comic') {
          session.jumpEndingComic();
        }
      })
      .catch((reason: unknown) => {
        if (!ac.signal.aborted) showToast(reason instanceof Error ? reason.message : t('app.screenOpenFailed'));
      });
    return () => {
      ac.abort();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onBackPop);
      offBag();
      window.removeEventListener(WALLET_EVENT, onWallet); window.removeEventListener(STREAK_EVENT, onStreak);
      setStreakAppListening(false);
      setFirstClearStore(null);
      setRewardStore(null);
      stopRewards();
      window.clearTimeout(toastTimer);
      window.clearTimeout(hintTimer);
    };
  });
</script>

<div class="phone" class:wide={editing || browsing || playingPiano || playingTyping || playingTypist || playingBooks || dockWide} style={dockWide ? `--dock-w: ${dockOffset}px; --dock-right: ${dockRight}px; --dock-stage: ${dockChrome.stageW}px;` : undefined} data-theme={activeTheme} data-text={save.player.textSize} data-gameplay={editing || browsing ? 'editor' : undefined} data-status-solid={statusSolid ? '' : undefined}>
  {#if !editing && !browsing}
    <GameStatusBar
      title={appBarTitle}
      onBack={appBarBack}
      onSettings={showPrologue ? undefined : () => { void openSettings(); }}
      showHint={showAppHint}
      hintLabel={appHintLabel}
      onHint={onAppHint}
    >
      {#snippet afterTitle()}
        <VersionBadge inline onUnlock={onVersionUnlock} />
      {/snippet}
    </GameStatusBar>
    <GamePlayHeader
      timer={barTimer}
      meta={barMeta}
    />
  {/if}
  {#if landingCode}
    <LandingView code={landingCode} onClose={() => dismissLanding(true)} onPlayed={() => dismissLanding(false)} />
  {/if}
  <ShareSheet />
  <PullRefresh />
  <!-- Open Beta: covers the app while this device is not approved (renders nothing otherwise). -->
  <InviteGate />
  {#if celebrate}
    <StreakCelebrateDialog
      view={celebrate.view}
      batteryGranted={celebrate.batteryGranted}
      onClose={closeCelebrate}
    />
  {/if}
  {#if linePending}
    <!-- Back from LINE sign-in with a save on both sides: confirm the merge into the first player. -->
    <LineMergeSheet pending={linePending} onDone={(merged) => { linePending = null; if (merged) location.reload(); }} />
  {/if}
  {#if godUnlockSheet === 'login' || godUnlockSheet === 'offline'}
    <GodLogin mode={godUnlockSheet} onSuccess={(access) => {
        godUnlockSheet = 'none';
        // The login answer already carries role + actions: show the float now, then let /me confirm in the background.
        if (access && hasGodPet(access.actions)) { godEpoch++; showGodBubble(access); }
        void refreshGodAccess(true).then(() => { if (godRole && hasGodPet(godActions)) showGodBubble({ role: godRole, actions: godActions }); });
      }} onClose={() => (godUnlockSheet = 'none')} />
  {/if}
  {#if playingCase02 && !browsing && !editing}
    <Case02View
      onExit={() => (window.location.hash = '#/')}
      onGrant={(slug) => { session.addKeepable(slug); }}
      onBook={addRecipeBook}
      god={labAllowed}
      locale={getLocale() === 'en' ? 'en' : 'th'}
    />
  {/if}
  {#if browsing}
    <AssetBrowser />
  {:else if editing}
    <EditorView />
  {:else if error}
    <p class="error">{error}</p>
  {:else if !room}
    <p class="status">{t('app.roomOpening')}</p>
  {:else if showcasing}
    <ShowcaseView {room} />
  {:else if challenge}
    {#key route}
      <MinigameHost game={`challenge-${challenge.game}`} label={gameLabel(challenge.game)} onExit={toPractice}>
        {#snippet children()}
          <ChallengeView params={challenge} onExit={toPractice} onBoard={() => (window.location.hash = '#/leaderboard')} />
        {/snippet}
      </MinigameHost>
    {/key}
  {:else if showingBoard}
    <CompatibilityGate profile={SCENE_PORTRAIT_PROFILE} status={sceneCompat} onExit={toPractice} allowOrientationBypass={!streakPortraitOnly} />
    <LeaderboardView onExit={toPractice} useV2={hasAction(effective.actions, 'feature:leaderboard-v2')} onPlay={(game) => (window.location.hash = game === 'stirfry' ? '#/play/stirfry' : `#/challenge/${game}`)} />
  {:else if hubGameRouteId}
    <MinigameHost game={hubGameRouteId} label={gameLabel(hubGameRouteId)} onExit={toPractice}>
      {#snippet children()}
        {#if HubGameView && HubGameView.id === hubGameRouteId}
          {@const ActiveHubGame = HubGameView.Comp}
          <ActiveHubGame onExit={() => { window.location.hash = ''; route = ''; void session.go('practice'); }} />
        {/if}
      {/snippet}
    </MinigameHost>
  {:else if playingLab || meawdokuChallenge}
    {#if LabView}
      <!-- Below the status bar (back / settings), so the lab's own title and close button stay reachable. data-overlay-host: the GOD bubble steps off the lab title and the first-clear page opens inside this layer (there is no Lab sheet any more). -->
      <div class="applab" data-testid="practice-lab-host" data-overlay-host data-gameplay="minigame"><MinigameHost embedded game={labRouteId ?? 'meawdoku'} label={appBarTitle} onExit={leaveLab}>{#snippet children()}<LabView onClose={leaveLab} />{/snippet}</MinigameHost></div>
    {/if}
  {:else if playingBooks}
    <MinigameHost game="books" label={gameLabel('books')} onExit={toRoom}>
      {#snippet children()}
        <BooksGame {library} onChange={persistBooks} onExit={toRoom} />
      {/snippet}
    </MinigameHost>
  {:else}
    <CompatibilityGate profile={SCENE_PORTRAIT_PROFILE} status={sceneCompat} onExit={sceneExit} allowOrientationBypass={!streakPortraitOnly} />
    <DockLayout enabled={dockWide} prefs={dockPrefs} mapLocked={!session.mapUnlocked} chrome={dockChrome}>
      {#snippet panel(id)}
        {#if id === 'notebook'}
          <NotebookPanel {session} />
        {:else if id === 'helper'}
          <HelperPanel {session} />
        {:else if id === 'map'}
          <MapPanel {session} />
        {:else if id === 'bag'}
          <ItemBox
            title={t('bag.title')}
            ownedIds={[...walletBag.ids, ...session.bag]}
            counts={walletBag.counts}
            freshId={session.bagFreshId}
            emptyText={t('bag.empty')}
            closeLabel={t('bag.close')}
            testid="dock-bag"
            albumKind={stickerAlbum}
            embedded
          >
            {#snippet helperTab()}<HelperBagTab counts={helperCounts} />{/snippet}
          </ItemBox>
        {/if}
      {/snippet}
      {#snippet stage()}
    <div class="stage" class:is-fading={session.fading}>
      <div class="room-layer" class:hidden={session.screen !== 'player-room'}>
        {#if room}
        <RoomView
          {room}
          {selectedId}
          {hintId}
          decor={save.player.decor}
          calendar={save.player.room.calendar}
          grandpaPhoto={save.player.room.grandpaPhoto}
          bookCount={shelfCounts.total}
          readingCount={shelfCounts.reading}
          shelfBooks={library.books}
          onTap={choose}
          onMiss={() => (selectedId = null)}
        />
        {/if}
      </div>
      {#if session.ready && (session.screen !== 'player-room' || session.overlay === 'trip-summary' || session.overlay === 'storage' || session.overlay === 'bag')}
        <FlowView {session} />
      {/if}
      {#if placingPhoto}
        <div class="placement-layer" data-testid="photo-placement" data-item={GRANDPA_PHOTO_SLUG} aria-label={albumPhotoItem ? itemCopy(albumPhotoItem, getLocale()).title : t('photo.title')}>
          <ComicPanel
            image="photo-placement.jpg"
            lines={[]}
            caption={t('placement.caption')}
            tapLabel={t('placement.tapDone')}
            count={1}
            index={0}
            onNext={finishPlacement}
          >
            {#snippet actions()}
              <button type="button" class="skip" data-testid="comic-skip" onclick={finishPlacement}>{t('ending.skip')}</button>
            {/snippet}
          </ComicPanel>
        </div>
      {/if}
    </div>
      {/snippet}
    </DockLayout>

    {#if session.subtitle && session.screen !== 'case-board' && !session.talk && !(session.toastText && session.toastLow) && (session.showCaseUi || session.screen === 'cutscene' || session.screen === 'ending-comic' || session.screen === 'difficulty')}
      <p class="flow-sub">{session.subtitle}</p>
    {/if}

    {#if !dockWide && (showBagAndNotebook(session.showCaseUi, session.screen) || showHouseMapHud({ screen: session.screen, showHouseMapButton: session.showHouseMapButton, showCaseUi: session.showCaseUi, sceneHasMap: session.scene?.map === true }))}
      <div class="bottom-actions">
        {#if showHouseMapHud({ screen: session.screen, showHouseMapButton: session.showHouseMapButton, showCaseUi: session.showCaseUi, sceneHasMap: session.scene?.map === true })}
          <button
            type="button"
            class="hud-icon"
            class:fresh={session.mapUnlockPulse}
            class:locked={!session.mapUnlocked}
            data-testid="house-map-btn"
            data-locked={session.mapUnlocked ? 'false' : 'true'}
            aria-label={session.mapUnlocked ? t('hud.houseMap') : t('hud.houseMapLocked')}
            title={session.mapUnlocked ? t('hud.houseMap') : t('hud.houseMapLocked')}
            onclick={() => session.openHouseMap()}
          >
            <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
              <rect x="3.2" y="3.2" width="17.6" height="17.6" rx="1.5" fill="none" stroke="currentColor" stroke-width="2" />
              <path d="M3.2 13h17.6M12 13v8" fill="none" stroke="currentColor" stroke-width="2" />
              <path d="M8.2 3.2v3.2M15.8 3.2v3.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </svg>
            {#if !session.mapUnlocked}
              <span class="lock-badge" aria-hidden="true">
                <svg viewBox="0 0 12 12" width="11" height="11">
                  <rect x="2.2" y="5.4" width="7.6" height="5.2" rx="1.2" fill="currentColor" />
                  <path d="M3.8 5.4V4a2.2 2.2 0 0 1 4.4 0v1.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
                </svg>
              </span>
            {/if}
          </button>
        {/if}
        {#if showBagAndNotebook(session.showCaseUi, session.screen)}
          <button
            type="button"
            class="hud-icon"
            class:fresh={session.bagPulse}
            data-testid="bag-btn"
            aria-label={t('hud.bag')}
            title={t('hud.bag')}
            onclick={() => session.openBag()}
          >
            <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
              <path d="M6 9.2h12v9.3a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9.2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
              <path d="M9 9.2V7.6a3 3 0 0 1 6 0v1.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
              <path d="M6 13.2h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </svg>
          </button>
          <button
            type="button"
            class="hud-icon"
            data-testid="case-notebook"
            aria-label={t('hud.notebook')}
            title={t('hud.notebook')}
            onclick={() => (session.screen === 'notebook' ? session.back() : session.go('notebook'))}
          >
            <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
              <rect x="3.2" y="3.2" width="11.2" height="15.6" rx="1.4" fill="none" stroke="currentColor" stroke-width="2" />
              <path d="M6.2 7.4h6M6.2 10.6h6M6.2 13.8h4.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
              <circle cx="16.2" cy="15.2" r="3.6" fill="none" stroke="currentColor" stroke-width="2" />
              <path d="M18.8 17.8 21.4 20.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </svg>
          </button>
        {/if}
      </div>
    {/if}

    {#if session.screen === 'player-room' && session.ready && !overlay && !showTutor && !showPrologue && !placingPhoto && !session.overlay}
      <button
        type="button"
        class="theme-chip"
        data-testid="room-theme-btn"
        aria-label={t('theme.room.chip')}
        title={t('theme.picker.title')}
        onclick={() => (overlay = 'theme')}
      >{t('theme.room.chip')}</button>
      <button
        type="button"
        class="join-chip"
        data-testid="join-room-btn"
        aria-label={t('share.room.chip')}
        title={t('share.room.chip')}
        onclick={() => (overlay = 'join-room')}
      >{t('share.room.chip')}</button>
      <button
        type="button"
        class="streak-chip"
        class:lit={streakView.state === 'done'}
        class:cold={streakView.count === 0}
        data-testid="streak-btn"
        aria-label={t('streak.button', { n: streakView.count })}
        title={t('streak.title')}
        onclick={openStreak}
      >
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          <path d="M13.6 2 4.8 13.4h6l-1.4 8.6 8.8-11.4h-6z" fill="currentColor" />
        </svg>
        <span class="n" data-testid="streak-btn-count">{streakView.count}</span>
      </button>
      <button
        type="button"
        class="hud-icon room-bag"
        data-testid="room-bag-btn"
        aria-label={t('hud.bag')}
        title={t('hud.bag')}
        onclick={() => { overlay = 'room-bag'; void fetchWallet().then((w) => (wallet = w)); }}
      >
        <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
          <path d="M6 9.2h12v9.3a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9.2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
          <path d="M9 9.2V7.6a3 3 0 0 1 6 0v1.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          <path d="M6 13.2h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </button>
      {#if achievementsOn}
        <button
          type="button"
          class="hud-icon room-achv"
          data-testid="room-achv-btn"
          aria-label={t('gam.page.button')}
          title={t('gam.page.button')}
          onclick={openAchievements}
        >
          <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
            <path d="M7.5 4h9v5.2a4.5 4.5 0 0 1-9 0z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
            <path d="M7.5 6H4.6v1.4A3 3 0 0 0 7.8 10.4M16.5 6h2.9v1.4a3 3 0 0 1-3.2 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M12 13.8V17M8.6 20h6.8M9.8 17h4.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </button>
      {/if}
      {#if kidoUiScreensOn}
        <button
          type="button"
          class="hud-icon room-kido-dossier"
          data-testid="room-kido-dossier-btn"
          aria-label={t('kidoUi.dossier.button')}
          title={t('kidoUi.dossier.button')}
          onclick={() => { overlay = 'kido-dossier'; void fetchWallet().then((w) => (wallet = w)); }}
        >
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
            <path d="M5 4h10l4 4v12H5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
            <path d="M9 11h6M9 15h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </button>
      {/if}
    {/if}

    <!-- Season entry on the home page (season-fish 0.1.5, story nes-season-home-icon): a HUD icon in the bottom-right stack
         above the room bag, for every player. It replaced the full-width card, which covered the keepsake shelf on 360x640. -->
    {#if session.screen === 'player-room' && session.ready && !overlay && !showTutor && !showPrologue && !placingPhoto && !session.overlay}
      <div class="room-season" class:above-achv={achievementsOn} class:above-dossier={kidoUiScreensOn} data-testid="room-season">
        <SeasonEntryIcon />
      </div>
    {/if}

    {#if overlay === 'theme' && session.screen === 'player-room'}
      <ThemeSheet
        value={parseTheme(save.player.uiTheme)}
        eventLocked={eventSurface && !!eventTheme}
        eventTheme={eventTheme ?? null}
        onPick={setUiTheme}
        onClose={() => (overlay = null)}
      />
    {:else if overlay === 'join-room'}
      <JoinRoom
        onClose={() => (overlay = null)}
        onJoin={(code) => {
          overlay = null;
          landingCode = code;
          history.pushState(null, '', shareUrlFor(code).replace(location.origin, '') || `${appBase()}/r/${code}`);
        }}
      />
    {:else if overlay === 'room-bag' && session.screen === 'player-room'}
      <ItemBox
        title={t('bag.title')}
        ownedIds={[...walletBag.ids, ...session.storage]}
        counts={walletBag.counts}
        emptyText={t('bag.empty')}
        closeLabel={t('bag.close')}
        testid="room-bag-panel"
        albumKind={stickerAlbum}
        onClose={() => (overlay = null)}
      >
            {#snippet helperTab()}<HelperBagTab counts={helperCounts} />{/snippet}
          </ItemBox>
    {:else if overlay === 'achievements' && achievementsOn && session.screen === 'player-room'}
      <AchievementsPage input={achInput} onClose={() => (overlay = null)} />
    {:else if overlay === 'kido-dossier' && kidoUiScreensOn && session.screen === 'player-room'}
      <PlayerDossierKido
        playerName={readPlayerId().nickname || t('kidoUi.dossier.title')}
        roleLabel={effective.role ?? 'player'}
        themeId={parseTheme(save.player.uiTheme)}
        streakCount={streakView.count}
        streakBest={streakView.best}
        stars={wallet.balances?.star ?? 0}
        solvedCaseIds={save.knowledge.solvedCaseIds}
        bagRows={dossierBagRows}
        achievementsEarned={achCatalog.earned}
        achievementsTotal={achCatalog.total}
        achievementsEnabled={achievementsOn}
        onOpenBag={() => { overlay = 'room-bag'; void fetchWallet().then((w) => (wallet = w)); }}
        onOpenStreak={openStreak}
        onOpenTheme={() => (overlay = 'theme')}
        onOpenAchievements={openAchievements}
        onClose={() => (overlay = null)}
      />
    {:else if overlay === 'streak' && session.screen === 'player-room'}

      <StreakPanel view={streakView} {achievements} achievementsSummary={achievementsOn ? achCatalog : null} onOpenAchievements={openAchievements} synced={!!streak && !streak.pending && !offlineState.offline} onClose={() => (overlay = null)} />
    {:else if overlay === 'calendar' && calendar && session.screen === 'player-room'}
      <CalendarPanel
        calendar={calendar}
        {themeId}
        solvedCaseIds={save.knowledge.solvedCaseIds}
        wall={save.player.room.calendar}
        onTheme={setTheme}
        onWall={setCalendarWall}
        onEntry={onCalendarEntry}
        onClose={() => (overlay = null)}
      />
    {:else if overlay === 'photo' && decorHotspot && session.screen === 'player-room'}
      <PhotoPanel
        title={localizedField(decorHotspot, 'title', getLocale())}
        photoState={save.player.room.grandpaPhoto}
        onState={setGrandpaPhoto}
        onClose={() => (overlay = null)}
      />
    {:else if overlay === 'decor' && decorHotspot}
      <Sheet
        title={localizedField(decorHotspot, 'title', getLocale())}
        body={decorBody()}
        actionLabel={decorActionLabel()}
        onAction={placeReward}
        onClose={() => (overlay = null)}
      />
    {/if}

    {#if showTutor && session.screen === 'player-room' && !overlay && !showPrologue}
      <Onboarding steps={room.onboarding.map((step) => localizedPair(step, getLocale()))} index={tutorIndex} onNext={finishTutor} />
    {/if}

    {#if showPrologue}
      {#key prologueKey}
        <Prologue
          onDone={finishPrologue}
          askLine={askLine && prologueKey === 0}
          startAtLine={startAtLine && prologueKey === 0}
          loginPage={(resumeLogin || firstRunLogin) && askLine && prologueKey === 0}
          onLineStart={markPrologueSeen}
        />
      {/key}
    {/if}

    {#if !placingPhoto && (session.toastText || toast)}
      <p class="toast" class:toast-low={session.context !== 'event' || session.toastLow} role="status">{session.toastText || toast}</p>
    {/if}
  {/if}
  {#if godFloatVisible(godReady, floatPrefs.on, stayOut) && !editing && !browsing}
    {#if settingsOwner}
      <GameSettingsSheet owner={settingsOwner} request={godCall} canWrite={godSettings.canWrite} onFlash={(msg) => showToast(msg)} errorCode={settingsErrorCode} onClose={() => (settingsOwner = null)} />
    {/if}
    <GodFloat page={inspectPage} prefs={floatPrefs} onPrefs={setFloat} role={godRole} actions={godActions} {actingAs} onActAs={setActingAs} />
  {/if}
  {#if session.loading}
    <LoadingDialog title={t('loading.title')} body={t('loading.body')} />
  {/if}
  {#if overlay === 'settings' && !settingsMenu}
    {@render settingsPanel()}
  {/if}
</div>

{#snippet settingsPanel()}
    <SettingsPanel
      textSize={save.player.textSize}
      soundEnabled={save.player.soundEnabled}
      locale={save.player.locale ?? getLocale()}
      onTextSize={setTextSize}
      onSound={setSound}
      onLocale={setPlayerLocale}
      onClose={() => (overlay = null)}
      onJoinRoom={() => (overlay = 'join-room')}
      onReplayPrologue={() => { overlay = null; prologueKey += 1; showPrologue = true; }}
      showGod={godButtonVisible(godReady)}
      godOn={floatPrefs.on}
      onGodToggle={toggleGod}
      uiTheme={parseTheme(save.player.uiTheme)}
      eventLocked={eventSurface && !!eventTheme}
      eventTheme={eventTheme ?? null}
      dockPrefs={dockPrefs}
      onTheme={setUiTheme}
      onDockPreset={setDockPreset}
      metronome={barMetro}
      detail={barDetail}
      menu={settingsMenu}
      showCorporate={corporateConnectOn}
    />
{/snippet}

{#if overlay === 'settings' && settingsMenu}
  <!-- The categorised menu needs the full window on wide screens, so it sits beside the phone frame (same theme tokens), not inside it. -->
  <div class="phone settings-host" data-theme={activeTheme} data-text={save.player.textSize}>
    {@render settingsPanel()}
  </div>
{/if}

<style>
  .applab { position: absolute; left: 0; right: 0; bottom: 0; top: var(--app-status-h, calc(48px + env(safe-area-inset-top, 0px))); overscroll-behavior-y: none; }
  /* Season entry icon on the home page: bottom-right stack, above the room bag (same column as the achievements slot).
     Directly above the bag it covered the right-rug hotspot on 390x844 and 412x915 (the rug sits higher relative to the
     bottom HUD on tall screens), so it is lifted by one more HUD step: 76px clears the rug on 412x915, 80px adds a 4px gap.
     The lifted slot is the Kido dossier slot, and the achievements slot is just below it, so when either God-only button
     shows, the icon moves up one slot, and two slots when both show. */
  .room-season {
    position: absolute;
    z-index: 5;
    right: 12px;
    bottom: calc(var(--hud-btn-bottom) + var(--safe-bottom) + 3 * clamp(44px, 18cqi, 64px) + 36px + 4px);
  }
  .room-season.above-achv,
  .room-season.above-dossier {
    bottom: calc(var(--hud-btn-bottom) + var(--safe-bottom) + 4 * clamp(44px, 18cqi, 64px) + 48px + 4px);
  }
  .room-season.above-achv.above-dossier {
    bottom: calc(var(--hud-btn-bottom) + var(--safe-bottom) + 5 * clamp(44px, 18cqi, 64px) + 60px + 4px);
  }

  .theme-chip {
    position: absolute;
    left: 12px;
    bottom: calc(var(--hud-btn-bottom) + 44px + 14px + var(--safe-bottom));
    z-index: 6;
    min-height: 44px;
    padding: 0 14px;
    border: 2px solid var(--line, var(--border));
    border-radius: 999px;
    background: var(--hud, var(--surface));
    color: var(--ink, var(--accent));
    font: inherit;
    font-weight: 800;
  }
  .join-chip {
    position: absolute;
    left: 12px;
    bottom: calc(var(--hud-btn-bottom) + var(--safe-bottom));
    z-index: 6;
    min-height: 44px;
    padding: 0 14px;
    border: 2px solid var(--line, var(--border));
    border-radius: 999px;
    background: var(--hud, var(--surface));
    color: var(--ink, var(--accent));
    font: inherit;
    font-weight: 800;
  }
  .streak-chip {

    position: absolute;
    z-index: 5;
    right: 12px;
    bottom: calc(var(--hud-btn-bottom) + var(--safe-bottom));
    height: clamp(44px, 18cqi, 64px);
    min-width: clamp(44px, 18cqi, 64px);
    padding: 0 16px 0 12px;
    border-radius: 32px;
    border: 3px solid var(--cyan);
    background: var(--hud);
    color: var(--accent);
    display: flex;
    align-items: center;
    gap: 4px;
    font-family: "Itim", "Noto Sans Thai", sans-serif;
  }
  /* Room bag (gamification): bottom-right, directly above the streak chip. */
  .hud-icon.room-bag {
    right: 12px;
    left: auto;
    z-index: 5;
    bottom: calc(var(--hud-btn-bottom) + var(--safe-bottom) + clamp(44px, 18cqi, 64px) + 12px);
  }
  /* Achievement page button (flag feature:achievements-page): directly above the room bag. */
  .hud-icon.room-achv {
    right: 12px;
    left: auto;
    z-index: 5;
    bottom: calc(var(--hud-btn-bottom) + var(--safe-bottom) + 2 * clamp(44px, 18cqi, 64px) + 24px);
  }
  /* Kido UI Player Case Dossier button (flag feature:kido-ui-screens): directly above achievements. */
  .hud-icon.room-kido-dossier {
    right: 12px;
    left: auto;
    z-index: 5;
    bottom: calc(var(--hud-btn-bottom) + var(--safe-bottom) + 3 * clamp(44px, 18cqi, 64px) + 36px);
  }
  .streak-chip .n { font-size: 26px; line-height: 1; color: var(--accent); font-variant-numeric: tabular-nums; }
  .streak-chip.lit { box-shadow: 0 0 12px color-mix(in srgb, var(--accent) 55%, transparent); }
  .streak-chip.cold { color: var(--text-muted); }
  .streak-chip.cold .n { color: var(--text-muted); }
  .placement-layer { position: absolute; inset: 0; z-index: 6; }
  .placement-layer :global(.skip) { background: var(--scrim); color: var(--text); border: 0; border-radius: 16px; padding: 8px 14px; font-size: var(--fs-sm); font-weight: 700; white-space: nowrap; }
  .phone.wide { width: 100vw; }
  .phone.settings-host { position: fixed; inset: 0; z-index: 60; width: 100vw; background: transparent; pointer-events: none; }
  .phone.settings-host :global(.settings-scrim) { pointer-events: auto; }
  .room-layer { position: absolute; inset: 0; }
  .room-layer.hidden { visibility: hidden; pointer-events: none; }
  .bottom-actions {
    position: absolute;
    z-index: 7;
    right: 12px;
    bottom: calc(var(--hud-btn-bottom) + var(--safe-bottom));
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .bottom-actions .hud-icon {
    position: relative;
    bottom: auto;
    left: auto;
    right: auto;
  }
  .hud-icon .lock-badge {
    position: absolute;
    right: -2px;
    bottom: -2px;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: 2px solid var(--cyan);
    background: var(--hud);
    color: var(--ink);
    display: grid;
    place-items: center;
    pointer-events: none;
  }
  .hud-icon.fresh { animation: map-unlock 0.7s ease; }
  @keyframes map-unlock {
    0% { transform: scale(0.86); box-shadow: 0 0 0 0 var(--cyan); }
    45% { transform: scale(1.08); box-shadow: 0 0 0 6px transparent; }
    100% { transform: scale(1); }
  }
  .flow-sub {
    position: absolute;
    z-index: 5;
    left: 50%;
    transform: translateX(-50%);
    bottom: calc(var(--hud-msg-bottom) + var(--safe-bottom));
    width: max-content;
    max-width: min(78%, 320px);
    margin: 0;
    padding: 6px 12px;
    border-radius: 12px;
    background: var(--pill, var(--surface));
    color: var(--pill-ink, var(--ink));
    border: 1px solid var(--line);
    font-size: var(--fs-sm);
    line-height: 1.35;
    text-align: center;
    pointer-events: none;
    box-sizing: border-box;
  }

</style>
