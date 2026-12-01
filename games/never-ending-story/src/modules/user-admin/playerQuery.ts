/** Player list filters on the God admin page: everyone, god / super_god, LINE-linked, not LINE-linked. */
export const PLAYER_FILTERS = ['all', 'god', 'line', 'unlinked'] as const;
export type PlayerFilter = (typeof PLAYER_FILTERS)[number];

/** Query params for the God admin player list. Unknown filters fall back to `all`. */
export function playerPageParams(url: URL): { q: string; page: number; pageSize: number; filter: PlayerFilter } {
  const q = (url.searchParams.get('q') ?? '').slice(0, 64);
  const pageSize = 20;
  const raw = Number(url.searchParams.get('page'));
  const page = Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1;
  const f = url.searchParams.get('filter') ?? '';
  const filter = (PLAYER_FILTERS as readonly string[]).includes(f) ? (f as PlayerFilter) : 'all';
  return { q, page, pageSize, filter };
}

/** Extra SQL condition on `players p` for a filter. Constant strings only; nothing user-supplied is spliced in. */
export function playerFilterSql(filter: PlayerFilter): string {
  if (filter === 'god') return " AND p.role IN ('god','super_god')";
  if (filter === 'line') return ' AND EXISTS(SELECT 1 FROM player_line_links l WHERE l.playerId=p.playerId)';
  if (filter === 'unlinked') return ' AND NOT EXISTS(SELECT 1 FROM player_line_links l WHERE l.playerId=p.playerId)';
  return '';
}
