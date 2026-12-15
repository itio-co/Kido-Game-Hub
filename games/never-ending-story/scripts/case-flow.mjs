#!/usr/bin/env node
// case-flow CLI (authoring only, never part of the build or the game).
//   node --experimental-strip-types scripts/case-flow.mjs validate <case.yaml> [--world <dir>]   check a case; its place/view/prop/ref ids are resolved in the world library
//   node --experimental-strip-types scripts/case-flow.mjs world [<dir>] [--missing]              check the world library (cross-file ids, asset files, gen prompts) and print counts
//   node --experimental-strip-types scripts/case-flow.mjs docs <case.yaml>                       print generated markdown
//   node --experimental-strip-types scripts/case-flow.mjs docs <case.yaml> --md <doc.md> [--write]
//        splice the generated block between the <!-- generated:case.yaml --> markers of <doc.md>; prints the result, --write saves it
// The world library defaults to src/modules/world.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../src/modules/case-flow/yaml.ts';
import { validateCase, hasErrors } from '../src/modules/case-flow/validate.ts';
import { generateCaseMarkdown, spliceGenerated } from '../src/modules/case-flow/docs.ts';
import { loadWorld, validateWorld, indexWorld, worldStats, resolveContext } from '../src/modules/world/index.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const [cmd, ...rest] = argv;
const usage = () => { console.error('usage: case-flow.mjs validate <case.yaml> [--world <dir>] | world [<dir>] [--missing] | docs <case.yaml> [--md <doc.md> [--write]]'); process.exit(2); };
if (!cmd) usage();
const opt = (name) => { const i = rest.indexOf(name); return i < 0 ? undefined : rest[i + 1]; };
const assetExists = (p) => fs.existsSync(path.join(ROOT, p));
function readWorld(dir) {
  const files = loadWorld({ list: (d) => fs.readdirSync(path.join(dir, d)), read: (p) => fs.readFileSync(path.join(dir, p), 'utf8') }, parseYaml);
  return { files, index: indexWorld(files) };
}
const report = (issues) => { for (const i of issues) console.error(i.level + ': ' + i.path + ': ' + i.message); const errs = issues.filter((i) => i.level === 'error').length; console.log(errs + ' error(s), ' + (issues.length - errs) + ' warning(s)'); return errs; };

if (cmd === 'world') {
  const dir = path.resolve(rest.find((a) => !a.startsWith('--')) ?? path.join(ROOT, 'src/modules/world'));
  let w;
  try { w = readWorld(dir); } catch (e) { console.error(String(e.message ?? e)); process.exit(1); }
  const issues = validateWorld(w.files, { assetExists });
  const ctxFile = path.join(dir, 'context.yaml');
  if (!fs.existsSync(ctxFile)) issues.push({ level: 'error', path: 'context.yaml', message: 'missing shared context file' });
  else if (typeof resolveContext('./context.yaml', (r) => parseYaml(fs.readFileSync(path.join(dir, r), 'utf8')))['@base'] !== 'string') issues.push({ level: 'error', path: 'context.yaml', message: 'shared context has no @base' });
  const errs = report(issues);
  const st = worldStats(w.index);
  console.log(JSON.stringify({ ...st, missing: undefined }, null, 2));
  if (rest.includes('--missing')) for (const m of st.missing) console.log('no prompt: ' + m);
  process.exit(errs ? 1 : 0);
}

const file = rest[0];
if (!file) usage();
let doc;
try { doc = parseYaml(fs.readFileSync(file, 'utf8')); } catch (e) { console.error(String(e.message ?? e)); process.exit(1); }
let world;
try { world = readWorld(path.resolve(opt('--world') ?? path.join(ROOT, 'src/modules/world'))).index; } catch (e) { console.error('world library not loaded: ' + String(e.message ?? e)); }
const issues = validateCase(doc, world);
if (cmd === 'validate') process.exit(report(issues) ? 1 : 0);
for (const i of issues) console.error(i.level + ': ' + i.path + ': ' + i.message);
if (cmd !== 'docs') usage();
if (hasErrors(issues)) { console.error('not generating docs: the case has errors'); process.exit(1); }
const gen = generateCaseMarkdown(doc, world);
const mdAt = rest.indexOf('--md');
if (mdAt < 0) { process.stdout.write(gen); process.exit(0); }
const mdFile = rest[mdAt + 1];
if (!mdFile) usage();
const out = spliceGenerated(fs.readFileSync(mdFile, 'utf8'), gen);
if (rest.includes('--write')) fs.writeFileSync(mdFile, out); else process.stdout.write(out);
