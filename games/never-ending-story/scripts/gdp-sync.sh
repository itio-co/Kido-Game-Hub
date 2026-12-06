#!/usr/bin/env bash
# Shallow-clone or update https://github.com/itio-co/nes-gdp into .gdp-src/, then generate seeds.
# No git submodule: the clone is gitignored so a normal game-repo checkout stays offline-capable
# via the committed src/modules/gdp/seeds.generated.ts.
#
# Usage: scripts/gdp-sync.sh [ref] [--check] [--allow-empty] [--out <path>]
#   ref defaults to main. A pull-request ref such as refs/pull/4/head is valid.
# Extra args are passed to scripts/gdp-seeds.mjs (the script always sets --dir to the clone).
# Does not print credentials. Uses a public HTTPS clone; no token required.
set -euo pipefail
# Never prompt for credentials if the network requires auth; fail instead.
export GIT_TERMINAL_PROMPT=0
export GIT_CONFIG_COUNT="${GIT_CONFIG_COUNT:-0}"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/.gdp-src"
REPO="https://github.com/itio-co/nes-gdp.git"
REF="main"

if [[ $# -gt 0 && "$1" != -* ]]; then
  REF="$1"
  shift
fi

if [[ ! -d "$SRC/.git" ]]; then
  if [[ -e "$SRC" ]]; then
    rm -rf "$SRC"
  fi
  mkdir -p "$SRC"
  git -C "$SRC" init -q
  git -C "$SRC" remote add origin "$REPO"
else
  git -C "$SRC" remote set-url origin "$REPO"
fi

git -c advice.detachedHead=false -C "$SRC" fetch --depth 1 origin "$REF"
git -c advice.detachedHead=false -C "$SRC" checkout --force --detach FETCH_HEAD
git -C "$SRC" clean -fdq

exec node "$ROOT/scripts/gdp-seeds.mjs" --dir "$SRC" "$@"
