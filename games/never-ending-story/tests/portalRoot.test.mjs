// A component that MOVES its own DOM node (host.appendChild(node)) must keep that node as the only node of its
// enclosing block/fragment. Svelte destroys a block by walking nextSibling from its first node to its last; when the
// last node was moved away the walk never ends and deletes every later sibling in the old parent. That blanked the
// Uncle Mek scene after a Crossword win → Continue (story nes-crossword-win-blank-screen; WinResultDialog had a
// top-level `{#if clearPage}` next to the portaled scrim).
//   node tests/portalRoot.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'svelte/compiler';

const SRC = new URL('../src', import.meta.url).pathname;

function* walkFiles(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* walkFiles(full);
    else if (name.endsWith('.svelte')) yield full;
  }
}

const significant = (nodes) => (nodes ?? []).filter((n) => !(n.type === 'Text' && !n.data.trim()) && n.type !== 'Comment');

/** Child lists (fragments) of every block/element in the template, with the node that owns bind:this={name}. */
function findParentFragment(fragment, name) {
  const nodes = fragment.nodes ?? [];
  for (const node of nodes) {
    if (node.attributes?.some((a) => a.type === 'BindDirective' && a.name === 'this' && a.expression?.name === name)) return nodes;
  }
  for (const node of nodes) {
    for (const child of [node.fragment, node.consequent, node.alternate, node.body, node.fallback, node.pending, node.then, node.catch]) {
      if (child?.nodes) {
        const found = findParentFragment(child, name);
        if (found) return found;
      }
    }
  }
  return null;
}

let checked = 0;
for (const file of walkFiles(SRC)) {
  const source = readFileSync(file, 'utf8');
  const moved = [...source.matchAll(/const node = (\w+);[\s\S]{0,300}?\.appendChild\(node\)/g)].map((m) => m[1]);
  if (!moved.length) continue;
  const ast = parse(source, { modern: true });
  for (const name of moved) {
    const siblings = findParentFragment(ast.fragment, name);
    assert.ok(siblings, `${file}: no element bound with bind:this={${name}}`);
    assert.equal(significant(siblings).length, 1, `${file}: portaled node "${name}" must be the only node of its block (found ${significant(siblings).map((n) => n.type).join(', ')})`);
    checked += 1;
  }
}
assert.ok(checked >= 3, `expected to check the portaled dialogs, checked ${checked}`);
console.log(`portalRoot: ${checked} portaled nodes are sole roots of their blocks`);
