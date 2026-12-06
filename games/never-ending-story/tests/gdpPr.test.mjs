// gdp PR discussion (gdp 1.2.0): per-kind repo, id number = PR number, comment mapping, cache + fail-soft behaviour.
// GitHub is mocked: real PR #90 shapes (tests/fixtures/gdp-pr90.json) for mapping, synthetic pulls for the four repos. No network, no real token.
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
const REPO = 'itio-co/Kido-Game-Hub'; // the fixture was captured from the old repo
assert.equal(pr.GDP_REPO, 'itio-co/nes-gdp-game');
// ---- one repo per kind
assert.equal(pr.repoOfKind('game'), 'itio-co/nes-gdp-game');
assert.equal(pr.repoOfKind('event'), 'itio-co/nes-gdp-event');
assert.equal(pr.repoOfKind('feature'), 'itio-co/nes-gdp-feature');
assert.equal(pr.repoOfId('EVENT-0003'), 'itio-co/nes-gdp-event');
assert.equal(pr.repoOfId('GDP-0010'), 'itio-co/nes-gdp-event', 'legacy ids resolve through the map');
assert.equal(pr.repoOfId('INFRA-0001'), null, 'nes-infra is not a GDP repo');
assert.equal(pr.repoOfId('nope'), null);

// ---- gdpNumber / search url: the number is the PR number
assert.equal(pr.gdpNumber('GAME-0003'), '0003');
assert.equal(pr.gdpNumber('game-0003'), '0003');
assert.equal(pr.gdpNumber('GDP-0003'), '0002', 'legacy GDP-0003 = GAME-0002');
for (const bad of ['GAME-3', 'GAME-00030', 'x', '', 'GAME-0003/../x', 'FOO-0003']) assert.equal(pr.gdpNumber(bad), null, bad);
assert.equal(pr.pullsSearchUrl('GAME-0003', 'itio-co/nes-gdp-game'), 'https://github.com/itio-co/nes-gdp-game/pulls?q=is%3Apr%20GAME-0003');

// ---- mapPulls: real shape, same-repo heads only
const mapped = pr.mapPulls(fx.pulls, REPO);
assert.deepEqual(mapped.map((p) => p.number).sort(), [85, 88, 89, 90, 91, 92]);
const p90 = mapped.find((p) => p.number === 90);
assert.equal(p90.title, 'GDP-0003: ข้ามแม่น้ำและบริหารทรัพยากร');
assert.equal(p90.branch, 'gdp/0003-river-crossing');
assert.equal(p90.state, 'open');
assert.equal(p90.url, 'https://github.com/itio-co/Kido-Game-Hub/pull/90');
assert.equal(mapped.find((p) => p.number === 85).state, 'merged', 'PR 85 is merged in the real data');
assert.deepEqual(pr.mapPulls('nope', REPO), []);
assert.deepEqual(pr.mapPulls([{ number: 5, title: 'GDP-0003: fork', state: 'open', head: { ref: 'gdp/0003-x', repo: { full_name: 'evil/Kido-Game-Hub' } } }], REPO), [], 'a fork cannot claim a GDP');
assert.deepEqual(pr.mapPulls([{ number: 6, title: 'GDP-0003: gone', state: 'open', head: { ref: 'gdp/0003-x', repo: null } }], REPO), [], 'deleted head repo is skipped');
assert.equal(pr.mapPulls([{ number: 7, state: 'closed', merged_at: '2026-12-01T00:00:00Z', head: { ref: 'a', repo: { full_name: REPO } } }], REPO)[0].state, 'merged');
assert.equal(pr.mapPulls([{ number: 8, state: 'open', html_url: 'javascript:alert(1)', head: { ref: 'a', repo: { full_name: REPO } } }], REPO)[0].url, 'https://github.com/itio-co/Kido-Game-Hub/pull/8', 'only github.com links pass');

// ---- matchGdpPr: id number = PR number (the title and branch do not matter any more)
const mk = (number, title = 't', branch = 'b', state = 'open', createdAt = number) => ({ number, url: `u${number}`, title, branch, state, createdAt });
assert.equal(pr.matchGdpPr([mk(1), mk(3, 'whatever'), mk(90)], 'GAME-0003').number, 3);
assert.equal(pr.matchGdpPr([mk(1), mk(3)], 'EVENT-0001').number, 1);
assert.equal(pr.matchGdpPr([mk(2, 'x')], 'GDP-0003').number, 2, 'legacy id GDP-0003 = GAME-0002 = PR 2');
assert.equal(pr.matchGdpPr([mk(1), mk(2)], 'GAME-0042'), null);
assert.equal(pr.matchGdpPr([mk(1)], 'nope'), null);
assert.equal(pr.matchGdpPr([mk(50)], 'GAME-0005'), null, 'GAME-0005 does not match PR 50');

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

// ---- loadPrDiscussion with a mocked GitHub + a fake Cache API: one repo per kind, PR number = id number
function fakeCache() {
  const m = new Map();
  return { m, async match(req) { const hit = m.get(req.url); return hit ? hit.clone() : undefined; }, async put(req, res) { m.set(req.url, res); } };
}
const pull = (repo, number, state = 'open') => ({ number, title: `PR ${number}`, state, html_url: `https://github.com/${repo}/pull/${number}`, created_at: '2026-12-05T10:00:00Z', head: { ref: `gdp/${number}`, repo: { full_name: repo } } });
const REPOS = { game: 'itio-co/nes-gdp-game', event: 'itio-co/nes-gdp-event', feature: 'itio-co/nes-gdp-feature' };
const PRS = { [REPOS.game]: [pull(REPOS.game, 2), pull(REPOS.game, 1, 'closed')], [REPOS.event]: [pull(REPOS.event, 3)], [REPOS.feature]: [pull(REPOS.feature, 1)] };
const issueComment = { id: 77, user: { login: 'nguansak', type: 'User', html_url: 'https://github.com/nguansak' }, created_at: '2026-12-05T11:00:00Z', updated_at: '2026-12-05T11:00:00Z', body: 'hello', html_url: 'https://github.com/x/y/pull/1#issuecomment-77', author_association: 'OWNER' };
function mockGithub({ fail = false, privateNeedsToken = true } = {}) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url: String(url), headers: init?.headers ?? {} });
    const u = new URL(url);
    const ok = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    if (fail) return new Response('{"message":"API rate limit exceeded"}', { status: 403 });
    const m = /^\/repos\/([^/]+\/[^/]+)\/(pulls|issues\/(\d+)\/comments|pulls\/(\d+)\/comments)$/.exec(u.pathname);
    if (!m || !PRS[m[1]]) return new Response('{}', { status: 404 });
    if (privateNeedsToken && m[1] !== REPOS.game && !init?.headers?.authorization) return new Response('{"message":"Not Found"}', { status: 404 });
    if (m[2] === 'pulls') return ok(u.searchParams.get('page') === '1' ? PRS[m[1]] : []);
    return ok(m[3] ? [issueComment] : []);
  };
  return { f, calls };
}

let gh = mockGithub();
let cache = fakeCache();
let d = await pr.loadPrDiscussion('GAME-0002', { fetch: gh.f, cache, now: 1000 });
assert.equal(d.status, 'ok');
assert.equal(d.pr.number, 2);
assert.equal(d.pr.url, 'https://github.com/itio-co/nes-gdp-game/pull/2');
assert.equal(d.comments.length, 1);
assert.equal(d.cached, false);
assert.equal(gh.calls.length, 3, 'pulls list + issue comments + review comments');
assert.ok(gh.calls.every((c) => c.url.startsWith('https://api.github.com/repos/itio-co/nes-gdp-game/')));
assert.ok(gh.calls.every((c) => !('authorization' in c.headers)), 'the public game repo needs no token, none sent');
assert.equal(d.pullsUrl, 'https://github.com/itio-co/nes-gdp-game/pulls?q=is%3Apr%20GAME-0002');
// the legacy id reaches the same PR
d = await pr.loadPrDiscussion('GDP-0003', { fetch: gh.f, cache, now: 2000 });
assert.equal(d.status, 'ok'); assert.equal(d.cached, true); assert.equal(d.fetchedAt, 1000, 'fetchedAt is when GitHub was read');
assert.equal(gh.calls.length, 3, 'served from cache');
// cache entries are 5 minutes, per repo
const entry = [...cache.m.entries()].find(([k]) => k.endsWith('/comments-itio-co_nes-gdp-game-2'));
assert.equal(entry[1].headers.get('cache-control'), 'public, max-age=300');
assert.ok([...cache.m.keys()].some((k) => k.endsWith('/index-itio-co_nes-gdp-game')), 'the index cache key carries the repo');

// private repos: nothing without a token (soft failure), the right repo with one
gh = mockGithub(); cache = fakeCache();
d = await pr.loadPrDiscussion('EVENT-0003', { fetch: gh.f, cache });
assert.equal(d.status, 'unavailable', 'no token: the private repo answers 404, which fails soft');
assert.equal(d.pullsUrl, 'https://github.com/itio-co/nes-gdp-event/pulls?q=is%3Apr%20EVENT-0003');
gh = mockGithub(); cache = fakeCache();
d = await pr.loadPrDiscussion('EVENT-0003', { fetch: gh.f, cache, token: 'test-only-token' });
assert.equal(d.status, 'ok'); assert.equal(d.pr.url, 'https://github.com/itio-co/nes-gdp-event/pull/3');
assert.ok(gh.calls.every((c) => c.url.includes('/repos/itio-co/nes-gdp-event/') && c.headers.authorization === 'Bearer test-only-token'), 'token sent by header only, to the event repo only');
gh = mockGithub();
d = await pr.loadPrDiscussion('FEATURE-0001', { fetch: gh.f, cache: null, token: 'test-only-token' });
assert.equal(d.pr.url, 'https://github.com/itio-co/nes-gdp-feature/pull/1');
gh = mockGithub();
d = await pr.loadPrDiscussion('INFRA-0001', { fetch: gh.f, cache: null, token: 'test-only-token' });
assert.ok(d.status !== 'ok' && !gh.calls.some((c) => c.url.includes('nes-infra')), 'INFRA- is not a GDP id: nes-infra is never fetched');
gh = mockGithub();
await pr.loadPrDiscussion('GAME-0002', { fetch: gh.f, cache: null });
assert.equal(gh.calls.length, 3, 'no cache: every call goes to GitHub');

// no PR for a GDP
gh = mockGithub();
d = await pr.loadPrDiscussion('GAME-0042', { fetch: gh.f, cache: fakeCache() });
assert.equal(d.status, 'no-pr'); assert.equal(d.pr, null);

// GitHub rate-limited or down: soft failure, never throws
gh = mockGithub({ fail: true });
cache = fakeCache();
d = await pr.loadPrDiscussion('GAME-0002', { fetch: gh.f, cache });
assert.equal(d.status, 'unavailable'); assert.equal(d.pr, null); assert.deepEqual(d.comments, []);
const n = gh.calls.length;
await pr.loadPrDiscussion('GAME-0002', { fetch: gh.f, cache });
assert.equal(gh.calls.length, n, 'failure is cached briefly so a rate limit is not hammered');
d = await pr.loadPrDiscussion('GAME-0002', { fetch: async () => { throw new Error('network down'); }, cache: null });
assert.equal(d.status, 'unavailable');

// prLinksFor: one cached index per repo serves the whole list; ids are matched by number in their own repo
gh = mockGithub(); cache = fakeCache();
const links = await pr.prLinksFor(['GAME-0002', 'GAME-0001', 'EVENT-0003', 'FEATURE-0001', 'GAME-0042', 'GDP-0003'], { fetch: gh.f, cache, token: 'test-only-token' });
assert.deepEqual(Object.keys(links).sort(), ['EVENT-0003', 'FEATURE-0001', 'GAME-0001', 'GAME-0002', 'GDP-0003']);
assert.deepEqual(links['GAME-0002'], { number: 2, url: 'https://github.com/itio-co/nes-gdp-game/pull/2', state: 'open' });
assert.equal(links['GAME-0001'].state, 'closed');
assert.equal(links['EVENT-0003'].url, 'https://github.com/itio-co/nes-gdp-event/pull/3');
assert.equal(gh.calls.length, 3, 'one pulls call per repo (game, event, feature)');
assert.deepEqual(await pr.prLinksFor(['GAME-0002'], { fetch: mockGithub({ fail: true }).f, cache: null }), {}, 'list works without GitHub');

console.log('ok gdpPr');
