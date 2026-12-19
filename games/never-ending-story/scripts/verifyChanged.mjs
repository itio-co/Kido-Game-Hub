#!/usr/bin/env node
/**
 * Module-scoped verify runner (Q5).
 *
 * When changed files are strictly inside one or more standalone incremental modules
 * (and/or their module-specific tests), runs:
 *   1) make check (packages + svelte-check + validate + check:modules)
 *   2) ONLY the tests matching the changed module(s) (+ incremental module build tests)
 *   3) incremental make build
 *
 * When core, shared packages, build scripts, worker, or non-module files changed,
 * falls back to full `make verify`.
 *
 * Usage:
 *   node scripts/verifyChanged.mjs [--base <gitRef>] [--files <a,b,c>] [--dry-run]
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listIncrementalModules } from './buildModules.mjs';

const NES_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(NES_ROOT, '../..');
const MODULE_PATH_RE = /^(?:games\/never-ending-story\/)?src\/modules\/([^/]+)\//;
const TEST_PATH_RE = /^(?:games\/never-ending-story\/)?tests\/([^/]+)$/;

function camelOf(id) {
  return id.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
}

/**
 * Return candidate name tokens used to match test filenames to a module id.
 * e.g. 'squirrel-go-nuts' -> ['squirrel-go-nuts', 'squirrelgonuts', 'squirrelnuts']
 */
export function moduleTokens(id) {
  const lower = id.toLowerCase();
  const compact = lower.replace(/-/g, '');
  const tokens = new Set([lower, compact, camelOf(lower).toLowerCase()]);
  if (lower === 'squirrel-go-nuts') tokens.add('squirrelnuts');
  return [...tokens];
}

function testFileOwner(fileName, incrementalIds) {
  const stem = fileName.toLowerCase().replace(/\.test\.(ts|mts|js|mjs)$/, '');
  for (const id of incrementalIds) {
    for (const tok of moduleTokens(id)) {
      if (stem === tok || stem.startsWith(tok)) return id;
    }
  }
  return null;
}

/**
 * Classify a list of repo-relative changed file paths.
 * Returns { mode: 'module-only' | 'full', modules: string[], reasons: string[] }.
 */
export function classifyChangedFiles(files, incrementalIds) {
  const clean = files.map((f) => f.trim().replace(/^\.\//, '')).filter(Boolean);
  if (!clean.length) return { mode: 'full', modules: [], reasons: ['no changed files detected'] };

  const incSet = new Set(incrementalIds);
  const touchedModules = new Set();
  const reasons = [];

  for (const file of clean) {
    const modMatch = MODULE_PATH_RE.exec(file);
    if (modMatch) {
      const modId = modMatch[1];
      if (!incSet.has(modId)) {
        reasons.push(`non-incremental module changed: ${modId} (${file})`);
      } else {
        touchedModules.add(modId);
      }
      continue;
    }
    const testMatch = TEST_PATH_RE.exec(file);
    if (testMatch) {
      const owner = testFileOwner(testMatch[1], incrementalIds);
      if (owner) {
        touchedModules.add(owner);
        continue;
      }
    }
    reasons.push(`core/shared/config file changed: ${file}`);
  }

  if (reasons.length || !touchedModules.size) {
    return { mode: 'full', modules: [...touchedModules].sort(), reasons };
  }
  return { mode: 'module-only', modules: [...touchedModules].sort(), reasons: [] };
}

/**
 * Filter package.json's `test` command chain to only commands relevant to `changedModules`
 * (always keeping tsc compilation + our incremental module tests).
 */
export function selectModuleTestCommands(testScript, changedModules) {
  const parts = testScript.split('&&').map((s) => s.trim()).filter(Boolean);
  const compileCmds = parts.filter((c) => c.startsWith('tsc '));
  const testCmds = parts.filter((c) => !c.startsWith('tsc '));

  const tokens = changedModules.flatMap((id) => moduleTokens(id));
  const matched = testCmds.filter((cmd) => {
    const lower = cmd.toLowerCase();
    if (lower.includes('incrementalmodules') || lower.includes('publishedgames')) return true;
    return tokens.some((tok) => lower.includes(tok));
  });

  return [...compileCmds, ...matched];
}

function detectChangedFiles(baseRef) {
  try {
    const unstaged = execFileSync('git', ['diff', '--name-only'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
    const staged = execFileSync('git', ['diff', '--cached', '--name-only'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
    const untracked = execFileSync('git', ['ls-files', '--others', '--exclude-standard'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
    const working = [...unstaged.split('\n'), ...staged.split('\n'), ...untracked.split('\n')].filter(Boolean);
    if (working.length) return [...new Set(working)];
    const ref = baseRef || 'HEAD~1';
    const diff = execFileSync('git', ['diff', '--name-only', `${ref}...HEAD`], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
    return diff ? diff.split('\n').filter(Boolean) : [];
  } catch {
    return [];
  }
}

function runCommand(cmd, args, cwd) {
  const res = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: false });
  if (res.status !== 0) process.exit(res.status ?? 1);
}

function runShell(command, cwd) {
  const res = spawnSync('sh', ['-c', command], { cwd, stdio: 'inherit' });
  if (res.status !== 0) process.exit(res.status ?? 1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  let baseRef = null;
  let filesArg = null;
  let dryRun = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--base') baseRef = args[++i];
    else if (args[i] === '--files') filesArg = args[++i];
    else if (args[i] === '--dry-run') dryRun = true;
  }

  const incrementalIds = listIncrementalModules(NES_ROOT).map((m) => m.id);
  const files = filesArg ? filesArg.split(',').filter(Boolean) : detectChangedFiles(baseRef);
  const plan = classifyChangedFiles(files, incrementalIds);

  const pkg = JSON.parse(fs.readFileSync(path.join(NES_ROOT, 'package.json'), 'utf8'));
  const selectedTests = plan.mode === 'module-only' ? selectModuleTestCommands(pkg.scripts.test, plan.modules) : [];

  if (plan.mode === 'module-only' && selectedTests.length <= 1) {
    plan.mode = 'full';
    plan.reasons.push('no module-specific test commands matched; falling back to full verify');
  }

  console.log(JSON.stringify({ mode: plan.mode, modules: plan.modules, reasons: plan.reasons, selectedTests: selectedTests.length }, null, 2));
  if (dryRun) process.exit(0);

  if (plan.mode === 'full') {
    runCommand('make', ['verify'], REPO_ROOT);
    process.exit(0);
  }

  runCommand('make', ['check'], REPO_ROOT);
  for (const cmd of selectedTests) {
    console.log(`[verify-changed] ${cmd}`);
    runShell(cmd, NES_ROOT);
  }
  runCommand('make', ['build'], REPO_ROOT);
}
