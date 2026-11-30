import type { PuzzleKey } from './types';
import { CROSS_KEYS, type CrossState } from '../crossword';
import { startPracticeJig, type JigState } from '../jigsaw';
import type { SlideState } from '../slide';
import { palette } from '../theme/palette.ts';

// Puzzle rules live in their minigame modules; re-exported here for the event session.
export * from '../crossword';
export * from '../jigsaw';
export * from '../slide';

export function practiceSetup(game: PuzzleKey, level: number, cross: CrossState, jig: JigState, slide: SlideState): void {
  if (game === 'cross') {
    const given: [string, string][] = [
      ['0,0', 'ด'],
      ['0,1', 'า'],
      ['0,2', 'ว'],
      ['1,2', 'า'],
    ];
    cross.fill = Object.fromEntries(given.slice(0, Math.max(0, 5 - level)));
    cross.sel = '2,2';
  }
  if (game === 'jig') {
    const next = startPracticeJig('medium', Math.max(0, 8 - level));
    Object.assign(jig, next);
  }
  if (game === 'slide') {
    slide.K.r = 1;
    slide.K.c = 0;
    slide.A.r = 0;
    slide.A.c = 2;
    slide.B.r = 2;
    slide.B.c = level % 2 ? 0 : 1;
  }
}

export function starCount(hints: number): number {
  if (hints <= 0) return 3;
  if (hints === 1) return 2;
  return 1;
}

export function starText(hints: number): string {
  const count = starCount(hints);
  return '⭐'.repeat(count) + '☆'.repeat(3 - count);
}

export const LEVEL_COUNT = 14;

export const LEVEL_THEME: Record<PuzzleKey, { name: string; bg: string; path: string; icon: string }> = {
  cross: {
    name: 'ครอสเวิร์ด',
    bg: palette.eventPuzzle.crossBg,
    path: palette.eventPuzzle.pathA,
    icon: '📰',
  },
  jig: {
    name: 'จิ๊กซอว์',
    bg: palette.eventPuzzle.jigBg,
    path: palette.eventPuzzle.pathB,
    icon: '🗺',
  },
  slide: {
    name: 'เลื่อนบล็อก',
    bg: palette.eventPuzzle.slideBg,
    path: palette.eventPuzzle.pathC,
    icon: '🧩',
  },
};

