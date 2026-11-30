/** Every module with ruleset.json must include an entry for its current module.json version. */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../src/modules', import.meta.url));
const missing = [];
for (const name of readdirSync(root)) {
  const dir = join(root, name);
  const ruleset = join(dir, 'ruleset.json');
  const mod = join(dir, 'module.json');
  if (!existsSync(ruleset) || !existsSync(mod)) continue;
  const version = JSON.parse(readFileSync(mod, 'utf8')).version;
  const data = JSON.parse(readFileSync(ruleset, 'utf8'));
  if (data && typeof data === 'object' && !(version in data)) {
    missing.push(`${name} ${version} not in ruleset.json (have ${Object.keys(data).join(', ')})`);
  }
}
assert.equal(missing.length, 0, missing.join('\n'));
console.log('moduleRulesets: ok (current version present for every ruleset.json)');
