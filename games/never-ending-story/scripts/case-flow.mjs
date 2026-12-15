#!/usr/bin/env node
// case-flow CLI (authoring only, never part of the build or the game).
//   node --experimental-strip-types scripts/case-flow.mjs validate <case.yaml>
//   node --experimental-strip-types scripts/case-flow.mjs docs <case.yaml>            print generated markdown
//   node --experimental-strip-types scripts/case-flow.mjs docs <case.yaml> --md <doc.md> [--write]
//        splice the generated block between the <!-- generated:case.yaml --> markers of <doc.md>; prints the result, --write saves it
import fs from 'node:fs';
import { parseYaml } from '../src/modules/case-flow/yaml.ts';
import { validateCase, hasErrors } from '../src/modules/case-flow/validate.ts';
import { generateCaseMarkdown, spliceGenerated } from '../src/modules/case-flow/docs.ts';

const [cmd, file, ...rest] = process.argv.slice(2);
const usage = () => { console.error('usage: case-flow.mjs validate <case.yaml> | docs <case.yaml> [--md <doc.md> [--write]]'); process.exit(2); };
if (!cmd || !file) usage();
let doc;
try { doc = parseYaml(fs.readFileSync(file, 'utf8')); } catch (e) { console.error(String(e.message ?? e)); process.exit(1); }
const issues = validateCase(doc);
for (const i of issues) console.error(`${i.level}: ${i.path}: ${i.message}`);
if (cmd === 'validate') {
  const errs = issues.filter((i) => i.level === 'error').length;
  console.log(`${errs} error(s), ${issues.length - errs} warning(s)`);
  process.exit(hasErrors(issues) ? 1 : 0);
}
if (cmd !== 'docs') usage();
if (hasErrors(issues)) { console.error('not generating docs: the case has errors'); process.exit(1); }
const gen = generateCaseMarkdown(doc);
const mdAt = rest.indexOf('--md');
if (mdAt < 0) { process.stdout.write(gen); process.exit(0); }
const mdFile = rest[mdAt + 1];
if (!mdFile) usage();
const out = spliceGenerated(fs.readFileSync(mdFile, 'utf8'), gen);
if (rest.includes('--write')) fs.writeFileSync(mdFile, out); else process.stdout.write(out);
