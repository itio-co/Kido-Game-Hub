// Build src/modules/gdp/seeds.generated.ts from itio-co/nes-gdp markdown (frontmatter + Thai body).
// Source lives in a gitignored shallow clone (see scripts/gdp-sync.sh), not in this repo.
// Layout: gdp/GDP-NNNN-slug/GDP-NNNN-slug.md (companions beside it are ignored) or a flat GDP-NNNN-*.md.
// Scans <dir>/gdp/ when that folder exists, otherwise <dir> itself. Skips .gitkeep and README.md.
// The Worker bundles the generated file; D1 stays the source of truth (seeds never overwrite an edited row).
// Usage: node scripts/gdp-seeds.mjs [--check] [--allow-empty] [--dir <path>] [--out <path>]
//   --dir / GDP_DIR  clone root or the gdp/ folder (default: <game>/.gdp-src)
//   --out            seeds file to write or check (default: src/modules/gdp/seeds.generated.ts)
//   --allow-empty    write an empty GDP_SEEDS array; without this, zero proposals exit non-zero and do not write
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_DIR = path.join(ROOT, '.gdp-src');
export const DEFAULT_OUT = path.join(ROOT, 'src/modules/gdp/seeds.generated.ts');
const STATUSES = ['proposed', 'accepted', 'rejected', 'implemented', 'superseded'];
const TYPES = ['minigame', 'event', 'episode', 'mode', 'system'];
const LIST_KEYS = new Set(['modules', 'gdd_modules', 'source_wish_ids']);
const PROPOSAL_FILE = /^GDP-\d{4}-.+\.md$/;
const PROPOSAL_FOLDER = /^GDP-\d{4}-.+$/;
const SKIP_NAMES = new Set(['.gitkeep', 'README.md', '.git']);

function idFromName(name) {
  const m = /^(GDP-\d{4})-/.exec(name);
  return m ? m[1] : null;
}

/** If `dir` contains a `gdp/` subdirectory, scan that; otherwise scan `dir` itself. */
export function resolveSourceDir(dir = DEFAULT_DIR) {
  const sub = path.join(dir, 'gdp');
  if (fs.existsSync(sub) && fs.statSync(sub).isDirectory()) return sub;
  return dir;
}

/** Absolute paths of GDP proposal markdown files in `dir`, sorted by basename. Errors on duplicate ids. */
export function listProposalFiles(dir = DEFAULT_DIR) {
  dir = resolveSourceDir(dir);
  if (!fs.existsSync(dir)) return [];
  const found = new Map();

  const add = (id, filePath) => {
    const prev = found.get(id);
    if (prev) {
      throw new Error(`duplicate ${id}: ${path.relative(dir, prev)} and ${path.relative(dir, filePath)}`);
    }
    found.set(id, filePath);
  };

  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const ent of entries) {
    if (SKIP_NAMES.has(ent.name)) continue;
    if (ent.isFile() && PROPOSAL_FILE.test(ent.name)) {
      add(idFromName(ent.name), path.join(dir, ent.name));
      continue;
    }
    if (!ent.isDirectory() || !PROPOSAL_FOLDER.test(ent.name)) continue;
    const folderId = idFromName(ent.name);
    const folder = path.join(dir, ent.name);
    const names = fs.readdirSync(folder).filter((f) => !SKIP_NAMES.has(f) && PROPOSAL_FILE.test(f) && idFromName(f) === folderId);
    if (names.length === 0) throw new Error(`${ent.name}: missing ${folderId}-*.md proposal`);
    if (names.length > 1) throw new Error(`${ent.name}: multiple proposal files (${names.sort().join(', ')})`);
    add(folderId, path.join(folder, names[0]));
  }

  return [...found.values()].sort((a, b) => {
    const x = path.basename(a);
    const y = path.basename(b);
    return x < y ? -1 : x > y ? 1 : 0;
  });
}

/** Tiny frontmatter reader: `key: value` and `key: [a, b]` only. */
export function parseFrontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text.replace(/\r\n?/g, '\n'));
  if (!m) throw new Error('missing frontmatter');
  const meta = {};
  for (const line of m[1].split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const kv = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (!kv) throw new Error(`bad frontmatter line: ${line}`);
    const [, key, raw] = kv;
    const v = raw.trim();
    if (LIST_KEYS.has(key)) {
      const inner = /^\[(.*)\]$/.exec(v);
      if (!inner && v) throw new Error(`${key} must be [a, b]`);
      meta[key] = inner ? inner[1].split(',').map((s) => s.trim()).filter(Boolean) : [];
    } else meta[key] = v.replace(/^"(.*)"$/, '$1');
  }
  return { meta, body: m[2].replace(/^\n+/, '') };
}

export function seedOf(file, text) {
  const { meta, body } = parseFrontmatter(text);
  const fail = (msg) => { throw new Error(`${path.basename(file)}: ${msg}`); };
  if (!/^GDP-\d{4}$/.test(meta.id ?? '')) fail('id must be GDP-NNNN');
  if (!path.basename(file).startsWith(`${meta.id}-`)) fail('file name must start with the id');
  if (!meta.title) fail('title is required');
  if (!STATUSES.includes(meta.status)) fail(`status must be one of ${STATUSES.join(', ')}`);
  if (meta.type && !TYPES.includes(meta.type)) fail(`type must be one of ${TYPES.join(', ')}`);
  if (meta.status === 'superseded' && !/^GDP-\d{4}$/.test(meta.superseded_by ?? '')) fail('superseded needs superseded_by');
  if (meta.target_version && !/^\d+\.\d+\.\d+$/.test(meta.target_version)) fail('target_version must be X.Y.Z');
  const created = Date.parse(meta.created ?? '');
  if (!Number.isFinite(created)) fail('created must be an ISO date with offset');
  const seedRev = Number(meta.seed_rev);
  if (!Number.isInteger(seedRev) || seedRev < 1) fail('seed_rev must be a positive integer');
  for (const id of [...meta.modules ?? [], ...meta.gdd_modules ?? []]) if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)) fail(`bad module id ${id}`);
  for (const id of meta.source_wish_ids ?? []) if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) fail(`bad wish id ${id}`);
  return {
    id: meta.id,
    title: meta.title,
    status: meta.status,
    type: TYPES.includes(meta.type) ? meta.type : null,
    supersededBy: meta.status === 'superseded' ? meta.superseded_by : null,
    modules: meta.modules ?? [],
    gddModules: meta.gdd_modules ?? [],
    sourceWishIds: meta.source_wish_ids ?? [],
    targetVersion: meta.target_version || null,
    author: meta.author ?? '',
    createdAt: created,
    seedRev,
    body,
  };
}

export function loadSeeds(dir = DEFAULT_DIR) {
  const files = listProposalFiles(dir);
  const seeds = files.map((f) => seedOf(f, fs.readFileSync(f, 'utf8')));
  const ids = new Set();
  for (const s of seeds) {
    if (ids.has(s.id)) throw new Error(`duplicate ${s.id}`);
    ids.add(s.id);
  }
  return seeds;
}

export function render(dir = DEFAULT_DIR) {
  const seeds = loadSeeds(dir);
  return `// Generated by scripts/gdp-seeds.mjs from itio-co/nes-gdp. Do not edit; edit the markdown in that repo and re-run scripts/gdp-sync.sh.
import type { GdpStatus } from './statuses';

export type GdpSeed = {
  id: string;
  title: string;
  status: GdpStatus;
  type: 'minigame' | 'event' | 'episode' | 'mode' | 'system' | null;
  supersededBy: string | null;
  modules: string[];
  gddModules: string[];
  sourceWishIds: string[];
  targetVersion: string | null;
  author: string;
  createdAt: number;
  seedRev: number;
  body: string;
};

export const GDP_SEEDS: GdpSeed[] = ${JSON.stringify(seeds, null, 2)};
`;
}

export function parseCli(argv = process.argv, env = process.env) {
  const args = {
    check: false,
    allowEmpty: false,
    dir: env.GDP_DIR ? path.resolve(env.GDP_DIR) : DEFAULT_DIR,
    out: DEFAULT_OUT,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check') args.check = true;
    else if (a === '--allow-empty') args.allowEmpty = true;
    else if (a === '--dir') {
      const v = argv[++i];
      if (!v) throw new Error('--dir needs a path');
      args.dir = path.resolve(v);
    } else if (a === '--out') {
      const v = argv[++i];
      if (!v) throw new Error('--out needs a path');
      args.out = path.resolve(v);
    } else {
      throw new Error(`unknown argument: ${a}`);
    }
  }
  return args;
}

export function emptySourceMessage(dir) {
  const scan = resolveSourceDir(dir);
  return `no GDP proposals found in ${scan} (clone itio-co/nes-gdp with scripts/gdp-sync.sh, or pass --dir; use --allow-empty to write an empty seeds file). Leaving seeds file unchanged.`;
}

export function run(argv = process.argv, env = process.env) {
  const opts = parseCli(argv, env);
  const files = listProposalFiles(opts.dir);
  if (files.length === 0 && !opts.allowEmpty) {
    console.error(emptySourceMessage(opts.dir));
    return 1;
  }
  const next = render(opts.dir);
  if (opts.check) {
    const cur = fs.existsSync(opts.out) ? fs.readFileSync(opts.out, 'utf8') : '';
    if (cur !== next) {
      console.error(`seeds file is stale: run scripts/gdp-sync.sh (or node scripts/gdp-seeds.mjs --dir …)`);
      return 1;
    }
    console.log('ok gdp seeds in sync');
    return 0;
  }
  fs.mkdirSync(path.dirname(opts.out), { recursive: true });
  fs.writeFileSync(opts.out, next);
  console.log(`wrote ${path.relative(ROOT, opts.out)}`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  process.exit(run());
}
