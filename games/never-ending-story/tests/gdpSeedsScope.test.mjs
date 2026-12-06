// nes-pbac: the committed seeds bundle holds GAME GDPs only. Event and feature GDPs are private: they are never rendered into
// TypeScript, never committed, and reach D1 through the gitignored SQL that gdp-sync.sh writes (or the API). Run by `npm test`.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// ---- 1. the committed file
const committed = readFileSync('src/modules/gdp/seeds.generated.ts', 'utf8');
const ids = [...committed.matchAll(/^\s*"id": "([^"]+)"/gm)].map((m) => m[1]);
assert.ok(ids.length >= 1, 'the committed seeds are not empty');
const nonGame = ids.filter((id) => !/^GAME-\d{4}$/.test(id));
assert.deepEqual(nonGame, [], `non-GAME ids in the committed seeds: ${nonGame.join(', ')}`);
const legacyMap = JSON.parse(readFileSync('src/modules/gdp/legacyIds.json', 'utf8'));
const legacyIds = [...committed.matchAll(/^\s*"legacyId": "([^"]+)"/gm)].map((m) => m[1]);
for (const old of legacyIds) assert.match(legacyMap[old] ?? '', /^GAME-\d{4}$/, `${old} is a game GDP in the legacy map`);
assert.ok(!/"id": "(?:EVENT|FEATURE|INFRA)-/.test(committed) && !/"kind": "(?:event|feature|infra)"/.test(committed));
// every private legacy id (event/feature) is absent as an id or legacyId
for (const [old, next] of Object.entries(legacyMap)) {
  if (!next.startsWith('GAME-')) assert.ok(!committed.includes(`"id": "${old}"`) && !committed.includes(`"legacyId": "${old}"`), `${old} (${next}) must not be committed`);
}

// ---- 2. the generator refuses to render a non-GAME id as TypeScript
const proposal = (id, title) => `---\nid: ${id}\ntitle: ${title}\ntype: event\nstatus: proposed\nmodules: []\ngdd_modules: []\nsource_wish_ids: []\ncreated: 2026-12-06T12:00:00+07:00\nseed_rev: 1\n---\n\n# ${title}\n\nPrivate body with a secret-ish line used only in this fixture.\n`;
const run = (args) => spawnSync(process.execPath, ['scripts/gdp-seeds.mjs', ...args], { encoding: 'utf8' });
const tmp = mkdtempSync(path.join(tmpdir(), 'gdp-scope-'));
try {
  for (const [dir, id] of [['event', 'EVENT-0001'], ['feature', 'FEATURE-0001'], ['infra', 'INFRA-0001'], ['game', 'GAME-0001']]) {
    mkdirSync(path.join(tmp, dir, 'gdp', `${id}-fixture`), { recursive: true });
    writeFileSync(path.join(tmp, dir, 'gdp', `${id}-fixture`, `${id}-fixture.md`), proposal(id, `${dir} fixture`));
  }
  // nes-infra is not a GDP repo: an INFRA- id is rejected in every mode
  for (const args of [['--out', path.join(tmp, 'infra.ts')], ['--sql', path.join(tmp, 'infra.sql')]]) assert.notEqual(run(['--dir', path.join(tmp, 'infra'), ...args]).status, 0, `INFRA ids are refused (${args[0]})`);
  for (const dir of ['event', 'feature']) {
    const out = path.join(tmp, `${dir}.ts`);
    const r = run(['--dir', path.join(tmp, dir), '--out', out]);
    assert.notEqual(r.status, 0, `${dir}: TypeScript output must be refused`);
    assert.match(r.stderr, /only GAME|game GDPs only|not .*game|GAME/i, r.stderr);
    assert.throws(() => statSync(out), /ENOENT/, `${dir}: nothing was written`);
    const sqlOut = path.join(tmp, `${dir}.sql`);
    const s = run(['--dir', path.join(tmp, dir), '--sql', sqlOut]);
    assert.equal(s.status, 0, s.stderr);
    assert.equal(statSync(sqlOut).mode & 0o777, 0o600, `${dir}: the SQL file is mode 600`);
    const sql = readFileSync(sqlOut, 'utf8');
    assert.match(sql, new RegExp(`INSERT INTO gdp_proposals`));
    assert.ok(sql.includes(`${dir.toUpperCase()}-0001`) && sql.includes(`'${dir}'`), `${dir}: kind and id in the SQL`);
  }
  const g = run(['--dir', path.join(tmp, 'game'), '--out', path.join(tmp, 'game.ts')]);
  assert.equal(g.status, 0, g.stderr);
  assert.ok(readFileSync(path.join(tmp, 'game.ts'), 'utf8').includes('"GAME-0001"'));
  // an empty private repo (or no repo yet) is fine in SQL mode with --allow-empty
  mkdirSync(path.join(tmp, 'empty'));
  const e = run(['--dir', path.join(tmp, 'empty'), '--allow-empty', '--sql', path.join(tmp, 'empty.sql')]);
  assert.equal(e.status, 0, e.stderr);
  // a legacy id outside the map is a game GDP; a GDP file whose id/prefix is wrong is rejected
  mkdirSync(path.join(tmp, 'bad', 'gdp'), { recursive: true });
  writeFileSync(path.join(tmp, 'bad', 'gdp', 'GAME-0002-x.md'), proposal('GAME-0003', 'mismatch'));
  assert.notEqual(run(['--dir', path.join(tmp, 'bad'), '--out', path.join(tmp, 'bad.ts')]).status, 0, 'file name and id must agree');
} finally { rmSync(tmp, { recursive: true, force: true }); }

// ---- 3. gdp-sync.sh: argument handling, no network
const sh = (args) => spawnSync('bash', ['scripts/gdp-sync.sh', ...args], { encoding: 'utf8', env: { ...process.env, GDP_GITHUB_TOKEN: '', GH_TOKEN: '', GITHUB_TOKEN: '' } });
assert.equal(sh(['--kinds', 'nope']).status, 2, 'unknown kind');
assert.equal(sh(['--bogus']).status, 2, 'unknown flag');
const script = readFileSync('scripts/gdp-sync.sh', 'utf8');
for (const repo of ['itio-co/nes-gdp-game', 'itio-co/nes-gdp-event', 'itio-co/nes-gdp-feature']) assert.ok(script.includes(repo), `${repo} is synced`);
assert.ok(!/\[infra\]=|INFRA/.test(script), 'nes-infra is not a GDP repo and is never synced');
assert.equal(sh(['--kinds', 'infra']).status, 2, 'infra is not a GDP kind');
assert.ok(script.includes('GDP_GITHUB_TOKEN') && !/GDP_GITHUB_TOKEN=['"][A-Za-z0-9_]{10,}/.test(script), 'the token is read from the environment by name');
assert.ok(!/echo[^\n]*\$TOKEN|printf[^\n]*\$TOKEN[^\n]*>&?2?\s*$/m.test(script.replace(/basic="\$\(printf[^\n]*\)"/, '')), 'the token is never echoed');
assert.ok(readFileSync('../../.gitignore', 'utf8').includes('games/never-ending-story/.gdp-out'), 'private seed SQL is gitignored');
assert.equal(execFileSync('git', ['check-ignore', '-q', '.gdp-out/event-seeds.sql']).length, 0, 'git ignores .gdp-out');
console.log('ok gdp seeds scope');
