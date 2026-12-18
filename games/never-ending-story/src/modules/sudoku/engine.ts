/**
 * Sudoku rules as data (module sudoku, GDP GAME-0011 section 11): a variant is a grid size, its symbols, the "all different"
 * units (rows, columns, boxes, and any extra unit a later variant adds) and the regions drawn with thick borders.
 * The solver, the grader and the board view read only this, so nothing is tied to 3x3 boxes. Pure TS, no UI.
 */

export type Unit = { kind: string; cells: readonly number[] };
export type Variant = {
  id: string;
  /** Symbols per unit; the grid is size x size. */
  size: number;
  /** What the keypad and board show for 1..size. */
  symbols: readonly string[];
  /** Every unit must hold each value once. */
  units: readonly Unit[];
  /** Regions drawn with thick borders (boxes in classic). */
  regions: readonly (readonly number[])[];
};
/** 0 = empty, 1..size = a value. Row-major, size*size cells. */
export type Grid = number[];

export function boxVariant(o: { id: string; size: number; boxW: number; boxH: number; symbols?: readonly string[] }): Variant {
  const { size: n, boxW, boxH } = o;
  if (boxW * boxH !== n) throw new Error('box ' + boxW + 'x' + boxH + ' does not fit size ' + n);
  const units: Unit[] = [];
  const range = [...Array(n).keys()];
  for (const r of range) units.push({ kind: 'row', cells: range.map((c) => r * n + c) });
  for (const c of range) units.push({ kind: 'col', cells: range.map((r) => r * n + c) });
  const regions: number[][] = [];
  for (let br = 0; br < n; br += boxH) for (let bc = 0; bc < n; bc += boxW) {
    const cells: number[] = [];
    for (let r = br; r < br + boxH; r++) for (let c = bc; c < bc + boxW; c++) cells.push(r * n + c);
    regions.push(cells);
    units.push({ kind: 'box', cells });
  }
  return { id: o.id, size: n, symbols: o.symbols ?? range.map((i) => String(i + 1)), units, regions };
}

/** The original 9x9 with 3x3 boxes and the digits 1-9. */
export const CLASSIC: Variant = boxVariant({ id: 'classic', size: 9, boxW: 3, boxH: 3 });

const peerCache = new WeakMap<Variant, number[][]>();
const unitCache = new WeakMap<Variant, number[][]>();

/** Cells that share a unit with each cell (sorted, without the cell itself). */
export function peersOf(v: Variant): number[][] {
  let p = peerCache.get(v);
  if (!p) {
    const sets = Array.from({ length: v.size * v.size }, () => new Set<number>());
    for (const u of v.units) for (const a of u.cells) for (const b of u.cells) if (a !== b) sets[a].add(b);
    p = sets.map((s) => [...s].sort((a, b) => a - b));
    peerCache.set(v, p);
  }
  return p;
}

/** Unit indexes each cell belongs to. */
export function unitsOfCell(v: Variant): number[][] {
  let u = unitCache.get(v);
  if (!u) {
    u = Array.from({ length: v.size * v.size }, () => [] as number[]);
    v.units.forEach((unit, i) => unit.cells.forEach((c) => u![c].push(i)));
    unitCache.set(v, u);
  }
  return u;
}

/** Problems with a variant (empty = usable). */
export function variantErrors(v: Variant): string[] {
  const out: string[] = [];
  const cells = v.size * v.size;
  if (!Number.isInteger(v.size) || v.size < 2 || v.size > 16) out.push('size must be 2..16');
  if (v.symbols.length !== v.size || new Set(v.symbols).size !== v.size) out.push('symbols: one distinct symbol per value');
  v.units.forEach((u, i) => {
    if (u.cells.length !== v.size) out.push('unit ' + i + ' (' + u.kind + '): needs ' + v.size + ' cells');
    else if (new Set(u.cells).size !== u.cells.length || u.cells.some((c) => !Number.isInteger(c) || c < 0 || c >= cells)) out.push('unit ' + i + ': cells must be distinct and on the grid');
  });
  const covered = new Set(v.units.flatMap((u) => u.cells));
  if (covered.size !== cells) out.push('every cell must be in a unit');
  return out;
}

export function parseGrid(s: string): Grid {
  return [...s.replace(/\s+/g, '')].map((ch) => (ch === '.' ? 0 : parseInt(ch, 36) || 0));
}
export function gridString(g: readonly number[]): string {
  return g.map((x) => x.toString(36)).join('');
}

/** Cells whose value repeats in one of their units. */
export function conflicts(v: Variant, g: readonly number[]): Set<number> {
  const out = new Set<number>();
  for (const u of v.units) {
    const seen = new Map<number, number>();
    for (const c of u.cells) {
      const x = g[c];
      if (!x) continue;
      const first = seen.get(x);
      if (first === undefined) seen.set(x, c);
      else { out.add(first); out.add(c); }
    }
  }
  return out;
}

export const rowOf = (v: Variant, cell: number): number => Math.floor(cell / v.size);
export const colOf = (v: Variant, cell: number): number => cell % v.size;
