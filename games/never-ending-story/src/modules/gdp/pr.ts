/**
 * GDP pull-request discussion (gdp 1.1.0). One GDP = one PR in the public repo; the PR conversation is the discussion.
 * Pure helpers (matching, mapping) plus a small fetcher with the Cloudflare Cache API in front of GitHub.
 * The repo is public, so no token is needed. An optional read-only token (Worker secret GDP_GITHUB_TOKEN, by name only)
 * lifts the 60 requests/hour anonymous limit. GitHub errors never fail the page: the caller gets status "unavailable".
 */
export const GDP_REPO = 'itio-co/Kido-Game-Hub';
export const GDP_PR_TTL_S = 300;
const FAIL_TTL_S = 60;
const PAGE = 100;
const MAX_PAGES = 3;
const MAX_BODY = 8000;

export type PrState = 'open' | 'merged' | 'closed';
export interface PrRef { number: number; url: string; title: string; state: PrState; branch: string; createdAt: number }
export interface PrComment {
  id: number;
  kind: 'issue' | 'review';
  author: string;
  authorUrl: string;
  bot: boolean;
  /** GitHub author_association (OWNER, MEMBER, CONTRIBUTOR, NONE, …). */
  association: string;
  createdAt: number;
  updatedAt: number;
  body: string;
  url: string;
  /** Inline review comments only. */
  path: string | null;
  line: number | null;
  replyTo: number | null;
}
export type PrDiscussion =
  | { ok: true; status: 'ok'; pr: PrRef; comments: PrComment[]; fetchedAt: number; cached: boolean; pullsUrl: string }
  | { ok: true; status: 'no-pr'; pr: null; comments: []; fetchedAt: number; cached: boolean; pullsUrl: string }
  | { ok: true; status: 'unavailable'; pr: PrRef | null; comments: []; fetchedAt: number; cached: boolean; pullsUrl: string };

export interface CacheLike { match(req: Request): Promise<Response | undefined>; put(req: Request, res: Response): Promise<void> }
export interface PrDeps {
  fetch?: typeof fetch;
  cache?: CacheLike | null;
  token?: string | null;
  now?: number;
  repo?: string;
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** Links come from GitHub but are rendered as hrefs, so only https://github.com/ is accepted. */
const ghUrl = (v: unknown, fallback: string) => { const u = str(v); return u.startsWith('https://github.com/') ? u : fallback; };
const ms = (v: unknown) => { const t = Date.parse(str(v)); return Number.isFinite(t) ? t : 0; };

/** "GDP-0003" -> "0003". Anything else -> null. */
export const gdpNumber = (id: string) => /^GDP-(\d{4})$/i.exec(id)?.[1] ?? null;
export const pullsSearchUrl = (id: string, repo = GDP_REPO) => `https://github.com/${repo}/pulls?q=${encodeURIComponent(`is:pr ${id}`)}`;

/** Raw GitHub pulls list -> PrRef[]. Drops PRs whose head is not a branch of the same repo (forks cannot claim a GDP). */
export function mapPulls(raw: unknown, repo = GDP_REPO): PrRef[] {
  if (!Array.isArray(raw)) return [];
  const out: PrRef[] = [];
  for (const item of raw) {
    const p = rec(item);
    const number = num(p.number);
    const head = rec(p.head);
    if (number === null || str(rec(head.repo).full_name).toLowerCase() !== repo.toLowerCase()) continue;
    out.push({
      number,
      url: ghUrl(p.html_url, `https://github.com/${repo}/pull/${number}`),
      title: str(p.title),
      state: p.merged_at ? 'merged' : str(p.state) === 'open' ? 'open' : 'closed',
      branch: str(head.ref),
      createdAt: ms(p.created_at),
    });
  }
  return out;
}

/** The PR for a GDP: title starts with "GDP-XXXX:" (or "GDP-XXXX " / "GDP-XXXX —") or head branch starts with "gdp/XXXX-". Open beats merged beats closed, then newest. */
export function matchGdpPr(prs: PrRef[], id: string): PrRef | null {
  const n = gdpNumber(id);
  if (!n) return null;
  const title = new RegExp(`^GDP-${n}(?![0-9])\\s*[:：—–-]?`, 'i');
  const branch = new RegExp(`^gdp/${n}(?:$|[-/_])`, 'i');
  const rank = { open: 0, merged: 1, closed: 2 } as const;
  return prs.filter((p) => title.test(p.title.trim()) || branch.test(p.branch))
    .sort((a, b) => rank[a.state] - rank[b.state] || b.createdAt - a.createdAt)[0] ?? null;
}

function commentOf(raw: unknown, kind: PrComment['kind']): PrComment | null {
  const c = rec(raw);
  const id = num(c.id);
  if (id === null) return null;
  const user = rec(c.user);
  const author = str(user.login) || 'ghost';
  const body = str(c.body);
  return {
    id, kind, author,
    authorUrl: ghUrl(user.html_url, `https://github.com/${encodeURIComponent(author)}`),
    bot: str(user.type) === 'Bot',
    association: str(c.author_association),
    createdAt: ms(c.created_at), updatedAt: ms(c.updated_at),
    body: body.length > MAX_BODY ? `${body.slice(0, MAX_BODY)}…` : body,
    url: ghUrl(c.html_url, 'https://github.com/'),
    path: kind === 'review' ? str(c.path) || null : null,
    line: kind === 'review' ? num(c.line) ?? num(c.original_line) : null,
    replyTo: kind === 'review' ? num(c.in_reply_to_id) : null,
  };
}

/** Conversation comments + inline review comments, oldest first. */
export function mapComments(issueRaw: unknown, reviewRaw: unknown): PrComment[] {
  const list = (raw: unknown, kind: PrComment['kind']) => (Array.isArray(raw) ? raw.map((x) => commentOf(x, kind)).filter((x): x is PrComment => !!x) : []);
  return [...list(issueRaw, 'issue'), ...list(reviewRaw, 'review')].sort((a, b) => a.createdAt - b.createdAt || a.id - b.id);
}

async function github(path: string, deps: PrDeps): Promise<unknown> {
  const f = deps.fetch ?? fetch;
  const headers: Record<string, string> = { accept: 'application/vnd.github+json', 'user-agent': 'nes-game-worker', 'x-github-api-version': '2022-11-28' };
  if (deps.token) headers.authorization = `Bearer ${deps.token}`;
  const res = await f(`https://api.github.com${path}`, { headers, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`github-${res.status}`);
  return res.json();
}

/** Cache API read-through. A failure is remembered briefly so a rate limit is not hammered. */
async function cached<T>(key: string, deps: PrDeps, load: () => Promise<T>): Promise<{ value: T | null; hit: boolean }> {
  const req = new Request(`https://nes-cache.invalid/gdp-pr/${key}`);
  const hit = await deps.cache?.match(req).catch(() => undefined);
  if (hit) {
    const data = (await hit.json().catch(() => null)) as { v?: T; fail?: true } | null;
    if (data) return { value: data.fail ? null : (data.v as T), hit: true };
  }
  let value: T | null = null;
  try { value = await load(); } catch { value = null; }
  const ttl = value === null ? FAIL_TTL_S : GDP_PR_TTL_S;
  const res = new Response(JSON.stringify(value === null ? { fail: true } : { v: value }), { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${ttl}` } });
  await deps.cache?.put(req, res).catch(() => undefined);
  return { value, hit: false };
}

/** Every same-repo PR (newest first, up to 300). Cached 5 minutes; null when GitHub failed. */
export async function loadPrIndex(deps: PrDeps = {}): Promise<{ prs: PrRef[] | null; hit: boolean }> {
  const repo = deps.repo ?? GDP_REPO;
  const r = await cached<PrRef[]>('index', deps, async () => {
    const all: PrRef[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const raw = await github(`/repos/${repo}/pulls?state=all&sort=created&direction=desc&per_page=${PAGE}&page=${page}`, deps);
      all.push(...mapPulls(raw, repo));
      if (!Array.isArray(raw) || raw.length < PAGE) break;
    }
    return all;
  });
  return { prs: r.value, hit: r.hit };
}

/** GDP id -> its PR, for the list (one cached GitHub call serves every row). Empty when GitHub failed. */
export async function prLinksFor(ids: string[], deps: PrDeps = {}): Promise<Record<string, { number: number; url: string; state: PrState }>> {
  const { prs } = await loadPrIndex(deps);
  const out: Record<string, { number: number; url: string; state: PrState }> = {};
  for (const id of ids) {
    const m = prs ? matchGdpPr(prs, id) : null;
    if (m) out[id] = { number: m.number, url: m.url, state: m.state };
  }
  return out;
}

/** The PR discussion for one GDP. Never throws. */
export async function loadPrDiscussion(id: string, deps: PrDeps = {}): Promise<PrDiscussion> {
  const repo = deps.repo ?? GDP_REPO;
  const now = deps.now ?? Date.now();
  const pullsUrl = pullsSearchUrl(id, repo);
  const base = { ok: true as const, fetchedAt: now, pullsUrl };
  const { prs, hit: indexHit } = await loadPrIndex(deps);
  if (!prs) return { ...base, status: 'unavailable', pr: null, comments: [], cached: indexHit };
  const pr = matchGdpPr(prs, id);
  if (!pr) return { ...base, status: 'no-pr', pr: null, comments: [], cached: indexHit };
  const r = await cached<{ comments: PrComment[]; at: number }>(`comments-${pr.number}`, deps, async () => {
    const [issue, review] = await Promise.all([
      github(`/repos/${repo}/issues/${pr.number}/comments?per_page=100`, deps),
      github(`/repos/${repo}/pulls/${pr.number}/comments?per_page=100`, deps),
    ]);
    return { comments: mapComments(issue, review), at: now };
  });
  if (!r.value) return { ...base, status: 'unavailable', pr, comments: [], cached: false };
  return { ...base, status: 'ok', pr, comments: r.value.comments, fetchedAt: r.value.at, cached: r.hit };
}
