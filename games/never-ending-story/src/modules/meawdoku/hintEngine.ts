/**
 * Human-logic hints for Meawdoku. Rules run from the easiest to the hardest and never guess.
 * A board is accepted only when repeating these steps, from an empty grid, places every cat.
 */
import { colOf, rowOf } from './engine.ts';
import { assignRegionColors } from './regionColors.ts';

/** Names of the cushion palette slots --mwd-c0..c9 (theme module), in slot order. */
export const COLOR_NAMES = [
  { th: 'ชมพู', en: 'pink' },
  { th: 'ลาเต้', en: 'latte' },
  { th: 'เหลือง', en: 'butter' },
  { th: 'เขียว', en: 'leaf green' },
  { th: 'ฟ้า', en: 'sky' },
  { th: 'ม่วง', en: 'orchid' },
  { th: 'ส้มอิฐ', en: 'terracotta' },
  { th: 'เขียวน้ำทะเล', en: 'teal' },
  { th: 'น้ำเงินคราม', en: 'indigo' },
  { th: 'เทาหิน', en: 'stone grey' },
] as const;

const LETTERS = ['A', 'B', 'C', 'D'] as const;

export type HintAction = 'place_cat' | 'mark_x' | 'clear_x';
export type RuleId =
  | 'mistake_recovery'
  | 'eliminate_around_cat'
  | 'naked_single_region'
  | 'naked_single_row'
  | 'naked_single_col'
  | 'region_locked_row'
  | 'region_locked_col'
  | 'row_locked_region'
  | 'col_locked_region'
  | 'adjacency_blocks_unit'
  | 'k_regions_fill_k_rows'
  | 'k_regions_fill_k_cols'
  | 'k_rows_fill_k_regions'
  | 'k_cols_fill_k_regions'
  | 'k_rows_fill_k_cols'
  | 'k_cols_fill_k_rows'
  | 'adjacent_pair_domination'
  | 'one_step_contradiction';

export type RegionHighlight = { regionId: number; label?: 'A' | 'B' | 'C' | 'D'; colorNameTh: string; colorNameEn: string };
export type HintBadge = { r: number; c: number; text: string; kind: 'area' | 'line' };

export type HintStep = {
  ruleId: RuleId;
  tier: 1 | 2 | 3 | 4;
  action: HintAction;
  kind: 'cat' | 'x';
  cell: number;
  cells: number[];
  targetCells: number[];
  highlightRegions: RegionHighlight[];
  highlightRows: number[];
  highlightCols: number[];
  badges: HintBadge[];
  titleTh: string;
  titleEn: string;
  messageTh: string;
  messageEn: string;
};

type Board = { n: number; reg: Uint8Array; on: Uint8Array; cat: Int8Array };

/** Palette slot painted on each region id for the hint being built (neighbour-aware colours). */
let painted: readonly number[] | null = null;
const colorOf = (id: number) => COLOR_NAMES[(painted?.[id] ?? id) % COLOR_NAMES.length];

function load(n: number, regions: ArrayLike<number>, marks: ArrayLike<number>): Board {
  const reg = Uint8Array.from(regions);
  const on = new Uint8Array(n * n);
  const cat = new Int8Array(n).fill(-1);
  for (let i = 0; i < n * n; i++) {
    if (marks[i] === 2) cat[rowOf(n, i)] = colOf(n, i);
    else if (marks[i] !== 1) on[i] = 1;
  }
  return { n, reg, on, cat };
}

function clone(b: Board): Board {
  return { n: b.n, reg: b.reg, on: b.on.slice(), cat: b.cat.slice() };
}

const regionDone = (b: Board, rg: number): boolean => {
  for (let r = 0; r < b.n; r++) if (b.cat[r] >= 0 && b.reg[r * b.n + b.cat[r]] === rg) return true;
  return false;
};
const colDone = (b: Board, c: number): boolean => {
  for (let r = 0; r < b.n; r++) if (b.cat[r] === c) return true;
  return false;
};

function listRow(b: Board, r: number): number[] {
  const out: number[] = [];
  for (let c = 0; c < b.n; c++) if (b.on[r * b.n + c]) out.push(r * b.n + c);
  return out;
}
function listCol(b: Board, c: number): number[] {
  const out: number[] = [];
  for (let r = 0; r < b.n; r++) if (b.on[r * b.n + c]) out.push(r * b.n + c);
  return out;
}
function listReg(b: Board, rg: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < b.n * b.n; i++) if (b.reg[i] === rg && b.on[i]) out.push(i);
  return out;
}

function emptyUnit(b: Board): boolean {
  const n = b.n;
  for (let r = 0; r < n; r++) if (b.cat[r] < 0 && listRow(b, r).length === 0) return true;
  for (let c = 0; c < n; c++) if (!colDone(b, c) && listCol(b, c).length === 0) return true;
  for (let rg = 0; rg < n; rg++) if (!regionDone(b, rg) && listReg(b, rg).length === 0) return true;
  return false;
}

function zoneOff(b: Board, cell: number): void {
  const n = b.n;
  const r = rowOf(n, cell);
  const c = colOf(n, cell);
  const rg = b.reg[cell];
  for (let i = 0; i < n * n; i++) {
    if (!b.on[i]) continue;
    const rr = rowOf(n, i);
    const cc = colOf(n, i);
    if (rr === r || cc === c || b.reg[i] === rg || (Math.abs(rr - r) <= 1 && Math.abs(cc - c) <= 1)) b.on[i] = 0;
  }
}

function place(b: Board, cell: number): boolean {
  const n = b.n;
  const r = rowOf(n, cell);
  const c = colOf(n, cell);
  if (b.cat[r] >= 0) return b.cat[r] === c;
  if (!b.on[cell]) return false;
  for (let rr = 0; rr < n; rr++) {
    if (b.cat[rr] < 0) continue;
    const dc = Math.abs(b.cat[rr] - c);
    const dr = Math.abs(rr - r);
    if (b.cat[rr] === c || (dr <= 1 && dc <= 1) || b.reg[rr * n + b.cat[rr]] === b.reg[cell]) return false;
  }
  b.cat[r] = c;
  b.on[cell] = 0;
  zoneOff(b, cell);
  return !emptyUnit(b);
}

function combos(list: number[], k: number): number[][] {
  const out: number[][] = [];
  const acc: number[] = [];
  const rec = (start: number): void => {
    if (acc.length === k) { out.push(acc.slice()); return; }
    for (let i = start; i <= list.length - (k - acc.length); i++) {
      acc.push(list[i]);
      rec(i + 1);
      acc.pop();
    }
  };
  if (k > 0 && k <= list.length) rec(0);
  return out;
}

function step(partial: Omit<HintStep, 'kind' | 'cell' | 'cells'> & { targetCells: number[] }): HintStep {
  const cell = partial.targetCells[0] ?? 0;
  return { ...partial, kind: partial.action === 'place_cat' ? 'cat' : 'x', cell, cells: partial.targetCells };
}

function regionHighlight(id: number, label?: 'A' | 'B' | 'C' | 'D'): RegionHighlight {
  const color = colorOf(id);
  return { regionId: id, label, colorNameTh: color.th, colorNameEn: color.en };
}

function mistake(n: number, regions: ArrayLike<number>, marks: ArrayLike<number>, solution: ArrayLike<number>): HintStep | null {
  const b = load(n, regions, marks);
  const forced = new Uint8Array(n * n);
  for (let r = 0; r < n; r++) if (b.cat[r] >= 0 && b.cat[r] === solution[r]) {
    const cell = r * n + b.cat[r];
    const rg = b.reg[cell];
    for (let i = 0; i < n * n; i++) {
      const rr = rowOf(n, i);
      const cc = colOf(n, i);
      if (rr === r || cc === b.cat[r] || b.reg[i] === rg || (Math.abs(rr - r) <= 1 && Math.abs(cc - b.cat[r]) <= 1)) forced[i] = 1;
    }
  }
  const bad: number[] = [];
  for (let r = 0; r < n; r++) {
    const i = r * n + solution[r];
    if (marks[i] === 1) bad.push(i);
  }
  const consider = (cells: number[]) => {
    if (cells.some((i) => b.on[i])) return;
    for (const i of cells) if (marks[i] === 1 && !forced[i] && !bad.includes(i)) bad.push(i);
  };
  for (let r = 0; r < n; r++) if (b.cat[r] < 0) consider([...Array(n).keys()].map((c) => r * n + c));
  for (let c = 0; c < n; c++) if (!colDone(b, c)) consider([...Array(n).keys()].map((r) => r * n + c));
  for (let rg = 0; rg < n; rg++) if (!regionDone(b, rg)) {
    const cells: number[] = [];
    for (let i = 0; i < n * n; i++) if (b.reg[i] === rg) cells.push(i);
    consider(cells);
  }
  if (!bad.length) return null;
  return step({
    ruleId: 'mistake_recovery', tier: 1, action: 'clear_x', targetCells: bad,
    highlightRegions: [], highlightRows: [], highlightCols: [], badges: [],
    titleTh: 'ลบ X ที่ขวางทาง', titleEn: 'Clear the X that blocks the cat',
    messageTh: 'มี X อยู่บนช่องที่แมวยังวางได้ ลบ X เหล่านี้ก่อน แล้วค่อยเดินต่อ',
    messageEn: 'An X is covering a cell the cat can still use. Clear those marks, then continue.',
  });
}

function eliminateAround(b: Board): HintStep | null {
  const n = b.n;
  const cells: number[] = [];
  for (let r = 0; r < n; r++) {
    if (b.cat[r] < 0) continue;
    const cell = r * n + b.cat[r];
    const rg = b.reg[cell];
    for (let i = 0; i < n * n; i++) {
      if (!b.on[i] || cells.includes(i)) continue;
      const rr = rowOf(n, i);
      const cc = colOf(n, i);
      if (rr === r || cc === b.cat[r] || b.reg[i] === rg || (Math.abs(rr - r) <= 1 && Math.abs(cc - b.cat[r]) <= 1)) cells.push(i);
    }
  }
  if (!cells.length) return null;
  return step({
    ruleId: 'eliminate_around_cat', tier: 1, action: 'mark_x', targetCells: cells,
    highlightRegions: [], highlightRows: [], highlightCols: [], badges: [],
    titleTh: 'รอบแมวต้องว่าง', titleEn: 'Clear around the cat',
    messageTh: 'แมวที่วางแล้วกันทั้งแถว คอลัมน์ เบาะ และช่องแปดช่องรอบตัว กา X ช่องที่เหลือได้เลย',
    messageEn: 'A placed cat clears its row, column, cushion and the eight neighbours. Mark the rest with X.',
  });
}

function singles(b: Board): HintStep | null {
  const n = b.n;
  for (let rg = 0; rg < n; rg++) {
    if (regionDone(b, rg)) continue;
    const cells = listReg(b, rg);
    if (cells.length !== 1) continue;
    const color = colorOf(rg);
    return step({
      ruleId: 'naked_single_region', tier: 1, action: 'place_cat', targetCells: cells,
      highlightRegions: [regionHighlight(rg)], highlightRows: [], highlightCols: [], badges: [],
      titleTh: 'เบาะเหลือช่องเดียว', titleEn: 'One cell left in the cushion',
      messageTh: `เบาะสี${color.th}เหลือช่องเดียว วางแมวที่นี่`,
      messageEn: `The ${color.en} cushion has only one cell left. Place the cat here.`,
    });
  }
  for (let r = 0; r < n; r++) {
    if (b.cat[r] >= 0) continue;
    const cells = listRow(b, r);
    if (cells.length !== 1) continue;
    return step({
      ruleId: 'naked_single_row', tier: 1, action: 'place_cat', targetCells: cells,
      highlightRegions: [], highlightRows: [r + 1], highlightCols: [], badges: [],
      titleTh: 'แถวเหลือช่องเดียว', titleEn: 'One cell left in the row',
      messageTh: `แถว ${r + 1} เหลือช่องเดียว วางแมวที่นี่`,
      messageEn: `Row ${r + 1} has only one cell left. Place the cat here.`,
    });
  }
  for (let c = 0; c < n; c++) {
    if (colDone(b, c)) continue;
    const cells = listCol(b, c);
    if (cells.length !== 1) continue;
    return step({
      ruleId: 'naked_single_col', tier: 1, action: 'place_cat', targetCells: cells,
      highlightRegions: [], highlightRows: [], highlightCols: [c + 1], badges: [],
      titleTh: 'คอลัมน์เหลือช่องเดียว', titleEn: 'One cell left in the column',
      messageTh: `คอลัมน์ ${c + 1} เหลือช่องเดียว วางแมวที่นี่`,
      messageEn: `Column ${c + 1} has only one cell left. Place the cat here.`,
    });
  }
  return null;
}

function locks(b: Board): HintStep | null {
  const n = b.n;
  for (let rg = 0; rg < n; rg++) {
    if (regionDone(b, rg)) continue;
    const cells = listReg(b, rg);
    if (cells.length < 2) continue;
    const rows = new Set(cells.map((i) => rowOf(n, i)));
    const cols = new Set(cells.map((i) => colOf(n, i)));
    if (rows.size === 1) {
      const row = [...rows][0];
      const elim = listRow(b, row).filter((i) => b.reg[i] !== rg);
      if (elim.length) {
        const color = colorOf(rg);
        return step({
          ruleId: 'region_locked_row', tier: 2, action: 'mark_x', targetCells: elim,
          highlightRegions: [regionHighlight(rg)], highlightRows: [row + 1], highlightCols: [], badges: [],
          titleTh: 'เบาะกินทั้งแถว', titleEn: 'Cushion locked to one row',
          messageTh: `เบาะสี${color.th}เหลือที่ในแถว ${row + 1} แถวเดียว นอกเบาะนี้กา X ได้`,
          messageEn: `The ${color.en} cushion only fits in row ${row + 1}. Mark X on the other cells of that row.`,
        });
      }
    }
    if (cols.size === 1) {
      const col = [...cols][0];
      const elim = listCol(b, col).filter((i) => b.reg[i] !== rg);
      if (elim.length) {
        const color = colorOf(rg);
        return step({
          ruleId: 'region_locked_col', tier: 2, action: 'mark_x', targetCells: elim,
          highlightRegions: [regionHighlight(rg)], highlightRows: [], highlightCols: [col + 1], badges: [],
          titleTh: 'เบาะกินทั้งคอลัมน์', titleEn: 'Cushion locked to one column',
          messageTh: `เบาะสี${color.th}เหลือที่ในคอลัมน์ ${col + 1} คอลัมน์เดียว นอกเบาะนี้กา X ได้`,
          messageEn: `The ${color.en} cushion only fits in column ${col + 1}. Mark X on the other cells of that column.`,
        });
      }
    }
  }
  for (let r = 0; r < n; r++) {
    if (b.cat[r] >= 0) continue;
    const cells = listRow(b, r);
    const regs = new Set(cells.map((i) => b.reg[i]));
    if (regs.size !== 1 || !cells.length) continue;
    const rg = [...regs][0];
    const elim = listReg(b, rg).filter((i) => rowOf(n, i) !== r);
    if (!elim.length) continue;
    const color = colorOf(rg);
    return step({
      ruleId: 'row_locked_region', tier: 2, action: 'mark_x', targetCells: elim,
      highlightRegions: [regionHighlight(rg)], highlightRows: [r + 1], highlightCols: [], badges: [],
      titleTh: 'แถวอยู่ในเบาะเดียว', titleEn: 'Row locked to one cushion',
      messageTh: `แถว ${r + 1} เหลือที่ในเบาะสี${color.th}เบาะเดียว นอกแถวนี้กา X ในเบาะนั้นได้`,
      messageEn: `Row ${r + 1} only fits in the ${color.en} cushion. Mark X on the rest of that cushion.`,
    });
  }
  for (let c = 0; c < n; c++) {
    if (colDone(b, c)) continue;
    const cells = listCol(b, c);
    const regs = new Set(cells.map((i) => b.reg[i]));
    if (regs.size !== 1 || !cells.length) continue;
    const rg = [...regs][0];
    const elim = listReg(b, rg).filter((i) => colOf(n, i) !== c);
    if (!elim.length) continue;
    const color = colorOf(rg);
    return step({
      ruleId: 'col_locked_region', tier: 2, action: 'mark_x', targetCells: elim,
      highlightRegions: [regionHighlight(rg)], highlightRows: [], highlightCols: [c + 1], badges: [],
      titleTh: 'คอลัมน์อยู่ในเบาะเดียว', titleEn: 'Column locked to one cushion',
      messageTh: `คอลัมน์ ${c + 1} เหลือที่ในเบาะสี${color.th}เบาะเดียว นอกคอลัมน์นี้กา X ในเบาะนั้นได้`,
      messageEn: `Column ${c + 1} only fits in the ${color.en} cushion. Mark X on the rest of that cushion.`,
    });
  }
  return null;
}

function blocks(b: Board, cell: number): Uint8Array {
  const n = b.n;
  const hit = new Uint8Array(n * n);
  const r = rowOf(n, cell);
  const c = colOf(n, cell);
  const rg = b.reg[cell];
  for (let i = 0; i < n * n; i++) {
    if (i === cell) continue;
    const rr = rowOf(n, i);
    const cc = colOf(n, i);
    if (rr === r || cc === c || b.reg[i] === rg || (Math.abs(rr - r) <= 1 && Math.abs(cc - c) <= 1)) hit[i] = 1;
  }
  return hit;
}

function adjacency(b: Board, minSize: number, maxSize: number, ruleId: RuleId, tier: 2 | 3): HintStep | null {
  const n = b.n;
  const units: { cells: number[]; nameTh: string; nameEn: string; regionId?: number }[] = [];
  for (let rg = 0; rg < n; rg++) if (!regionDone(b, rg)) {
    const cells = listReg(b, rg);
    if (cells.length >= minSize && cells.length <= maxSize) {
      const color = colorOf(rg);
      units.push({ cells, nameTh: `เบาะสี${color.th}`, nameEn: `${color.en} cushion`, regionId: rg });
    }
  }
  for (let r = 0; r < n; r++) if (b.cat[r] < 0) {
    const cells = listRow(b, r);
    if (cells.length >= minSize && cells.length <= maxSize) units.push({ cells, nameTh: `แถว ${r + 1}`, nameEn: `row ${r + 1}` });
  }
  for (let c = 0; c < n; c++) if (!colDone(b, c)) {
    const cells = listCol(b, c);
    if (cells.length >= minSize && cells.length <= maxSize) units.push({ cells, nameTh: `คอลัมน์ ${c + 1}`, nameEn: `column ${c + 1}` });
  }
  for (let i = 0; i < n * n; i++) {
    if (!b.on[i]) continue;
    const hit = blocks(b, i);
    for (const unit of units) {
      if (unit.cells.includes(i)) continue;
      if (!unit.cells.every((cell) => hit[cell])) continue;
      const color = unit.regionId != null ? colorOf(unit.regionId) : null;
      return step({
        ruleId, tier, action: 'mark_x', targetCells: [i],
        highlightRegions: unit.regionId != null ? [regionHighlight(unit.regionId)] : [],
        highlightRows: [], highlightCols: [], badges: [],
        titleTh: 'ช่องนี้กันที่วางหมด', titleEn: 'This cell blocks a whole group',
        messageTh: color
          ? `ถ้าวางแมวช่องนี้ เบาะสี${color.th}จะไม่เหลือที่วาง — กา X ช่องนี้`
          : `ถ้าวางแมวช่องนี้ ${unit.nameTh}จะไม่เหลือที่วาง — กา X ช่องนี้`,
        messageEn: color
          ? `Placing here leaves no spot in the ${color.en} cushion. Rule it out.`
          : `Placing here leaves no spot in ${unit.nameEn}. Rule it out.`,
      });
    }
  }
  return null;
}

function subsetRegions(b: Board): HintStep | null {
  const n = b.n;
  const open: number[] = [];
  const rowsOf: number[][] = [];
  const colsOf: number[][] = [];
  for (let rg = 0; rg < n; rg++) {
    if (regionDone(b, rg)) continue;
    const cells = listReg(b, rg);
    if (!cells.length) continue;
    open.push(rg);
    rowsOf[rg] = [...new Set(cells.map((i) => rowOf(n, i)))];
    colsOf[rg] = [...new Set(cells.map((i) => colOf(n, i)))];
  }
  for (let k = 2; k <= Math.min(4, open.length); k++) {
    for (const group of combos(open, k)) {
      const rows = new Set<number>();
      const cols = new Set<number>();
      for (const rg of group) {
        for (const r of rowsOf[rg]) rows.add(r);
        for (const c of colsOf[rg]) cols.add(c);
      }
      const inGroup = new Set(group);
      if (rows.size === k) {
        const elim: number[] = [];
        for (const r of rows) for (const i of listRow(b, r)) if (!inGroup.has(b.reg[i])) elim.push(i);
        if (elim.length) return regionFill(b, 'k_regions_fill_k_rows', group, [...rows], elim, 'row');
      }
      if (cols.size === k) {
        const elim: number[] = [];
        for (const c of cols) for (const i of listCol(b, c)) if (!inGroup.has(b.reg[i])) elim.push(i);
        if (elim.length) return regionFill(b, 'k_regions_fill_k_cols', group, [...cols], elim, 'col');
      }
    }
  }
  return null;
}

function regionFill(b: Board, ruleId: 'k_regions_fill_k_rows' | 'k_regions_fill_k_cols', group: number[], lines: number[], elim: number[], axis: 'row' | 'col'): HintStep {
  const labels = group.map((id, i) => regionHighlight(id, LETTERS[i] ?? 'D'));
  const badges: HintBadge[] = [];
  for (let i = 0; i < group.length; i++) {
    const cells = listReg(b, group[i]);
    if (cells[0] != null) badges.push({ r: rowOf(b.n, cells[0]), c: colOf(b.n, cells[0]), text: LETTERS[i] ?? 'D', kind: 'area' });
  }
  for (const line of lines) badges.push({ r: axis === 'row' ? line : 0, c: axis === 'col' ? line : 0, text: String(line + 1), kind: 'line' });
  const names = labels.map((h) => h.label).join(' ');
  const nums = lines.map((n) => n + 1).join(' ');
  const thLine = axis === 'row' ? 'แถว' : 'คอลัมน์';
  const enLine = axis === 'row' ? 'rows' : 'columns';
  return step({
    ruleId, tier: 3, action: 'mark_x', targetCells: elim,
    highlightRegions: labels,
    highlightRows: axis === 'row' ? lines.map((n) => n + 1) : [],
    highlightCols: axis === 'col' ? lines.map((n) => n + 1) : [],
    badges,
    titleTh: 'เบาะครองเส้นพอดี', titleEn: 'Cushions fill these lines',
    messageTh: `แมวจากเบาะ ${names} ครอง${thLine} ${nums} พอดี ${thLine}ละตัว ดังนั้นใน${thLine}เหล่านี้ กา X ช่องที่อยู่นอกเบาะเหล่านี้ได้เลย`,
    messageEn: `The cats from areas ${names} fill ${enLine} ${nums}, one per line. Mark X in those ${enLine} outside these areas.`,
  });
}

function lineFill(b: Board): HintStep | null {
  const n = b.n;
  const rows = [...Array(n).keys()].filter((r) => b.cat[r] < 0);
  for (let k = 2; k <= Math.min(4, rows.length); k++) {
    for (const group of combos(rows, k)) {
      const cols = new Set<number>();
      const regs = new Set<number>();
      for (const r of group) for (const i of listRow(b, r)) { cols.add(colOf(n, i)); regs.add(b.reg[i]); }
      if (cols.size === k) {
        const elim: number[] = [];
        for (let r = 0; r < n; r++) if (!group.includes(r)) for (const c of cols) if (b.on[r * n + c]) elim.push(r * n + c);
        if (elim.length) return lineStep(b, 'k_rows_fill_k_cols', group.map((r) => r + 1), [...cols].map((c) => c + 1), elim, 'col');
      }
      if (regs.size === k) {
        const elim: number[] = [];
        for (const rg of regs) for (const i of listReg(b, rg)) if (!group.includes(rowOf(n, i))) elim.push(i);
        if (elim.length) return lineStep(b, 'k_rows_fill_k_regions', group.map((r) => r + 1), [...regs], elim, 'region');
      }
    }
  }
  const cols = [...Array(n).keys()].filter((c) => !colDone(b, c));
  for (let k = 2; k <= Math.min(4, cols.length); k++) {
    for (const group of combos(cols, k)) {
      const rs = new Set<number>();
      const regs = new Set<number>();
      for (const c of group) for (const i of listCol(b, c)) { rs.add(rowOf(n, i)); regs.add(b.reg[i]); }
      if (rs.size === k) {
        const elim: number[] = [];
        for (let c = 0; c < n; c++) if (!group.includes(c)) for (const r of rs) if (b.on[r * n + c]) elim.push(r * n + c);
        if (elim.length) return lineStep(b, 'k_cols_fill_k_rows', group.map((c) => c + 1), [...rs].map((r) => r + 1), elim, 'row');
      }
      if (regs.size === k) {
        const elim: number[] = [];
        for (const rg of regs) for (const i of listReg(b, rg)) if (!group.includes(colOf(n, i))) elim.push(i);
        if (elim.length) return lineStep(b, 'k_cols_fill_k_regions', group.map((c) => c + 1), [...regs], elim, 'region');
      }
    }
  }
  return null;
}

function lineStep(b: Board, ruleId: RuleId, from: number[], onto: number[], elim: number[], ontoKind: 'row' | 'col' | 'region'): HintStep {
  const regions = ontoKind === 'region' ? onto.map((id, i) => regionHighlight(id, LETTERS[i] ?? 'D')) : [];
  const badges: HintBadge[] = from.slice(0, 4).map((n, i) => ({ r: 0, c: i, text: String(n), kind: 'line' as const }));
  return step({
    ruleId, tier: 3, action: 'mark_x', targetCells: elim,
    highlightRegions: regions,
    highlightRows: ontoKind === 'row' ? onto : [],
    highlightCols: ontoKind === 'col' ? onto : [],
    badges,
    titleTh: 'เส้นครองพื้นที่พอดี', titleEn: 'These lines fill a group',
    messageTh: `เส้น ${from.join(' ')} ครองพื้นที่ ${onto.join(' ')} พอดี นอกกลุ่มนี้กา X ได้`,
    messageEn: `Lines ${from.join(' ')} fill exactly ${onto.join(' ')}. Mark X outside that group.`,
  });
}

function propagate(b: Board): 'ok' | 'bad' | 'stuck' {
  for (let g = 0; g < b.n * b.n * 4; g++) {
    if (emptyUnit(b)) return 'bad';
    if ([...Array(b.n).keys()].every((r) => b.cat[r] >= 0)) return 'ok';
    const single = singles(b);
    if (single) {
      if (!place(b, single.cell)) return 'bad';
      continue;
    }
    const elim = locks(b);
    if (!elim) return 'stuck';
    for (const i of elim.targetCells) b.on[i] = 0;
    if (emptyUnit(b)) return 'bad';
  }
  return emptyUnit(b) ? 'bad' : 'stuck';
}

function contradiction(b: Board): HintStep | null {
  const n = b.n;
  const cells: number[] = [];
  for (let i = 0; i < n * n; i++) if (b.on[i]) cells.push(i);
  cells.sort((a, c) => listRow(b, rowOf(n, a)).length - listRow(b, rowOf(n, c)).length);
  for (const cell of cells) {
    if (listRow(b, rowOf(n, cell)).length > 4 && listReg(b, b.reg[cell]).length > 4) continue;
    const t = clone(b);
    if (!place(t, cell) || propagate(t) === 'bad') {
      const rg = b.reg[cell];
      const color = colorOf(rg);
      return step({
        ruleId: 'one_step_contradiction', tier: 4, action: 'mark_x', targetCells: [cell],
        highlightRegions: [regionHighlight(rg)], highlightRows: [rowOf(n, cell) + 1], highlightCols: [colOf(n, cell) + 1], badges: [],
        titleTh: 'วางแล้วทางตัน', titleEn: 'This placement dies at once',
        messageTh: `ถ้าวางแมวช่องนี้ จะมีแถว คอลัมน์ หรือเบาะสี${color.th}ที่ไม่เหลือที่ กา X ช่องนี้`,
        messageEn: `Placing here leaves a row, a column, or the ${color.en} cushion with nowhere to go. Rule it out.`,
      });
    }
  }
  return null;
}

/** Next hint for the current marks. `solution` lets a wrong X be cleared before any new deduction. */
export function findHint(input: { n: number; regions: ArrayLike<number>; marks: ArrayLike<number>; solution?: ArrayLike<number> | null }): HintStep | null {
  const { n, regions, marks } = input;
  painted = assignRegionColors(regions, n);
  if (input.solution) {
    const fix = mistake(n, regions, marks, input.solution);
    if (fix) return fix;
  }
  const b = load(n, regions, marks);
  if ([...Array(n).keys()].every((r) => b.cat[r] >= 0)) return null;
  return eliminateAround(b)
    ?? singles(b)
    ?? locks(b)
    ?? adjacency(b, 4, n * n, 'adjacency_blocks_unit', 2)
    ?? subsetRegions(b)
    ?? lineFill(b)
    ?? adjacency(b, 2, 3, 'adjacent_pair_domination', 3)
    ?? contradiction(b);
}

/** Apply the hint engine from an empty board until every solution cat is placed, or stop when a step is missing. */
export function solveByHints(n: number, regions: ArrayLike<number>, solution: ArrayLike<number>): { solved: boolean; rules: RuleId[] } {
  const marks = new Array<number>(n * n).fill(0);
  const rules: RuleId[] = [];
  for (let guard = 0; guard < n * n * 8; guard++) {
    let placed = 0;
    for (let r = 0; r < n; r++) if (marks[r * n + solution[r]] === 2) placed++;
    if (placed === n) return { solved: true, rules };
    const hint = findHint({ n, regions, marks });
    if (!hint) return { solved: false, rules };
    rules.push(hint.ruleId);
    if (hint.action === 'place_cat') {
      const cell = hint.targetCells[0];
      if (solution[rowOf(n, cell)] !== colOf(n, cell)) return { solved: false, rules };
      marks[cell] = 2;
    } else if (hint.action === 'mark_x') {
      for (const cell of hint.targetCells) {
        if (marks[cell] === 2 || solution[rowOf(n, cell)] === colOf(n, cell)) return { solved: false, rules };
        marks[cell] = 1;
      }
    } else return { solved: false, rules };
  }
  return { solved: false, rules };
}
