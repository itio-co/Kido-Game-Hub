/**
 * Plain data contract of the shared grid list control (GridList.svelte).
 * Framework-light on purpose: no imports, so the control can move to Kido UI unchanged.
 */

export type GridListItem = {
  /** Stable id, passed back to onSelect. */
  id: string;
  /** Short name under the art (at most 2 lines). */
  label: string;
  /** Image URL for the art. Ignored when the `art` snippet is given. */
  icon?: string;
  /** Stack size shown as a ×N badge at the top-right of the slot. null/undefined = no badge. */
  count?: number | null;
  /** Not yet found: art is dimmed and the slot gets a muted look. */
  locked?: boolean;
  /** Small text pill under the art (e.g. a rarity). */
  badge?: string;
  /** Highlight a newly received item with a short animation. */
  fresh?: boolean;
  /** Accessible name; defaults to label plus count. */
  ariaLabel?: string;
  /** Test id of the count badge; defaults to `item-count`. */
  countTestid?: string;
  /** Test id of the slot button; defaults to `item-slot-<id>`. */
  testid?: string;
};

/**
 * Empty placeholder cells so the grid shows at least `minRows` full rows and every row is full.
 * `minSlots` is an extra floor on the total cell count.
 */
export function emptySlotCount(filled: number, columns: number, minRows = 3, minSlots = 0): number {
  const cols = Math.max(1, Math.floor(columns) || 1);
  const floor = Math.max(minSlots, cols * Math.max(0, minRows));
  const rows = Math.ceil(filled / cols) * cols;
  return Math.max(0, Math.max(floor, rows) - filled);
}
