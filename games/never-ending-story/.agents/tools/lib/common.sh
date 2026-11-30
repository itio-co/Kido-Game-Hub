#!/usr/bin/env bash
# Shared helpers for NES ship scripts. Never print env secrets.
set -euo pipefail

NES_TOOLS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
GAME_REL="games/never-ending-story"
PROD_WORKER="nes-game"
PROD_URL="https://games.itio.space/never/"
AUTHOR_NAME="itio-kido"
AUTHOR_EMAIL="itio-kido@users.noreply.github.com"
# Prod KV / D1 ids are already published in docs/deploy-cloudflare.md.
PROD_KV_ID="fd398000ddb740198d25474d340f9d13"
PROD_D1_ID="65eaf360-4c9b-4a55-a8ec-e4d0be0e9d18"
FORBIDDEN_WORKERS_RE='(^nes-game-dev$|dev$|/dev/)'

die() { printf 'error: %s\n' "$*" >&2; exit 1; }
log() { printf '%s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }

# Do not dump the environment. If a value looks like a secret, refuse to print it.
is_secret_name() {
  local n="${1^^}"
  [[ "$n" == *TOKEN* || "$n" == *PASSWORD* || "$n" == *SECRET* || "$n" == *API_KEY* || "$n" == *APIKEY* ]]
}

assert_not_secret_value() {
  # Called before printing a user-supplied string; never used on env lookups.
  local v="$1"
  if [[ "$v" == *MESHY* || "$v" == *TRIPO* || "$v" == *GOD_ADMIN_PASSWORD* || "$v" == *STREAK_TOKEN_KEY* || "$v" == *GH_NEW_TOKEN* || "$v" == *GITLAB_TOKEN* || "$v" == *WISH_GRANT_TOKEN* || "$v" == nessa_* ]]; then
    die "refusing to print a value that looks like a secret name"
  fi
}

require_prod_worker() {
  local target="${1:-}"
  [[ -n "$target" ]] || die "worker target is required"
  if [[ "$target" != "$PROD_WORKER" ]] || [[ "$target" =~ $FORBIDDEN_WORKERS_RE ]]; then
    die "refusing worker target '$target' (prod is ${PROD_WORKER} only; never nes-game-dev)"
  fi
}

# Scratch dir for handoff tarballs and live-check output.
# Override with NES_WORK_DIR. On the itio box this is typically /workspace.
default_work_dir() {
  if [[ -n "${NES_WORK_DIR:-}" ]]; then
    printf '%s\n' "$NES_WORK_DIR"
    return
  fi
  if [[ -d /workspace && -w /workspace ]]; then
    printf '%s\n' /workspace
    return
  fi
  printf '%s\n' "$NES_TOOLS_DIR/work"
}

repo_root() {
  local hint="${1:-${NES_REPO:-}}"
  if [[ -n "$hint" ]]; then
    git -C "$hint" rev-parse --show-toplevel
    return
  fi
  if git rev-parse --show-toplevel >/dev/null 2>&1; then
    git -C "$(git rev-parse --show-toplevel)" rev-parse --show-toplevel
    return
  fi
  # These tools live at games/never-ending-story/.agents/tools — walk up from there.
  local d="$NES_TOOLS_DIR"
  while [[ -n "$d" && "$d" != "/" ]]; do
    if [[ -e "$d/.git" && -d "$d/$GAME_REL" ]]; then
      git -C "$d" rev-parse --show-toplevel
      return
    fi
    d="$(dirname "$d")"
  done
  if [[ -n "${NES_REPO_FALLBACK:-}" && -e "${NES_REPO_FALLBACK}/.git" ]]; then
    git -C "$NES_REPO_FALLBACK" rev-parse --show-toplevel
    return
  fi
  # Legacy box default, if present.
  if [[ -d /workspace/kgh/.git ]]; then
    git -C /workspace/kgh rev-parse --show-toplevel
    return
  fi
  die "cannot find the Kido-Game-Hub repo (pass --repo or set NES_REPO)"
}

game_dir() {
  local repo="$1"
  local d="$repo/$GAME_REL"
  [[ -d "$d" ]] || die "game dir not found: $d"
  printf '%s\n' "$d"
}

bangkok_now() {
  TZ=Asia/Bangkok date '+%Y-%m-%d %H:%M:%S UTC+7'
}

tree_of() {
  git -C "$1" rev-parse "${2}^{tree}"
}

sha_of() {
  git -C "$1" rev-parse "${2}^{commit}"
}
