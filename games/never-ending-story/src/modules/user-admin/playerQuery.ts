/** Player list filters on the God admin page. `new` is joined within the last 7 days (`created_at`). */
export const PLAYER_FILTERS = ['all', 'god', 'line', 'unlinked', 'new'] as const;
export type PlayerFilter = (typeof PLAYER_FILTERS)[number];

/** Sort keys for the God admin player list. Unknown values fall back to `last_seen`. */
export const PLAYER_SORTS = ['last_seen', 'created', 'runs', 'best'] as const;
export type PlayerSort = (typeof PLAYER_SORTS)[number];

/** Seven days in ms. `players.created_at` is already an integer millisecond timestamp; no migration. */
export const NEW_PLAYER_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

const PLAYER_ORDER_SQL: Record<PlayerSort, string> = {
  last_seen: 'p.last_seen DESC, p.playerId ASC',
  created: 'p.created_at DESC, p.playerId ASC',
  runs: 'runs DESC, p.last_seen DESC, p.playerId ASC',
  best: 'best DESC, p.last_seen DESC, p.playerId ASC',
};

/** Query params for the God admin player list. Unknown filters/sorts fall back to defaults. */
export function playerPageParams(url: URL): {
  q: string;
  page: number;
  pageSize: number;
  filter: PlayerFilter;
  sort: PlayerSort;
} {
  const q = (url.searchParams.get('q') ?? '').slice(0, 64);
  const pageSize = 20;
  const raw = Number(url.searchParams.get('page'));
  const page = Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1;
  const f = url.searchParams.get('filter') ?? '';
  const filter = (PLAYER_FILTERS as readonly string[]).includes(f) ? (f as PlayerFilter) : 'all';
  const s = url.searchParams.get('sort') ?? '';
  const sort = (PLAYER_SORTS as readonly string[]).includes(s) ? (s as PlayerSort) : 'last_seen';
  return { q, page, pageSize, filter, sort };
}

/** Extra SQL condition on `players p` for a filter. Constant strings only; nothing user-supplied is spliced in. */
export function playerFilterSql(filter: PlayerFilter): string {
  if (filter === 'god') return " AND p.role IN ('god','super_god')";
  if (filter === 'line') return ' AND EXISTS(SELECT 1 FROM player_line_links l WHERE l.playerId=p.playerId)';
  if (filter === 'unlinked') return ' AND NOT EXISTS(SELECT 1 FROM player_line_links l WHERE l.playerId=p.playerId)';
  if (filter === 'new') return ' AND p.created_at >= ?';
  return '';
}

/** Bind values for `playerFilterSql`, in the same order as the placeholders. */
export function playerFilterBinds(filter: PlayerFilter, nowMs = Date.now()): number[] {
  return filter === 'new' ? [nowMs - NEW_PLAYER_WINDOW_MS] : [];
}

/** ORDER BY clause for a sort key. Allowlisted constants only. */
export function playerOrderSql(sort: PlayerSort): string {
  return PLAYER_ORDER_SQL[sort];
}
