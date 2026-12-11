import { appStorage } from './deployment';
import type { FlowProgress, SaveV1, TextSize } from './types';
import { flowDifficulty } from './flowDifficulty';
import { resolvePlayerLocale } from './playerLocale';
import { markDirty } from './cloudSync';
import { DEFAULT_GRANDPA_PHOTO, normalizeDecor } from './decor';
import { DEFAULT_CALENDAR, normalizeRoomDecor } from './calendarDecor';
import { DEFAULT_THEME, parseTheme } from './themeIds';
import { defaultDockPrefs, normalizeDockPrefs } from '../modules/dock/presets';
import { emptyBooks, parseBooks } from '../modules/books/store.ts';
import { cleanAchievements } from '../modules/gamification/firstClear.ts';
import { mergeHowtoSeen, parseHowtoSeen } from './howtoSeen';

export const SAVE_KEY = 'nesg.player.v1';

const SIZES: TextSize[] = ['sm', 'md', 'lg'];

export function defaultSave(): SaveV1 {
  return {
    version: 1,
    player: {
      onboardingComplete: false,
      prologueSeen: false,
      textSize: 'md',
      soundEnabled: false,
      calendarTheme: null,
      decor: {},
      room: { calendar: DEFAULT_CALENDAR, grandpaPhoto: DEFAULT_GRANDPA_PHOTO },
      uiTheme: DEFAULT_THEME,
      dock: defaultDockPrefs(),
      books: { ...emptyBooks(), legacyQueued: true },
      howtoSeen: {},
    },
    knowledge: {
      evidence: [],
      solvedCaseIds: [],
      exploreHints: 0,
    },
    caseState: {
      facts: {},
    },
    flow: defaultFlow(),
  };
}

export function defaultFlow(): FlowProgress {
  return {
    evidence: [],
    solved: false,
    deduced: false,
    reward: false,
    difficulty: 'medium',
    played: [],
    achievements: [],
    seen: [],
    levels: { cross: [], jig: [], slide: [] },
    poster: false,
    caseDone: false,
    cleared: false,
    bag: [],
    storage: [],
    tripLoot: [],
    clearedPuzzles: [],
    nav: undefined,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}


function persistNewPlayer(): SaveV1 {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  const localeRes = resolvePlayerLocale({ hasSave: false }, nav);
  const save = defaultSave();
  save.player.locale = localeRes.locale;
  save.player.localeSource = localeRes.localeSource;
  writeSave(save);
  return save;
}

export function readSave(): SaveV1 {
  try {
    const raw = appStorage.getItem(SAVE_KEY);
    if (!raw) return persistNewPlayer();
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || data.version !== 1) return defaultSave();
    const base = defaultSave();
    const player = isRecord(data.player) ? data.player : {};
    const knowledge = isRecord(data.knowledge) ? data.knowledge : {};
    const caseState = isRecord(data.caseState) ? data.caseState : {};
    const flow = isRecord(data.flow) ? data.flow : {};
    const levels = isRecord(flow.levels) ? flow.levels : {};
    const stars = (value: unknown): number[] => (Array.isArray(value) ? value.filter((item) => typeof item === 'number') : []);
    const textSize = SIZES.includes(player.textSize as TextSize) ? (player.textSize as TextSize) : 'md';
    const nav = typeof navigator === 'undefined' ? undefined : navigator;
    const localeRes = resolvePlayerLocale(
      { hasSave: true, locale: player.locale, localeSource: player.localeSource },
      nav,
    );
    const rawDifficulty = typeof flow.difficulty === 'string' ? flow.difficulty : '';
    const difficulty = flowDifficulty(flow.difficulty);
    const rawDecor = isRecord(player.decor) ? (player.decor as Record<string, string | null>) : {};
    const decorReport = normalizeDecor(rawDecor);
    const solvedCaseIds = Array.isArray(knowledge.solvedCaseIds)
      ? knowledge.solvedCaseIds.filter((id): id is string => typeof id === 'string')
      : [];
    const everCleared = flow.caseDone === true || flow.cleared === true;
    const solvedForRoom = everCleared && !solvedCaseIds.includes('case-01') ? [...solvedCaseIds, 'case-01'] : solvedCaseIds;
    const room = normalizeRoomDecor(player.room, solvedForRoom);
    const save: SaveV1 = {
      version: 1,
      player: {
        onboardingComplete: player.onboardingComplete === true,
        prologueSeen: player.prologueSeen === true,
        textSize,
        soundEnabled: player.soundEnabled === true,
        locale: localeRes.locale,
        localeSource: localeRes.localeSource,
        calendarTheme: typeof player.calendarTheme === 'string' ? player.calendarTheme : null,
        decor: decorReport.decor,
        room,
        uiTheme: parseTheme(player.uiTheme),
        dock: normalizeDockPrefs(player.dock),
        books: parseBooks(player.books, player.bookmark),
        ...(isRecord(player.bookmark) ? { bookmark: player.bookmark as SaveV1['player']['bookmark'] } : {}),
        howtoSeen: parseHowtoSeen(player.howtoSeen),
      },
      knowledge: {
        evidence: Array.isArray(knowledge.evidence) ? knowledge.evidence.filter((id) => typeof id === 'string') : [],
        solvedCaseIds,
        exploreHints: typeof knowledge.exploreHints === 'number' ? knowledge.exploreHints : 0,
      },
      caseState: {
        facts: isRecord(caseState.facts) ? (caseState.facts as Record<string, boolean>) : base.caseState.facts,
      },
      flow: {
        evidence: Array.isArray(flow.evidence) ? flow.evidence.filter((id) => typeof id === 'string') : [],
        solved: flow.solved === true,
        deduced: flow.deduced === true,
        reward: flow.reward === true,
        difficulty,
        played: Array.isArray(flow.played) ? flow.played.filter((id) => typeof id === 'string') : [],
        achievements: cleanAchievements(flow.achievements),
        seen: Array.isArray(flow.seen) ? flow.seen.filter((id) => typeof id === 'string') : [],
        levels: {
          cross: stars(levels.cross),
          jig: stars(levels.jig),
          slide: stars(levels.slide),
        },
        poster: flow.poster === true,
        caseDone: flow.caseDone === true,
        cleared: flow.cleared === true || flow.caseDone === true,
        mapUnlocked: flow.mapUnlocked === true,
        bag: Array.isArray(flow.bag) ? flow.bag.filter((id) => typeof id === 'string') : [],
        storage: Array.isArray(flow.storage) ? flow.storage.filter((id) => typeof id === 'string') : [],
        tripLoot: Array.isArray(flow.tripLoot) ? flow.tripLoot.filter((id) => typeof id === 'string') : [],
        clearedPuzzles: Array.isArray(flow.clearedPuzzles) ? flow.clearedPuzzles.filter((id) => typeof id === 'string') : [],
        nav: isRecord(flow.nav)
          ? {
              screen: typeof flow.nav.screen === 'string' ? flow.nav.screen : 'player-room',
              history: Array.isArray(flow.nav.history)
                ? flow.nav.history.filter((item): item is string => typeof item === 'string')
                : [],
              slot:
                flow.nav.slot === 'yesterday' || flow.nav.slot === 'afternoon' || flow.nav.slot === 'now'
                  ? flow.nav.slot
                  : 'now',
              page: typeof flow.nav.page === 'number' ? flow.nav.page : 0,
              talkSlug: typeof flow.nav.talkSlug === 'string' ? flow.nav.talkSlug : null,
              context:
                flow.nav.context === 'hub' || flow.nav.context === 'event' || flow.nav.context === 'practice'
                  ? flow.nav.context
                  : undefined,
              schema: typeof flow.nav.schema === 'number' ? flow.nav.schema : 0,
              practice: flow.nav.practice === true,
              lvGame:
                flow.nav.lvGame === 'cross' || flow.nav.lvGame === 'jig' || flow.nav.lvGame === 'slide'
                  ? flow.nav.lvGame
                  : undefined,
              lvN: typeof flow.nav.lvN === 'number' ? flow.nav.lvN : undefined,
            }
          : undefined,
      },
    };
    if (decorReport.changed || localeRes.persist || rawDifficulty !== difficulty) writeSave(save);
    return save;
  } catch {
    return defaultSave();
  }
}

export function writeSave(save: SaveV1): void {
  // Union howtoSeen with whatever is already stored so a stale in-memory App save
  // cannot wipe rules the how-to card just remembered.
  try {
    const raw = appStorage.getItem(SAVE_KEY);
    if (raw) {
      const data: unknown = JSON.parse(raw);
      if (isRecord(data) && isRecord(data.player)) {
        save.player.howtoSeen = mergeHowtoSeen(data.player.howtoSeen, save.player.howtoSeen);
      }
    }
  } catch { /* keep the incoming value */ }
  appStorage.setItem(SAVE_KEY, JSON.stringify(save));
  markDirty();
}
