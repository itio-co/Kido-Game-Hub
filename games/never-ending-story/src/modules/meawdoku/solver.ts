/**
 * Solution counter for Meawdoku (GAME-0014). One cat per row, so the search walks rows and picks a column.
 * A column and a region can be used once, and a cat cannot touch the cat in the previous row.
 * Stops at `limit` and gives up after `budget` nodes so a tangled board cannot hang the phone.
 */

export type SolveCount = {
  count: number;
  /** False when the search hit its budget before it could prove the count. */
  complete: boolean;
  /** First placement found (column per row), if any. */
  solution: number[] | null;
  /** A second, different placement, when the limit asked for one. */
  alternate: number[] | null;
};

export function countSolutions(n: number, regions: ArrayLike<number>, limit = 2, budget = 80_000): SolveCount {
  const cols = new Int8Array(n);
  let count = 0;
  let nodes = 0;
  let cut = false;
  let solution: number[] | null = null;
  let alternate: number[] | null = null;

  const rowOk = (row: number, prev: number, usedCol: number, usedReg: number): boolean => {
    for (let r = row; r < n; r++) {
      let any = false;
      for (let c = 0; c < n; c++) {
        if (usedCol & (1 << c)) continue;
        if (r === row && prev >= 0 && Math.abs(c - prev) < 2) continue;
        if (usedReg & (1 << regions[r * n + c])) continue;
        any = true;
        break;
      }
      if (!any) return false;
    }
    return true;
  };

  const bt = (row: number, prev: number, usedCol: number, usedReg: number): void => {
    if (cut || count >= limit) return;
    if (++nodes > budget) { cut = true; return; }
    if (row === n) {
      count++;
      const snap = Array.from(cols);
      if (!solution) solution = snap;
      else if (!alternate) alternate = snap;
      return;
    }
    if (!rowOk(row, prev, usedCol, usedReg)) return;
    const base = row * n;
    for (let c = 0; c < n; c++) {
      if (usedCol & (1 << c)) continue;
      if (prev >= 0 && Math.abs(c - prev) < 2) continue;
      const rg = regions[base + c];
      if (usedReg & (1 << rg)) continue;
      cols[row] = c;
      bt(row + 1, c, usedCol | (1 << c), usedReg | (1 << rg));
      if (cut || count >= limit) return;
    }
  };
  bt(0, -1, 0, 0);
  return { count, complete: !cut, solution, alternate };
}
