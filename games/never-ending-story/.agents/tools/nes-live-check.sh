#!/usr/bin/env bash
# Run NES production live checks: 390×844 screenshot + existing e2e specs.
# Both e2e scripts and the screenshot abort /api/, so no server players are created.
# Never prints env secrets. Refuses /dev/never unless ALLOW_DEV=1.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"

BASE="${BASE:-$PROD_URL}"
OUT_DIR=""
CHROME="${CHROME:-/usr/bin/google-chrome}"
RUN_SCREENSHOT=1
RUN_CALENDAR=1
RUN_PHOTO=1
EXPECT_VERSION=""
REPO=""

usage() {
  cat <<'EOF'
Usage: nes-live-check.sh [options]
  --base URL          default https://games.itio.space/never/
  --out DIR           screenshot / log directory
  --chrome PATH
  --repo PATH         used to locate the e2e specs (default: auto)
  --expect-version V  fail if the version badge is not vV
  --skip-screenshot
  --skip-calendar
  --skip-photo
  --only screenshot|calendar|photo
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --base) BASE="$2"; shift 2 ;;
    --out) OUT_DIR="$2"; shift 2 ;;
    --chrome) CHROME="$2"; shift 2 ;;
    --repo) REPO="$2"; shift 2 ;;
    --expect-version) EXPECT_VERSION="$2"; shift 2 ;;
    --skip-screenshot) RUN_SCREENSHOT=0; shift ;;
    --skip-calendar) RUN_CALENDAR=0; shift ;;
    --skip-photo) RUN_PHOTO=0; shift ;;
    --only)
      RUN_SCREENSHOT=0; RUN_CALENDAR=0; RUN_PHOTO=0
      case "$2" in
        screenshot) RUN_SCREENSHOT=1 ;;
        calendar) RUN_CALENDAR=1 ;;
        photo) RUN_PHOTO=1 ;;
        *) die "unknown --only $2" ;;
      esac
      shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) die "unknown argument: $1" ;;
  esac
done

if [[ "$BASE" == *"/dev/never"* && "${ALLOW_DEV:-}" != "1" ]]; then
  die "refusing $BASE (prod live check only; set ALLOW_DEV=1 to override)"
fi
# Keep a trailing slash so relative assets resolve.
[[ "$BASE" == */ ]] || BASE="${BASE}/"

REPO="$(repo_root "${REPO:-}")"
GAME="$(game_dir "$REPO")"
if [[ -z "$OUT_DIR" ]]; then
  OUT_DIR="$(default_work_dir)/nes-live-$(TZ=Asia/Bangkok date +%Y%m%d-%H%M%S)"
fi
mkdir -p "$OUT_DIR/e2e"
SUMMARY="$OUT_DIR/summary.txt"
: > "$SUMMARY"
FAILED=0

pass() { printf 'PASS  %s\n' "$*" | tee -a "$SUMMARY"; }
fail() { printf 'FAIL  %s\n' "$*" | tee -a "$SUMMARY"; FAILED=1; }

# ESM resolves playwright from this tools dir, not from cwd.
if [[ ! -e "$SCRIPT_DIR/node_modules/playwright" ]]; then
  ln -sfn "$REPO/node_modules" "$SCRIPT_DIR/node_modules"
fi

log "live-check base=$BASE out=$OUT_DIR time=$(bangkok_now)"

if [[ "$RUN_SCREENSHOT" == 1 ]]; then
  SHOT="$OUT_DIR/live-390x844.png"
  set +e
  BASE="$BASE" OUT="$SHOT" CHROME="$CHROME" \
    node "$SCRIPT_DIR/lib/screenshot.mjs" > "$OUT_DIR/screenshot.log" 2>&1
  rc=$?
  set -e
  if [[ $rc -ne 0 ]]; then
    fail "390x844 screenshot (see $OUT_DIR/screenshot.log)"
  else
    ver="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("version") or "")' "$OUT_DIR/live-390x844.json" 2>/dev/null || true)"
    if [[ -n "$EXPECT_VERSION" ]]; then
      want="v${EXPECT_VERSION#v}"
      if [[ "$ver" != "$want" && "$ver" != *"$want"* ]]; then
        fail "version badge '$ver' (expected $want); screenshot $SHOT"
      else
        pass "390x844 screenshot $SHOT badge=$ver"
      fi
    else
      pass "390x844 screenshot $SHOT badge=${ver:-unknown}"
    fi
  fi
fi

run_e2e() {
  local name="$1" spec="$2" prefix="$3"
  local logf="$OUT_DIR/${name}.log"
  local shots="$OUT_DIR/e2e"
  if [[ ! -f "$spec" ]]; then
    fail "$name (missing $spec)"
    return
  fi
  set +e
  # The specs write SHOTS/<prefix>-*.png; run from the game dir so imports resolve
  # via the repo's node_modules (playwright lives at the monorepo root).
  (
    cd "$REPO"
    BASE="$BASE" CHROME="$CHROME" SHOTS="$shots" \
      node "$spec"
  ) > "$logf" 2>&1
  rc=$?
  set -e
  local last
  last="$(tail -n 1 "$logf" || true)"
  if [[ $rc -ne 0 ]]; then
    fail "$name (rc=$rc): $last  log=$logf"
  else
    pass "$name: $last  shots=$shots"
  fi
}

# calendarPanelLayout / photoPanelLayout pin locale: 'th' and context th-TH
# (0.7.5 otherwise labels spots in English on a headless en-US browser).
if [[ "$RUN_CALENDAR" == 1 ]]; then
  run_e2e calendarPanelLayout "$GAME/tests/calendarPanelLayout.e2e.mjs" v28
fi
if [[ "$RUN_PHOTO" == 1 ]]; then
  run_e2e photoPanelLayout "$GAME/tests/photoPanelLayout.e2e.mjs" v31
fi

echo "-----" | tee -a "$SUMMARY"
if [[ "$FAILED" == 1 ]]; then
  echo "RESULT: FAIL  summary=$SUMMARY" | tee -a "$SUMMARY"
  exit 1
fi
echo "RESULT: PASS  summary=$SUMMARY" | tee -a "$SUMMARY"
exit 0
