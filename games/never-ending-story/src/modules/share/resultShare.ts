/** Pure helpers for the standard result-share action. No I/O, no DOM. */

export type ResultShareCopyInput = {
  gameLabel: string;
  stars?: number;
  score?: number;
  timeMs?: number;
  difficulty?: string;
  eventTheme?: string;
  customText?: string;
};

export function formatShareTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function shareStat(input: ResultShareCopyInput): string {
  if (input.score != null && Number.isFinite(input.score)) return String(Math.max(0, Math.round(input.score)));
  if (input.timeMs != null && Number.isFinite(input.timeMs)) return formatShareTime(input.timeMs);
  return '';
}

/**
 * Default share text: game name, optional event theme, stars, score or time.
 * `t` is the i18n function (`th` / `en` keys under `share.result.*`).
 */
export function defaultShareText(input: ResultShareCopyInput, t: (key: string, vars?: Record<string, string | number>) => string): string {
  if (input.customText && input.customText.trim()) return input.customText.trim();
  const theme = input.eventTheme?.trim() ? t('share.result.theme', { theme: input.eventTheme.trim() }) : '';
  const game = `${input.gameLabel}${theme}`;
  const stars = input.stars != null && input.stars > 0 ? String(input.stars) : '';
  let line = stars ? t('share.result.withStars', { stars, game }) : t('share.result.cleared', { game });
  const stat = shareStat(input);
  if (stat) line = `${line} (${stat})`;
  return `${line}. ${t('share.result.invite')}`.replace(/\s+/g, ' ').trim();
}

/** Append or replace `?invite=` without touching the rest of the URL (hash included). */
export function withInviteParam(url: string, inviteCode: string | null | undefined): string {
  const code = typeof inviteCode === 'string' ? inviteCode.trim() : '';
  if (!code) return url;
  try {
    const u = new URL(url, 'https://example.invalid');
    u.searchParams.set('invite', code);
    if (/^https?:\/\//i.test(url)) return u.toString();
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    const [head, hash = ''] = url.split('#', 2);
    const hashPart = url.includes('#') ? `#${hash}` : '';
    if (/[?&]invite=/.test(head)) return `${head.replace(/([?&])invite=[^&]*/,'$1invite=' + encodeURIComponent(code))}${hashPart}`;
    return `${head}${head.includes('?') ? '&' : '?'}invite=${encodeURIComponent(code)}${hashPart}`;
  }
}

export const LINE_SHARE_BASE = 'https://social-plugins.line.me/lineit/share';

export function lineShareUrl(url: string): string {
  return `${LINE_SHARE_BASE}?url=${encodeURIComponent(url)}`;
}

/** Lab games stay God-only: never put `#/play/<lab>` in a link a player can open. */
export function labSafePlayHash(isLab: boolean, hash: string): string {
  return isLab ? '#/' : hash;
}

export function appHomeUrl(origin: string, base: string): string {
  const b = (base || '/never').replace(/\/+$/, '');
  return `${origin}${b}/`;
}

/**
 * Meawdoku Challenge link (nes-meawdoku-share-challenge-link): a shared Meawdoku result opens the same
 * difficulty and board for the recipient: `#/challenge/meawdoku/<easy|normal|hard>/<board>?score=&time=&stars=`.
 * Meawdoku is a lab game with no verified run, so it cannot create a `/r/<room>` share; the link is self-contained.
 * The receiving side parses the same hash in meawdoku/challengeLink.ts.
 */
export const MEAWDOKU_SHARE_MODULE = 'meawdoku';
const MEAWDOKU_DIFFS = ['easy', 'normal', 'hard'];

export type MeawdokuChallengeLinkInput = {
  module: string;
  difficulty?: string;
  setting?: unknown;
  score?: number;
  timeMs?: number;
  stars?: number;
};

/** Hash for a Meawdoku result, or null when the payload does not name a Meawdoku difficulty and board. */
export function meawdokuChallengeHash(p: MeawdokuChallengeLinkInput): string | null {
  if (p.module !== MEAWDOKU_SHARE_MODULE) return null;
  const s = p.setting && typeof p.setting === 'object' ? (p.setting as Record<string, unknown>) : null;
  if (s && s.module !== undefined && s.module !== MEAWDOKU_SHARE_MODULE) return null;
  const difficulty = typeof s?.variant === 'string' ? s.variant : p.difficulty;
  const board = Number(s?.level);
  if (!difficulty || !MEAWDOKU_DIFFS.includes(difficulty)) return null;
  if (!Number.isInteger(board) || board < 1 || board > 100000) return null;
  const q = new URLSearchParams();
  if (p.score != null && Number.isFinite(p.score)) q.set('score', String(Math.max(0, Math.round(p.score))));
  if (p.timeMs != null && Number.isFinite(p.timeMs)) q.set('time', String(Math.max(0, Math.round(p.timeMs / 1000))));
  if (p.stars != null && Number.isFinite(p.stars)) q.set('stars', String(Math.min(3, Math.max(0, Math.round(p.stars)))));
  const qs = q.toString();
  return `#/challenge/meawdoku/${difficulty}/${board}${qs ? `?${qs}` : ''}`;
}

/** Full Challenge URL on this app (`<origin><base>/?invite=…` is added later by the caller). */
export function meawdokuChallengeUrl(origin: string, base: string, hash: string): string {
  return `${appHomeUrl(origin, base)}${hash}`;
}
