// Every minigame, lab games included, registers with minigame-core, mounts through MinigameHost and reports
// finished rounds through publishResult. Games are discovered from module.json and lab.ts, so a new game that
// skips the core fails here.
//   node tests/minigameCoreUnify.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readManifests } from '../scripts/modules.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** Books is a library with no rounds. */
const NO_ROUNDS = new Set(['books']);
/** Games whose rounds are finished by another module on their behalf. */
const DELEGATED = {
  stirfry: 'src/modules/rhythm/RhythmGame.svelte',
  crossword: 'src/modules/event-core/session.svelte.ts',
  jigsaw: 'src/modules/event-core/session.svelte.ts',
  slide: 'src/modules/event-core/session.svelte.ts',
};
const REPORTS = /\b(publishResult|submitFinishedRun)\(/;
/** event-core reports through minigame-core's reportWin. */
const DELEGATED_REPORTS = /\b(publishResult|submitFinishedRun|reportWin)\(/;

function sources(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.(ts|svelte)$/.test(e.name) ? [p] : [];
  });
}

const games = readManifests().filter((m) =>
  ['minigame', 'pack', 'engine'].includes(m.kind) || m.tags?.isLab === true || fs.existsSync(path.join(m.dir, 'lab.ts')));
assert.ok(games.length >= 19, `expected every minigame, found ${games.length}`);

for (const m of [...games, ...readManifests().filter((x) => x.id === 'challenge')]) {
  const files = sources(m.dir).map((f) => ({ f, s: strip(fs.readFileSync(f, 'utf8')) }));
  const all = files.map((x) => x.s).join('\n');
  const def = files.find((x) => /\bdefineMinigame\(\{/.test(x.s));
  assert.ok(def, `${m.id}: register with defineMinigame from minigame-core`);
  const id = def.s.match(/defineMinigame\(\{\s*id:\s*([^,]+),/)?.[1]?.trim();
  const resolved = id === 'GAME_ID' ? def.s.match(/GAME_ID\s*=\s*'([^']+)'/)?.[1] : id?.replace(/'/g, '');
  assert.equal(resolved, m.id, `${m.id}: defineMinigame id must be the module id`);
  if (fs.existsSync(path.join(m.dir, 'lab.ts'))) {
    // The standalone lab bundle starts at lab.ts, so the registration must be reachable from it.
    const base = path.basename(def.f, '.ts');
    assert.ok(base === 'lab' || files.some((x) => x.f.endsWith('.svelte') && new RegExp(`from '\\./${base}(\\.ts)?'`).test(x.s)),
      `${m.id}: defineMinigame must load with lab.ts`);
  }
  if (NO_ROUNDS.has(m.id)) continue;
  const reporter = DELEGATED[m.id] ? strip(read(DELEGATED[m.id])) : all;
  assert.match(reporter, DELEGATED[m.id] ? DELEGATED_REPORTS : REPORTS, `${m.id}: report finished rounds through publishResult`);
}

// One result path: only resultEvent.ts records a first clear.
for (const f of sources(path.join(ROOT, 'src'))) {
  if (f.includes(path.join('modules', 'minigame-core'))) continue;
  assert.doesNotMatch(strip(fs.readFileSync(f, 'utf8')), /\brecordClear\(/, `${path.relative(ROOT, f)}: use publishResult, not recordClear`);
}
assert.match(strip(read('src/modules/minigame-core/resultEvent.ts')), /recordClear\(event\.game, event\.won\)/);
assert.doesNotMatch(strip(read('src/modules/minigame-core/report.ts')), /recordClear\(/);
assert.doesNotMatch(strip(read('src/modules/minigame-core/resultEvent.ts')), /streak/i, 'streak is not wired into the result path');

// Every mount goes through MinigameHost.
const app = read('src/App.svelte');
for (const view of ['<ChallengeView', '<ActiveHubGame', '<LabView', '<BooksGame']) {
  const at = app.indexOf(view);
  assert.ok(at > 0, view);
  const before = app.slice(0, at);
  assert.ok(before.lastIndexOf('<MinigameHost') > before.lastIndexOf('</MinigameHost>'), `${view} mounts inside MinigameHost`);
}
assert.match(read('src/modules/event-core/Minigames.svelte'), /<MinigameHost embedded[\s\S]*<CrosswordBoard[\s\S]*<\/MinigameHost>/);
assert.match(read('src/modules/event-02/Case02View.svelte'), /<MinigameHost embedded[\s\S]*<StirfryGrandmaStage[\s\S]*<ConnectingStarStage[\s\S]*<\/MinigameHost>/);

console.log(`ok minigame-core covers ${games.length} games`);
