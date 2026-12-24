/**
 * Meawdoku rules (GAME-0014, Hamdoku / one-cat Star Battle). Pure data, no UI.
 * An n×n board is split into n orthogonally connected regions. A solved board has n cats:
 * one in every row, every column and every region, and no two cats touch (the 8 neighbours stay empty).
 */

export const ORTH: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function rowOf(n: number, cell: number): number {
  return Math.floor(cell / n);
}
export function colOf(n: number, cell: number): number {
  return cell % n;
}

/** The eight cells around `cell` that stay on the board. */
export function neighbors(n: number, cell: number): number[] {
  const r = rowOf(n, cell);
  const c = colOf(n, cell);
  const out: number[] = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const rr = r + dr;
    const cc = c + dc;
    if (rr >= 0 && cc >= 0 && rr < n && cc < n) out.push(rr * n + cc);
  }
  return out;
}

/** True when two different cells share a side or a corner. */
export function touches(n: number, a: number, b: number): boolean {
  const dr = Math.abs(rowOf(n, a) - rowOf(n, b));
  const dc = Math.abs(colOf(n, a) - colOf(n, b));
  return dr <= 1 && dc <= 1 && dr + dc > 0;
}

/** Column of the cat in each row. */
export type Cats = readonly number[];

export function catCell(n: number, cats: Cats, row: number): number {
  return row * n + cats[row];
}

/** One region is orthogonally connected (4-neighbour). */
export function regionConnected(n: number, regions: ArrayLike<number>, region: number): boolean {
  let start = -1;
  let count = 0;
  const cells = n * n;
  for (let i = 0; i < cells; i++) if (regions[i] === region) { count++; if (start < 0) start = i; }
  if (!count || start < 0) return false;
  const seen = new Uint8Array(cells);
  const q = [start];
  seen[start] = 1;
  let found = 0;
  for (let qi = 0; qi < q.length; qi++) {
    const i = q[qi];
    found++;
    const r = rowOf(n, i);
    const c = colOf(n, i);
    for (const [dr, dc] of ORTH) {
      const rr = r + dr;
      const cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
      const j = rr * n + cc;
      if (seen[j] || regions[j] !== region) continue;
      seen[j] = 1;
      q.push(j);
    }
  }
  return found === count;
}

/** Problems with a region map (empty = usable). */
export function regionErrors(n: number, regions: ArrayLike<number>): string[] {
  if (!Number.isInteger(n) || n < 2 || n > 16) return ['size must be 2..16'];
  if (regions.length !== n * n) return ['region map must cover the board'];
  const counts = new Array<number>(n).fill(0);
  for (let i = 0; i < regions.length; i++) {
    const r = regions[i];
    if (!Number.isInteger(r) || r < 0 || r >= n) return ['region id out of range at cell ' + i];
    counts[r]++;
  }
  const out: string[] = [];
  counts.forEach((c, i) => { if (!c) out.push('region ' + i + ' is empty'); });
  for (let rg = 0; rg < n; rg++) if (counts[rg] && !regionConnected(n, regions, rg)) out.push('region ' + rg + ' is not connected');
  return out;
}

/** Problems with a cat placement against the rules (empty = a solution). */
export function placementErrors(n: number, regions: ArrayLike<number>, cats: Cats): string[] {
  const out: string[] = [];
  if (cats.length !== n) out.push('need one cat per row');
  const usedCol = new Set<number>();
  const usedReg = new Set<number>();
  for (let r = 0; r < Math.min(cats.length, n); r++) {
    const c = cats[r];
    if (!Number.isInteger(c) || c < 0 || c >= n) { out.push('cat off the board at row ' + r); continue; }
    if (usedCol.has(c)) out.push('two cats in column ' + c);
    usedCol.add(c);
    if (r > 0 && Math.abs(c - cats[r - 1]) < 2) out.push('cats touch between rows ' + (r - 1) + ' and ' + r);
    const rg = regions[r * n + c];
    if (usedReg.has(rg)) out.push('two cats in region ' + rg);
    usedReg.add(rg);
  }
  return out;
}

/**
 * The 4×4 lesson board. The only two legal cat layouts on 4×4 are columns [1,3,0,2] and [2,0,3,1].
 * Region 0 is the single cell of the first cat, so the lesson opens on a single; the other regions
 * put both cats of the second layout in one cushion, so the first layout is the only solution.
 */
export const TUTORIAL_REGIONS: readonly number[] = [
  1, 0, 1, 1,
  1, 1, 1, 1,
  2, 2, 3, 3,
  2, 2, 3, 3,
];
export const TUTORIAL_CATS: readonly number[] = [1, 3, 0, 2];
