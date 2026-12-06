#!/usr/bin/env bash
# Shallow-clone or update the GDP repos into .gdp-src/<kind>/ (gitignored, no submodule) and generate seeds.
#   game    https://github.com/itio-co/nes-gdp-game     public   -> src/modules/gdp/seeds.generated.ts (the ONLY committed seeds)
#   event   https://github.com/itio-co/nes-gdp-event    private  -> .gdp-out/event-seeds.sql   (gitignored, mode 600)
#   feature https://github.com/itio-co/nes-gdp-feature  private  -> .gdp-out/feature-seeds.sql
#   infra   https://github.com/itio-co/nes-infra        private  -> .gdp-out/infra-seeds.sql   (a_god only in the app)
# Private seeds are never rendered into TypeScript or committed: apply the .sql at deploy time (D1), or let NEVER GDP post them to the API.
#
# Usage: scripts/gdp-sync.sh [--kinds game,event,feature,infra] [--ref <kind>=<ref>]... [--open-prs] [--strict]
#                            [--check] [--allow-empty] [--out <seeds.ts>]
#   --kinds       default: game,event,feature,infra. Private kinds are skipped with a notice when the repo is missing, empty,
#                 or no token can read it (use --strict to fail instead). GAME is always required unless excluded by --kinds.
#   --ref         ref per kind (default main). A pull-request ref such as refs/pull/4/head is valid. Env GDP_<KIND>_REF also works.
#   --open-prs    also take gdp/<PREFIX>-*/ folders from every open pull-request head (GDPs live on PR branches until merged);
#                 a folder already on the base ref wins.
#   --check/--allow-empty/--out apply to the game TypeScript seeds only.
# Auth for private repos, by NAME only (never printed): env GDP_GITHUB_TOKEN, else `gh auth token` when gh is logged in.
# The token is handed to git through GIT_CONFIG_* environment variables, so it never appears in a command line or in the output.
set -euo pipefail
set +x
export GIT_TERMINAL_PROMPT=0

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
KINDS="game,event,feature,infra"
STRICT=0
OPEN_PRS=0
GAME_ARGS=()
declare -A REFS=()
declare -A REPOS=([game]=itio-co/nes-gdp-game [event]=itio-co/nes-gdp-event [feature]=itio-co/nes-gdp-feature [infra]=itio-co/nes-infra)
declare -A PREFIX=([game]=GAME [event]=EVENT [feature]=FEATURE [infra]=INFRA)

while [[ $# -gt 0 ]]; do
  case "$1" in
    --kinds) KINDS="$2"; shift 2 ;;
    --ref) REFS["${2%%=*}"]="${2#*=}"; shift 2 ;;
    --open-prs) OPEN_PRS=1; shift ;;
    --strict) STRICT=1; shift ;;
    --check|--allow-empty) GAME_ARGS+=("$1"); shift ;;
    --out) GAME_ARGS+=("$1" "$2"); shift 2 ;;
    -*) echo "unknown argument: $1" >&2; exit 2 ;;
    *) REFS[game]="$1"; shift ;; # back-compat: a bare ref is the game ref
  esac
done

TOKEN="${GDP_GITHUB_TOKEN:-}"
if [[ -z "$TOKEN" ]] && command -v gh >/dev/null 2>&1; then
  TOKEN="$(gh auth token 2>/dev/null || true)"
fi

# git with the token only when the repo is private. The header lives in the environment, not in argv.
git_for() {
  local kind="$1"; shift
  if [[ "$kind" != game && -n "$TOKEN" ]]; then
    local basic; basic="$(printf 'x-access-token:%s' "$TOKEN" | base64 -w0)"
    GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0="http.https://github.com/.extraheader" GIT_CONFIG_VALUE_0="Authorization: Basic ${basic}" git "$@"
  else
    git "$@"
  fi
}

skip() { # skip <kind> <why>
  if [[ "$STRICT" == 1 || "$1" == game ]]; then echo "gdp-sync: $1: $2" >&2; return 1; fi
  echo "gdp-sync: $1: $2; skipped" >&2
  return 0
}

# Returns 0 when .gdp-src/<kind> now holds a checkout (possibly without any GDP yet), 1 when it could not be read.
sync_kind() {
  local kind="$1" repo="${REPOS[$1]}" ref
  ref="${REFS[$kind]:-${!GDP_REF_VAR:-main}}"
  local src="$ROOT/.gdp-src/$kind"
  if [[ "$kind" != game && -z "$TOKEN" ]]; then skip "$kind" "no token (set GDP_GITHUB_TOKEN or run gh auth login)"; return 1; fi
  rm -rf "$src"; mkdir -p "$src"
  git -C "$src" init -q
  git -C "$src" remote add origin "https://github.com/$repo.git"
  if ! git_for "$kind" -c advice.detachedHead=false -C "$src" fetch -q --depth 1 origin "$ref" 2>/dev/null; then
    if git_for "$kind" -C "$src" ls-remote --exit-code origin >/dev/null 2>&1; then
      echo "gdp-sync: $kind: ref $ref not found (repo empty?); using no GDPs from the base ref" >&2
    else
      skip "$kind" "repo $repo is missing or not readable with this token"; return 1
    fi
  else
    git -c advice.detachedHead=false -C "$src" checkout -q --force --detach FETCH_HEAD
  fi
  if [[ "$OPEN_PRS" == 1 ]]; then
    local pr
    while read -r pr; do
      [[ -n "$pr" ]] || continue
      git_for "$kind" -C "$src" fetch -q --depth 1 origin "$pr" 2>/dev/null || continue
      git -C "$src" archive FETCH_HEAD gdp 2>/dev/null | tar -x -C "$src" --skip-old-files 2>/dev/null || true
    done < <(git_for "$kind" -C "$src" ls-remote origin 'refs/pull/*/head' 2>/dev/null | awk '{print $2}')
  fi
  return 0
}

IFS=',' read -r -a WANT <<<"$KINDS"
status=0
for kind in "${WANT[@]}"; do
  [[ -n "${REPOS[$kind]:-}" ]] || { echo "unknown kind: $kind" >&2; exit 2; }
  upper="${kind^^}"; GDP_REF_VAR="GDP_${upper}_REF"
  if ! sync_kind "$kind"; then
    [[ "$kind" == game || "$STRICT" == 1 ]] && status=1
    continue
  fi
  if [[ "$kind" == game ]]; then
    node "$ROOT/scripts/gdp-seeds.mjs" --dir "$ROOT/.gdp-src/game" "${GAME_ARGS[@]}" || status=1
  else
    mkdir -p "$ROOT/.gdp-out"; chmod 700 "$ROOT/.gdp-out"
    node "$ROOT/scripts/gdp-seeds.mjs" --dir "$ROOT/.gdp-src/$kind" --allow-empty --sql "$ROOT/.gdp-out/$kind-seeds.sql" || status=1
  fi
done
exit "$status"
