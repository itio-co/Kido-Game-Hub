// gdp PR discussion (gdp 1.1.0): PR matching, comment mapping, cache + fail-soft behaviour.
// GitHub is mocked with real PR #90 shapes (tests/fixtures/gdp-pr90.json). No network, no token.
// Run by `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}
const pr = await load('src/modules/gdp/pr.ts');
const fx = JSON.parse(readFileSync('tests/fixtures/gdp-pr90.json', 'utf8'));
const REPO = pr.GDP_REPO;
assert.equal(REPO, 'itio-co/Kido-Game-Hub');

// ---- gdpNumber / search url
assert.equal(pr.gdpNumber('GDP-0003'), '0003');
assert.equal(pr.gdpNumber('gdp-0003'), '0003');
for (const bad of ['GDP-3', 'GDP-00030', 'x', '', 'GDP-0003/../x']) assert.equal(pr.gdpNumber(bad), null, bad);
assert.equal(pr.pullsSearchUrl('GDP-0003'), 'https://github.com/itio-co/Kido-Game-Hub/pulls?q=is%3Apr%20GDP-0003');

// ---- mapPulls: real shape, same-repo heads only
const mapped = pr.mapPulls(fx.pulls);
assert.deepEqual(mapped.map((p) => p.number).sort(), [85, 88, 89, 90, 91, 92]);
const p90 = mapped.find((p) => p.number === 90);
assert.equal(p90.title, 'GDP-0003: ข้ามแม่น้ำและบริหารทรัพยากร');
assert.equal(p90.branch, 'gdp/0003-river-crossing');
assert.equal(p90.state, 'open');
assert.equal(p90.url, 'https://github.com/itio-co/Kido-Game-Hub/pull/90');
assert.equal(mapped.find((p) => p.number === 85).state, 'merged', 'PR 85 is merged in the real data');
assert.deepEqual(pr.mapPulls('nope'), []);
assert.deepEqual(pr.mapPulls([{ number: 5, title: 'GDP-0003: fork', state: 'open', head: { ref: 'gdp/0003-x', repo: { full_name: 'evil/Kido-Game-Hub' } } }]), [], 'a fork cannot claim a GDP');
assert.deepEqual(pr.mapPulls([{ number: 6, title: 'GDP-0003: gone', state: 'open', head: { ref: 'gdp/0003-x', repo: null } }]), [], 'deleted head repo is skipped');
assert.equal(pr.mapPulls([{ number: 7, state: 'closed', merged_at: '2026-12-01T00:00:00Z', head: { ref: 'a', repo: { full_name: REPO } } }])[0].state, 'merged');
assert.equal(pr.mapPulls([{ number: 8, state: 'open', html_url: 'javascript:alert(1)', head: { ref: 'a', repo: { full_name: REPO } } }])[0].url, 'https://github.com/itio-co/Kido-Game-Hub/pull/8', 'only github.com links pass');

// ---- matchGdpPr
assert.equal(pr.matchGdpPr(mapped, 'GDP-0003').number, 90);
assert.equal(pr.matchGdpPr(mapped, 'GDP-0001').number, 88);
assert.equal(pr.matchGdpPr(mapped, 'GDP-0099'), null);
assert.equal(pr.matchGdpPr(mapped, 'nope'), null);
const mk = (number, title, branch, state = 'open', createdAt = number) => ({ number, url: `u${number}`, title, branch, state, createdAt });
assert.equal(pr.matchGdpPr([mk(1, 'chore: x', 'gdp/0005-lantern')], 'GDP-0005').number, 1, 'by branch when the title differs');
assert.equal(pr.matchGdpPr([mk(1, 'GDP-0005 — เงาโคม', 'feature/x')], 'GDP-0005').number, 1, 'by title with a dash');
assert.equal(pr.matchGdpPr([mk(1, 'GDP-00050: x', 'feature/x'), mk(2, 'x', 'gdp/00050-x')], 'GDP-0005'), null, 'GDP-0005 does not match GDP-00050');
assert.equal(pr.matchGdpPr([mk(1, 'GDP-0050: x', 'feature/x')], 'GDP-0005'), null);
assert.equal(pr.matchGdpPr([mk(1, 'see GDP-0005: x', 'feature/x')], 'GDP-0005'), null, 'title must start with the id');
assert.equal(pr.matchGdpPr([mk(1, 'GDP-0005: old', 'a', 'closed', 100), mk(2, 'GDP-0005: v2', 'b', 'open', 1), mk(3, 'GDP-0005: m', 'c', 'merged', 50)], 'GDP-0005').number, 2, 'open beats merged beats closed');
assert.equal(pr.matchGdpPr([mk(1, 'GDP-0005: a', 'a', 'closed', 1), mk(2, 'GDP-0005: b', 'b', 'closed', 9)], 'GDP-0005').number, 2, 'newest of equals');

// ---- mapComments: real issue comment + a review comment in GitHub's documented shape
const review = [{
  id: 9001, user: { login: 'cursor[bot]', type: 'Bot', html_url: 'https://github.com/apps/cursor' }, created_at: '2026-12-05T17:10:00Z', updated_at: '2026-12-05T17:10:00Z',
  body: 'ใช้ `useMemo` ตรงนี้ <script>alert(1)</script>', html_url: 'https://github.com/itio-co/Kido-Game-Hub/pull/90#discussion_r9001',
  path: 'games/never-ending-story/docs/gdp/GDP-0003-river-crossing.md', line: null, original_line: 12, in_reply_to_id: null, author_association: 'NONE',
}];
const comments = pr.mapComments(fx.issueComments90, review);
assert.equal(comments.length, 2);
assert.equal(comments[0].kind, 'issue');
assert.equal(comments[0].author, 'nguansak');
assert.equal(comments[0].authorUrl, 'https://github.com/nguansak');
assert.equal(comments[0].createdAt, Date.parse('2026-12-05T16:51:59Z'));
assert.ok(comments[0].body.startsWith('เขียน GDP-0003 ฉบับง่าย'));
assert.equal(comments[0].url, 'https://github.com/itio-co/Kido-Game-Hub/pull/90#issuecomment-7441659929');
assert.equal(comments[0].path, null);
assert.equal(comments[1].kind, 'review');
assert.equal(comments[1].bot, true);
assert.equal(comments[1].line, 12, 'falls back to original_line');
assert.equal(comments[1].path.split('/').at(-1), 'GDP-0003-river-crossing.md');
assert.deepEqual(pr.mapComments(null, undefined), []);
assert.equal(pr.mapComments([{ id: 1, body: 'x'.repeat(20000), user: null }], []).at(0).body.length, 8001, 'body is capped');
assert.equal(pr.mapComments([{ id: 1, user: null }], [])[0].author, 'ghost');
// ordering: oldest first across both kinds
const early = { ...review[0], id: 5, created_at: '2026-12-05T16:00:00Z' };
assert.deepEqual(pr.mapComments(fx.issueComments90, [early]).map((c) => c.kind), ['review', 'issue']);

// ---- loadPrDiscussion with a mocked GitHub + a fake Cache API
function fakeCache() {
  const m = new Map();
  return { m, async match(req) { const hit = m.get(req.url); return hit ? hit.clone() : undefined; }, async put(req, res) { m.set(req.url, res); } };
}
function mockGithub({ fail = false, noComments = false } = {}) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url: String(url), headers: init?.headers ?? {} });
    const u = new URL(url);
    const ok = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    if (fail) return new Response('{"message":"API rate limit exceeded"}', { status: 403 });
    if (u.pathname === `/repos/${REPO}/pulls`) return ok(u.searchParams.get('page') === '1' ? fx.pulls : []);
    if (u.pathname === `/repos/${REPO}/issues/90/comments`) return ok(noComments ? [] : fx.issueComments90);
    if (u.pathname === `/repos/${REPO}/pulls/90/comments`) return ok(review);
    return new Response('{}', { status: 404 });
  };
  return { f, calls };
}

let gh = mockGithub();
let cache = fakeCache();
let d = await pr.loadPrDiscussion('GDP-0003', { fetch: gh.f, cache, now: 1000 });
assert.equal(d.status, 'ok');
assert.equal(d.pr.number, 90);
assert.equal(d.pr.url, 'https://github.com/itio-co/Kido-Game-Hub/pull/90');
assert.equal(d.comments.length, 2);
assert.equal(d.cached, false);
assert.equal(gh.calls.length, 3, 'pulls list + issue comments + review comments');
assert.ok(gh.calls.every((c) => c.url.startsWith('https://api.github.com/repos/itio-co/Kido-Game-Hub/')));
assert.ok(gh.calls.every((c) => !('authorization' in c.headers)), 'no token needed, none sent');
// second call: everything from cache, GitHub untouched; another GDP reuses the cached index
d = await pr.loadPrDiscussion('GDP-0003', { fetch: gh.f, cache, now: 2000 });
assert.equal(d.status, 'ok'); assert.equal(d.cached, true); assert.equal(d.fetchedAt, 1000, 'fetchedAt is when GitHub was read');
assert.equal(gh.calls.length, 3);
d = await pr.loadPrDiscussion('GDP-0001', { fetch: gh.f, cache, now: 2000 });
assert.equal(d.pr.number, 88);
assert.equal(gh.calls.length, 5, 'GDP-0001: index cached, only its own 2 comment calls (no PR 88 mock => unavailable)');
assert.equal(d.status, 'unavailable', 'comment endpoint 404 fails soft but keeps the PR link');
assert.equal(d.pr.url, 'https://github.com/itio-co/Kido-Game-Hub/pull/88');
// cache entries are 5 minutes
const entry = [...cache.m.entries()].find(([k]) => k.endsWith('/comments-90'));
assert.equal(entry[1].headers.get('cache-control'), 'public, max-age=300');
// the failure is cached for a minute only
const failEntry = [...cache.m.entries()].find(([k]) => k.endsWith('/comments-88'));
assert.equal(failEntry[1].headers.get('cache-control'), 'public, max-age=60');

// optional token is sent by header only
gh = mockGithub();
await pr.loadPrDiscussion('GDP-0003', { fetch: gh.f, cache: null, token: 'test-only-token' });
assert.ok(gh.calls.every((c) => c.headers.authorization === 'Bearer test-only-token'));
assert.equal(gh.calls.length, 3, 'no cache: every call goes to GitHub');

// no PR for a GDP
gh = mockGithub();
d = await pr.loadPrDiscussion('GDP-0042', { fetch: gh.f, cache: fakeCache() });
assert.equal(d.status, 'no-pr'); assert.equal(d.pr, null);
assert.equal(d.pullsUrl, pr.pullsSearchUrl('GDP-0042'));

// empty PR
gh = mockGithub({ noComments: true });
d = await pr.loadPrDiscussion('GDP-0003', { fetch: async (u, i) => { const r = await gh.f(u, i); return String(u).includes('/pulls/90/comments') ? new Response('[]') : r; }, cache: null });
assert.equal(d.status, 'ok'); assert.deepEqual(d.comments, []);

// GitHub rate-limited or down: soft failure, never throws
gh = mockGithub({ fail: true });
cache = fakeCache();
d = await pr.loadPrDiscussion('GDP-0003', { fetch: gh.f, cache });
assert.equal(d.status, 'unavailable'); assert.equal(d.pr, null); assert.deepEqual(d.comments, []);
assert.equal(d.pullsUrl, pr.pullsSearchUrl('GDP-0003'), 'fallback link to the PR search');
const n = gh.calls.length;
await pr.loadPrDiscussion('GDP-0003', { fetch: gh.f, cache });
assert.equal(gh.calls.length, n, 'failure is cached briefly so a rate limit is not hammered');
d = await pr.loadPrDiscussion('GDP-0003', { fetch: async () => { throw new Error('network down'); }, cache: null });
assert.equal(d.status, 'unavailable');

// prLinksFor: one cached index serves the whole list
gh = mockGithub(); cache = fakeCache();
const links = await pr.prLinksFor(['GDP-0001', 'GDP-0003', 'GDP-0042'], { fetch: gh.f, cache });
assert.deepEqual(Object.keys(links).sort(), ['GDP-0001', 'GDP-0003']);
assert.deepEqual(links['GDP-0003'], { number: 90, url: 'https://github.com/itio-co/Kido-Game-Hub/pull/90', state: 'open' });
assert.equal(gh.calls.length, 1);
assert.deepEqual(await pr.prLinksFor(['GDP-0003'], { fetch: mockGithub({ fail: true }).f, cache: null }), {}, 'list works without GitHub');

console.log('ok gdpPr');
