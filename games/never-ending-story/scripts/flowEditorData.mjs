// Build-time compile of the flow editor data: case02.yaml + the world library (YAML-LD) become one JSON module,
// virtual:nes-editor-data, imported only by the editor entry (editor.html). No YAML parser ships to the browser.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const WORLD = path.join(ROOT, 'src/modules/world');
const CASES = [path.join(ROOT, 'src/modules/event-02/case02.yaml')];
const WORLD_DIRS = ['styles', 'characters', 'places', 'props', 'shots'];
const ID = 'virtual:nes-editor-data';

const read = (f) => parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''), { uniqueKeys: true });

/** { caseDoc, worldFiles: [{ path, doc }] } in the same shape loadWorld() returns. */
export function buildEditorData() {
  const worldFiles = [];
  for (const dir of WORLD_DIRS) {
    const d = path.join(WORLD, dir);
    if (!fs.existsSync(d)) continue;
    for (const name of fs.readdirSync(d).filter((f) => f.endsWith('.yaml')).sort()) worldFiles.push({ path: dir + '/' + name, doc: read(path.join(d, name)) });
  }
  return { caseDoc: read(CASES[0]), worldFiles };
}
export function sourceFiles() {
  const out = [...CASES];
  for (const dir of WORLD_DIRS) { const d = path.join(WORLD, dir); if (fs.existsSync(d)) for (const n of fs.readdirSync(d)) if (n.endsWith('.yaml')) out.push(path.join(d, n)); }
  return out;
}

export function flowEditorDataPlugin() {
  return {
    name: 'nesg-flow-editor-data',
    resolveId(id) { return id === ID ? '\0' + ID : null; },
    load(id) {
      if (id !== '\0' + ID) return null;
      for (const f of sourceFiles()) this.addWatchFile(f);
      return 'export default ' + JSON.stringify(buildEditorData()) + ';';
    },
  };
}
