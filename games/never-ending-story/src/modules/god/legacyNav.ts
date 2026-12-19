/**
 * Bookmarks for the old top-level God menus «Star rules» (`#/stars`) and «Quiz Dash decks» (`#/quiz-decks`).
 * Those editors now live on each game's own admin page. Returns the replacement hash, or null when the hash can stay.
 */
export function legacyAdminHash(hash: string): string | null {
  const raw = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const head = raw[0] ?? '';
  if (head === 'quiz-decks') return '#/games/quiz-dash/decks';
  if (head !== 'stars') return null;
  const id = raw[1] ? safeId(raw[1]) : '';
  if (!id) return '#/games';
  if (id === 'hints' || id === 'shared') return '#/games/hints';
  return `#/games/${encodeURIComponent(id)}/stars`;
}

function safeId(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}
