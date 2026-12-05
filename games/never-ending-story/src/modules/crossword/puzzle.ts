/** Crossword puzzle rules (event + practice board). */
export type CrossDiff = 'easy' | 'medium' | 'hard';
export type CrossDir = 'across' | 'down';

export type CrossWord = {
  num: number;
  dir: CrossDir;
  row: number;
  col: number;
  answer: string;
  clueTh: string;
  clueEn: string;
};

export type CrossPuzzle = {
  id: string;
  difficulty: CrossDiff;
  rows: string[];
  words: CrossWord[];
  decoys: string[];
};

export const TRAY_SIZE = 12;

export type CrossState = {
  fill: Record<string, string>;
  sel: string;
  /** Always `TRAY_SIZE` slots; empty string means a consumed, unfilled slot. */
  keys: string[];
  puzzleId: string;
  seed: number;
  dir?: CrossDir;
  /** Tiles that do not fit on the 6x2 tray yet (hard puzzles with more than 12 cells). */
  bag: string[];
  /** Maps a filled cell to the tray slot the tile was taken from. */
  placed: Record<string, number>;
};

export const WORD_COUNTS: Record<CrossDiff, number> = { easy: 3, medium: 5, hard: 7 };

const DIFF_ALIASES: Record<string, CrossDiff> = {
  easy: 'easy',
  medium: 'medium',
  hard: 'hard',
  normal: 'medium',
  'ง่าย': 'easy',
  'ปานกลาง': 'medium',
  'ยาก': 'hard',
};

export function crossDiff(raw: unknown): CrossDiff {
  if (typeof raw !== 'string') return 'medium';
  const trimmed = raw.trim();
  return DIFF_ALIASES[trimmed] ?? DIFF_ALIASES[trimmed.toLowerCase()] ?? 'medium';
}

export function practiceDifficulty(level: number): CrossDiff {
  if (level <= 5) return 'easy';
  if (level <= 10) return 'medium';
  return 'hard';
}

export const CROSS_PUZZLES: CrossPuzzle[] = [
  {
    id: 'easy-star',
    difficulty: 'easy',
    rows: ['ดาว##', '##า##', '##งาม'],
    decoys: ['ส', 'ล'],
    words: [
      { num: 1, dir: 'across', row: 0, col: 0, answer: 'ดาว', clueTh: 'สิ่งที่เห็นเป็นจุดส่องแสงบนท้องฟ้ายามค่ำคืน', clueEn: 'A point of light in the night sky' },
      { num: 2, dir: 'down', row: 0, col: 2, answer: 'วาง', clueTh: 'เอาของลงพักไว้ เช่น “___ หนังสือบนโต๊ะ”', clueEn: 'To put something down, as in “___ the book on the table”' },
      { num: 3, dir: 'across', row: 2, col: 2, answer: 'งาม', clueTh: 'อีกคำหนึ่งที่หมายถึง “สวย”', clueEn: 'Another word for “beautiful”' },
    ],
  },
  {
    id: 'easy-plate',
    difficulty: 'easy',
    rows: ['จาน##', '##า##', '##มาด'],
    decoys: ['ว', 'ป'],
    words: [
      { num: 1, dir: 'across', row: 0, col: 0, answer: 'จาน', clueTh: 'ภาชนะใส่อาหารทรงกลม', clueEn: 'A round plate for food' },
      { num: 2, dir: 'down', row: 0, col: 2, answer: 'นาม', clueTh: 'ชื่อของคนหรือสิ่งของ', clueEn: 'A name' },
      { num: 3, dir: 'across', row: 2, col: 2, answer: 'มาด', clueTh: 'ท่าทางหรือบุคลิก เช่น มาดมั่น', clueEn: 'Manner or bearing' },
    ],
  },
  {
    id: 'medium-fish',
    difficulty: 'medium',
    rows: ['ป#ดาว', 'ลาบ#า', 'า#จาน'],
    decoys: ['ส', 'ง'],
    words: [
      { num: 1, dir: 'down', row: 0, col: 0, answer: 'ปลา', clueTh: 'สัตว์น้ำมีครีบและเกล็ด', clueEn: 'A fish' },
      { num: 2, dir: 'across', row: 0, col: 2, answer: 'ดาว', clueTh: 'สิ่งที่เห็นเป็นจุดส่องแสงบนท้องฟ้ายามค่ำคืน', clueEn: 'A point of light in the night sky' },
      { num: 3, dir: 'down', row: 0, col: 4, answer: 'วาน', clueTh: 'ขอให้คนอื่นช่วยทำ เช่น “___ ให้หน่อย”', clueEn: 'To ask someone to help, as in “___ ให้หน่อย”' },
      { num: 4, dir: 'across', row: 1, col: 0, answer: 'ลาบ', clueTh: 'อาหารอีสานจากเนื้อสับ', clueEn: 'A minced-meat Isan dish' },
      { num: 5, dir: 'across', row: 2, col: 2, answer: 'จาน', clueTh: 'ภาชนะใส่อาหารทรงกลม', clueEn: 'A round plate for food' },
    ],
  },
  {
    id: 'medium-bloom',
    difficulty: 'medium',
    rows: ['คาบ#ส', '##า#า', 'จาน#ว', 'า####', 'ก####'],
    decoys: [],
    words: [
      { num: 1, dir: 'across', row: 0, col: 0, answer: 'คาบ', clueTh: 'ช่วงเวลาเรียนหนึ่งช่วง', clueEn: 'A class period' },
      { num: 2, dir: 'down', row: 0, col: 2, answer: 'บาน', clueTh: 'ดอกไม้ที่แย้ม หรือเปิดกว้าง', clueEn: 'A flower in bloom, or to open wide' },
      { num: 3, dir: 'down', row: 0, col: 4, answer: 'สาว', clueTh: 'หญิงวัยรุ่น เช่น ลูก___', clueEn: 'A young woman, as in “ลูก___”' },
      { num: 4, dir: 'across', row: 2, col: 0, answer: 'จาน', clueTh: 'ภาชนะใส่อาหารทรงกลม', clueEn: 'A round plate for food' },
      { num: 5, dir: 'down', row: 2, col: 0, answer: 'จาก', clueTh: 'บอกที่มา เช่น “มา ___ บ้าน”', clueEn: 'From, as in “come ___ home”' },
    ],
  },
  {
    id: 'hard-market',
    difficulty: 'hard',
    rows: ['ดาว#ปล', '##า#ลา', 'จาน#าบ', '###มาด', 'สาว###'],
    decoys: [],
    words: [
      { num: 1, dir: 'across', row: 0, col: 0, answer: 'ดาว', clueTh: 'สิ่งที่เห็นเป็นจุดส่องแสงบนท้องฟ้ายามค่ำคืน', clueEn: 'A point of light in the night sky' },
      { num: 2, dir: 'down', row: 0, col: 2, answer: 'วาน', clueTh: 'ขอให้คนอื่นช่วยทำ เช่น “___ ให้หน่อย”', clueEn: 'To ask someone to help, as in “___ ให้หน่อย”' },
      { num: 3, dir: 'down', row: 0, col: 4, answer: 'ปลา', clueTh: 'สัตว์น้ำมีครีบและเกล็ด', clueEn: 'A fish' },
      { num: 4, dir: 'down', row: 0, col: 5, answer: 'ลาบ', clueTh: 'อาหารอีสานจากเนื้อสับ', clueEn: 'A minced-meat Isan dish' },
      { num: 5, dir: 'across', row: 2, col: 0, answer: 'จาน', clueTh: 'ภาชนะใส่อาหารทรงกลม', clueEn: 'A round plate for food' },
      { num: 6, dir: 'across', row: 3, col: 3, answer: 'มาด', clueTh: 'ท่าทางหรือบุคลิก เช่น มาดมั่น', clueEn: 'Manner or bearing' },
      { num: 7, dir: 'across', row: 4, col: 0, answer: 'สาว', clueTh: 'หญิงวัยรุ่น เช่น ลูก___', clueEn: 'A young woman, as in “ลูก___”' },
    ],
  },
  {
    id: 'hard-class',
    difficulty: 'hard',
    rows: ['สาว#ปล', '##า#ลา', 'จาน#าบ', '###มาด', 'คาบ###'],
    decoys: [],
    words: [
      { num: 1, dir: 'across', row: 0, col: 0, answer: 'สาว', clueTh: 'หญิงวัยรุ่น เช่น ลูก___', clueEn: 'A young woman, as in “ลูก___”' },
      { num: 2, dir: 'down', row: 0, col: 2, answer: 'วาน', clueTh: 'ขอให้คนอื่นช่วยทำ เช่น “___ ให้หน่อย”', clueEn: 'To ask someone to help, as in “___ ให้หน่อย”' },
      { num: 3, dir: 'down', row: 0, col: 4, answer: 'ปลา', clueTh: 'สัตว์น้ำมีครีบและเกล็ด', clueEn: 'A fish' },
      { num: 4, dir: 'down', row: 0, col: 5, answer: 'ลาบ', clueTh: 'อาหารอีสานจากเนื้อสับ', clueEn: 'A minced-meat Isan dish' },
      { num: 5, dir: 'across', row: 2, col: 0, answer: 'จาน', clueTh: 'ภาชนะใส่อาหารทรงกลม', clueEn: 'A round plate for food' },
      { num: 6, dir: 'across', row: 3, col: 3, answer: 'มาด', clueTh: 'ท่าทางหรือบุคลิก เช่น มาดมั่น', clueEn: 'Manner or bearing' },
      { num: 7, dir: 'across', row: 4, col: 0, answer: 'คาบ', clueTh: 'ช่วงเวลาเรียนหนึ่งช่วง', clueEn: 'A class period' },
    ],
  },
];

const CLASSIC = CROSS_PUZZLES[0];

export function cells(row: string): string[] {
  return Array.from(row);
}

export function cellId(row: number, col: number): string {
  return `${row},${col}`;
}

export function solutionOf(puzzle: CrossPuzzle): Record<string, string> {
  const out: Record<string, string> = {};
  puzzle.rows.forEach((row, r) => {
    cells(row).forEach((ch, c) => {
      if (ch !== '#') out[cellId(r, c)] = ch;
    });
  });
  return out;
}

export function cellNumbers(puzzle: CrossPuzzle): Record<string, number> {
  const out: Record<string, number> = {};
  for (const word of puzzle.words) out[cellId(word.row, word.col)] = word.num;
  return out;
}

export function wordCells(word: CrossWord): string[] {
  const letters = cells(word.answer);
  return letters.map((_, i) =>
    word.dir === 'across' ? cellId(word.row, word.col + i) : cellId(word.row + i, word.col),
  );
}

const DECOY_POOL = Array.from('กขคงจชดตนบปมยรลวสหอ');

export function cellLetters(puzzle: CrossPuzzle): string[] {
  const filled: string[] = [];
  puzzle.rows.forEach((row) => {
    cells(row).forEach((ch) => {
      if (ch !== '#') filled.push(ch);
    });
  });
  return filled;
}

/** One tile per unique grid cell, plus unused-letter distractors so the supply is at least `TRAY_SIZE`. */
export function letterBank(puzzle: CrossPuzzle): string[] {
  const filled = cellLetters(puzzle);
  if (filled.length >= TRAY_SIZE) return filled;
  const needed = new Set(filled);
  const decoys: string[] = [];
  for (const ch of [...puzzle.decoys, ...DECOY_POOL]) {
    if (needed.has(ch) || decoys.includes(ch)) continue;
    decoys.push(ch);
    if (filled.length + decoys.length >= TRAY_SIZE) break;
  }
  return [...filled, ...decoys];
}

export function supplyOf(state: Pick<CrossState, 'keys' | 'bag'>): string[] {
  return [...state.keys.filter((ch) => ch), ...(state.bag ?? [])];
}

function padTray(tiles: string[]): string[] {
  const keys = tiles.slice(0, TRAY_SIZE);
  while (keys.length < TRAY_SIZE) keys.push('');
  return keys;
}

function takeTile(keys: string[], bag: string[], letter: string): { keys: string[]; bag: string[]; slot: number } | null {
  const slot = keys.indexOf(letter);
  if (slot >= 0) {
    const nextKeys = keys.slice();
    const nextBag = bag.slice();
    nextKeys[slot] = nextBag.length ? nextBag.shift()! : '';
    return { keys: nextKeys, bag: nextBag, slot };
  }
  const fromBag = bag.indexOf(letter);
  if (fromBag < 0) return null;
  const nextBag = bag.slice();
  nextBag.splice(fromBag, 1);
  return { keys: keys.slice(), bag: nextBag, slot: -1 };
}

function returnTile(keys: string[], bag: string[], letter: string, slot: number): { keys: string[]; bag: string[] } {
  const nextKeys = keys.slice();
  const nextBag = bag.slice();
  if (slot >= 0 && slot < nextKeys.length && !nextKeys[slot]) {
    nextKeys[slot] = letter;
    return { keys: nextKeys, bag: nextBag };
  }
  const empty = nextKeys.findIndex((ch) => !ch);
  if (empty >= 0) {
    nextKeys[empty] = letter;
    return { keys: nextKeys, bag: nextBag };
  }
  nextBag.unshift(letter);
  return { keys: nextKeys, bag: nextBag };
}

export function clearCrossCell(state: CrossState, id = state.sel): CrossState {
  const letter = state.fill[id];
  if (!letter) return state;
  const slot = state.placed[id] ?? -1;
  const returned = returnTile(state.keys, state.bag ?? [], letter, slot);
  const fill = { ...state.fill };
  delete fill[id];
  const placed = { ...state.placed };
  delete placed[id];
  return { ...state, fill, keys: returned.keys, bag: returned.bag, placed };
}

export function answerOrder(puzzle: CrossPuzzle): string[] {
  return letterBank(puzzle);
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Seeded shuffle that is never identical to the answer order when a swap is possible. */
export function shuffleKeys(bank: string[], seed: number): string[] {
  const target = bank.join('\0');
  let out = shuffle(bank, mulberry32(seed));
  let n = 0;
  while (out.join('\0') === target && n < 32) {
    n += 1;
    out = shuffle(bank, mulberry32(seed + n));
  }
  if (out.join('\0') === target) {
    const i = out.findIndex((ch, idx) => idx > 0 && ch !== out[0]);
    if (i > 0) [out[0], out[i]] = [out[i], out[0]];
  }
  return out;
}

export function puzzlesFor(diff: CrossDiff): CrossPuzzle[] {
  return CROSS_PUZZLES.filter((item) => item.difficulty === diff);
}

export function pickPuzzle(diff: CrossDiff, seed: number): CrossPuzzle {
  const list = puzzlesFor(diff);
  return list[Math.abs(seed) % list.length] ?? CLASSIC;
}

export function puzzleById(id: string | undefined): CrossPuzzle {
  return CROSS_PUZZLES.find((item) => item.id === id) ?? CLASSIC;
}

export function puzzleOf(state: Pick<CrossState, 'puzzleId'> | string | undefined): CrossPuzzle {
  if (!state) return CLASSIC;
  return puzzleById(typeof state === 'string' ? state : state.puzzleId);
}

function firstCell(puzzle: CrossPuzzle): string {
  const start = cellId(puzzle.words[0]?.row ?? 0, puzzle.words[0]?.col ?? 0);
  return start;
}

/** Always returns an empty grid and a freshly shuffled tile bank. Ignores any previous fill. */
export function startCross(difficulty: unknown = 'easy', seed = 1): CrossState {
  const diff = crossDiff(difficulty);
  const puzzle = pickPuzzle(diff, seed);
  const shuffled = shuffleKeys(letterBank(puzzle), seed);
  return {
    fill: {},
    sel: firstCell(puzzle),
    keys: padTray(shuffled.slice(0, TRAY_SIZE)),
    bag: shuffled.slice(TRAY_SIZE),
    placed: {},
    puzzleId: puzzle.id,
    seed,
    dir: puzzle.words[0]?.dir,
  };
}

export function freshCross(): CrossState {
  return startCross('easy', 1);
}

export const CROSS_GRID = CLASSIC.rows;
export const CROSS_NUM = cellNumbers(CLASSIC);
export const CROSS_SOLUTION = solutionOf(CLASSIC);
export const CROSS_KEYS = letterBank(CLASSIC);

export function crossCorrect(fill: Record<string, string>, puzzle: CrossPuzzle = CLASSIC): boolean {
  return Object.entries(solutionOf(puzzle)).every(([key, letter]) => fill[key] === letter);
}

export function isWordSolved(fill: Record<string, string>, word: CrossWord): boolean {
  const letters = cells(word.answer);
  return wordCells(word).every((id, i) => fill[id] === letters[i]);
}

export function wordsAt(puzzle: CrossPuzzle, id: string): CrossWord[] {
  return puzzle.words.filter((word) => wordCells(word).includes(id));
}

export function activeWord(state: CrossState, puzzle: CrossPuzzle = puzzleOf(state)): CrossWord | undefined {
  const hits = wordsAt(puzzle, state.sel);
  if (!hits.length) return undefined;
  if (state.dir) return hits.find((word) => word.dir === state.dir) ?? hits[0];
  return hits.find((word) => word.dir === 'across') ?? hits[0];
}

export function pickCrossCell(state: CrossState, id: string, dir?: CrossDir): CrossState {
  const puzzle = puzzleOf(state);
  const hits = wordsAt(puzzle, id);
  const nextDir = dir ?? (hits.find((word) => word.dir === state.dir)?.dir) ?? hits[0]?.dir;
  return { ...state, sel: id, dir: nextDir };
}

export function applyLetter(state: CrossState, letter: string): CrossState {
  if (!letter) return clearCrossCell(state);
  const puzzle = puzzleOf(state);
  const sol = solutionOf(puzzle);
  if (!sol[state.sel]) return state;
  let base = state;
  if (state.fill[state.sel]) base = clearCrossCell(state);
  const taken = takeTile(base.keys, base.bag ?? [], letter);
  if (!taken) return state;
  const fill = { ...base.fill, [base.sel]: letter };
  const placed = { ...base.placed, [base.sel]: taken.slot };
  const word = activeWord({ ...base, fill }, puzzle);
  let sel = base.sel;
  if (word) {
    const list = wordCells(word);
    const at = list.indexOf(base.sel);
    if (at >= 0 && at < list.length - 1) sel = list[at + 1];
  }
  return { ...base, fill, sel, keys: taken.keys, bag: taken.bag, placed };
}

function firstOpenCell(state: CrossState, puzzle: CrossPuzzle): string | undefined {
  const sol = solutionOf(puzzle);
  const fromWord = activeWord(state, puzzle);
  const order = fromWord
    ? [...wordCells(fromWord), ...Object.keys(sol).filter((id) => !wordCells(fromWord).includes(id))]
    : Object.keys(sol);
  return order.find((id) => state.fill[id] !== sol[id]);
}

export function hintSelect(state: CrossState): CrossState {
  const puzzle = puzzleOf(state);
  const id = firstOpenCell(state, puzzle);
  return id ? pickCrossCell(state, id) : state;
}

export function hintFill(state: CrossState): CrossState {
  const puzzle = puzzleOf(state);
  const sol = solutionOf(puzzle);
  const id = firstOpenCell(state, puzzle);
  if (!id) return state;
  const letter = sol[id];
  let base = pickCrossCell(state, id);
  const available = supplyOf(base).includes(letter);
  if (!available) {
    const steal = Object.keys(base.fill).find((cell) => base.fill[cell] === letter && sol[cell] !== letter);
    if (!steal) return state;
    base = pickCrossCell(clearCrossCell(base, steal), id);
  }
  return applyLetter(base, letter);
}

export function cloneCross(state: CrossState): CrossState {
  return {
    fill: { ...state.fill },
    sel: state.sel,
    keys: [...state.keys],
    bag: [...(state.bag ?? [])],
    placed: { ...state.placed },
    puzzleId: state.puzzleId,
    seed: state.seed,
    dir: state.dir,
  };
}

export function isEmptyGrid(state: Pick<CrossState, 'fill'>): boolean {
  return Object.values(state.fill).every((letter) => !letter);
}

/** True when every word sits on the grid and shared cells use the same letter. */
export function intersectionsValid(puzzle: CrossPuzzle): boolean {
  const sol = solutionOf(puzzle);
  if (puzzle.words.length !== WORD_COUNTS[puzzle.difficulty]) return false;
  const seen: Record<string, string> = {};
  for (const word of puzzle.words) {
    const letters = cells(word.answer);
    const ids = wordCells(word);
    if (letters.length !== ids.length || letters.length < 2) return false;
    for (let i = 0; i < letters.length; i += 1) {
      const id = ids[i];
      if (sol[id] !== letters[i]) return false;
      if (seen[id] && seen[id] !== letters[i]) return false;
      seen[id] = letters[i];
    }
  }
  return true;
}
