#!/usr/bin/env bash
# Prepare or (with MCP, after this script) deploy production Worker nes-game only.
# Never deploys nes-game-dev. Never prints env secrets. --dry-run writes the plan
# and does not tell you to execute upload scripts.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"

SHA=""
REPO=""
TARGET="$PROD_WORKER"
DRY_RUN=0
TRUST_DIST=0
SKIP_PREPARE=0
OUT_DIR=""
ROLLBACK=""
INGEST_VERSION=""
INGEST_RESULT=""
STAMP="$SCRIPT_DIR/cache/build-meta.json"
STATIC_ASSETS=0
INGEST_ASSETS_SESSION=""
INGEST_ASSETS_UPLOAD=""
ASSETS_FINISH=""
ASSETS_UPLOAD_LOCAL=""

usage() {
  cat <<'EOF'
Usage:
  nes-deploy.sh --sha <merged-sha> [--dry-run] [--repo PATH] [--out DIR]
  nes-deploy.sh --rollback <worker-version-id> [--dry-run] [--out DIR]
  nes-deploy.sh --ingest-version FILE
  nes-deploy.sh --ingest-result FILE
  nes-deploy.sh --sha <merged-sha> --static-assets      Workers Static Assets (from 0.7.2); no KV writes
  nes-deploy.sh --ingest-assets-session FILE --out DIR  write cf/assets-upN.js from the saved session result
  nes-deploy.sh --ingest-assets-upload FILE --out DIR   write cf/put-worker-assets.js from the upload that returned the completion token
  nes-deploy.sh --assets-upload-local FILE --out DIR    upload from this box with the session JWT (default path), write cf/put-worker-assets.js
  nes-deploy.sh --assets-finish DIR                     keep the manifest for the next diff, delete token-bearing scripts

  --target nes-game   only allowed value (default)
  --trust-dist        reuse dist even if build-meta.json is missing, when the
                      current worktree hash already matches --sha
  --skip-prepare      do not write KV / put-worker scripts (tree-hash only)
  --skip-verify       when a rebuild is needed, skip make verify (not for real ships)
EOF
}

SKIP_VERIFY=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --sha) SHA="$2"; shift 2 ;;
    --repo) REPO="$2"; shift 2 ;;
    --target) TARGET="$2"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    --trust-dist) TRUST_DIST=1; shift ;;
    --skip-prepare) SKIP_PREPARE=1; shift ;;
    --skip-verify) SKIP_VERIFY=1; shift ;;
    --out) OUT_DIR="$2"; shift 2 ;;
    --rollback) ROLLBACK="$2"; shift 2 ;;
    --ingest-version) INGEST_VERSION="$2"; shift 2 ;;
    --ingest-result) INGEST_RESULT="$2"; shift 2 ;;
    --static-assets) STATIC_ASSETS=1; shift ;;
    --ingest-assets-session) INGEST_ASSETS_SESSION="$2"; shift 2 ;;
    --ingest-assets-upload) INGEST_ASSETS_UPLOAD="$2"; shift 2 ;;
    --assets-finish) ASSETS_FINISH="$2"; shift 2 ;;
    --assets-upload-local) ASSETS_UPLOAD_LOCAL="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) die "unknown argument: $1" ;;
  esac
done

require_prod_worker "$TARGET"

ingest_print() {
  python3 - "$SCRIPT_DIR/lib" "$1" "$2" "$SCRIPT_DIR/cache" <<'PY'
import json, sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
from deploy_prepare import parse_version_payload
# argv: lib, kind, file, cache_dir
kind = sys.argv[2]
data = json.loads(Path(sys.argv[3]).read_text())
cache = Path(sys.argv[4])
# MCP tools sometimes wrap the function return as {result: ...} or return it bare.
if isinstance(data, dict) and "currentVersionId" not in data:
    if "result" in data and isinstance(data["result"], dict):
        inner = data["result"]
        if "currentVersionId" in inner or "deployments" in inner or "rolledBackTo" in inner:
            data = inner
info = parse_version_payload(data)
vid = info.get("currentVersionId")
when = info.get("createdOnBangkok") or info.get("createdOn") or "unknown time"
print(f"worker=nes-game")
print(f"version={vid}")
print(f"time={when}")
if kind == "rollback-target":
    print(f"rollback_target={vid}")
elif kind == "deployed":
    print(f"new_version={vid}")
cache.mkdir(parents=True, exist_ok=True)
(cache / "last-worker-version.json").write_text(
    json.dumps({**info, "kind": kind}, indent=2) + "\n"
)
PY
}

if [[ -n "$INGEST_VERSION" ]]; then
  [[ -f "$INGEST_VERSION" ]] || die "ingest file not found: $INGEST_VERSION"
  ingest_print rollback-target "$INGEST_VERSION"
  cp "$INGEST_VERSION" "$SCRIPT_DIR/cache/rollback-target.json"
  log "recorded rollback target in $SCRIPT_DIR/cache/rollback-target.json"
  exit 0
fi

if [[ -n "$INGEST_RESULT" ]]; then
  [[ -f "$INGEST_RESULT" ]] || die "ingest file not found: $INGEST_RESULT"
  ingest_print deployed "$INGEST_RESULT"
  exit 0
fi

# Static Assets follow-up steps. Results must be saved with CallDynamicTool write_to_file: true;
# they hold short-lived upload tokens, so never cat/print them.
if [[ -n "$ASSETS_UPLOAD_LOCAL" ]]; then
  [[ -n "$OUT_DIR" && -f "$ASSETS_UPLOAD_LOCAL" ]] || die "--assets-upload-local needs FILE and --out DIR"
  python3 "$SCRIPT_DIR/lib/deploy_assets.py" upload-local "$OUT_DIR" "$ASSETS_UPLOAD_LOCAL"
  log "MCP-execute $OUT_DIR/cf/put-worker-assets.js (write_to_file: true), then $0 --ingest-result FILE and $0 --assets-finish $OUT_DIR"
  exit 0
fi

if [[ -n "$INGEST_ASSETS_SESSION" ]]; then
  [[ -n "$OUT_DIR" && -f "$INGEST_ASSETS_SESSION" ]] || die "--ingest-assets-session needs FILE and --out DIR"
  python3 "$SCRIPT_DIR/lib/deploy_assets.py" ingest-session "$OUT_DIR" "$INGEST_ASSETS_SESSION"
  log "MCP-execute each $OUT_DIR/cf/assets-upN.js in order (write_to_file: true). The one with done:true has the completion token:"
  log "  $0 --ingest-assets-upload THAT_FILE --out $OUT_DIR   (skip if put-worker-assets.js was already written: nothing to upload)"
  exit 0
fi
if [[ -n "$INGEST_ASSETS_UPLOAD" ]]; then
  [[ -n "$OUT_DIR" && -f "$INGEST_ASSETS_UPLOAD" ]] || die "--ingest-assets-upload needs FILE and --out DIR"
  python3 "$SCRIPT_DIR/lib/deploy_assets.py" ingest-upload "$OUT_DIR" "$INGEST_ASSETS_UPLOAD"
  log "MCP-execute $OUT_DIR/cf/put-worker-assets.js (write_to_file: true), then $0 --ingest-result FILE"
  exit 0
fi
if [[ -n "$ASSETS_FINISH" ]]; then
  python3 "$SCRIPT_DIR/lib/deploy_assets.py" finish "$ASSETS_FINISH" "$SCRIPT_DIR/cache"
  log "also delete the saved MCP result files of the session/upload steps (they contain upload tokens)"
  exit 0
fi

if [[ -n "$ROLLBACK" ]]; then
  if [[ "$ROLLBACK" == *dev* ]]; then
    die "rollback id looks invalid"
  fi
  [[ -n "$OUT_DIR" ]] || OUT_DIR="$SCRIPT_DIR/work/rollback-$(TZ=Asia/Bangkok date +%Y%m%d-%H%M%S)"
  mkdir -p "$OUT_DIR/cf"
  python3 - "$SCRIPT_DIR/lib" "$ROLLBACK" "$OUT_DIR/cf/rollback.js" <<'PY'
import sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
from deploy_prepare import rollback_js
Path(sys.argv[3]).write_text(rollback_js(sys.argv[2]))
print(sys.argv[3])
PY
  log "wrote $OUT_DIR/cf/rollback.js"
  if [[ "$DRY_RUN" == 1 ]]; then
    log "dry-run: not executing rollback. To apply, MCP-execute $OUT_DIR/cf/rollback.js then --ingest-result."
    exit 0
  fi
  log "rollback is not executed by this script (box has no Cloudflare token)."
  log "MCP-execute $OUT_DIR/cf/rollback.js, then: $0 --ingest-result FILE"
  exit 0
fi

[[ -n "$SHA" ]] || { usage >&2; die "--sha is required unless --rollback / --ingest-*"; }

REPO="$(repo_root "${REPO:-}")"
GAME="$(game_dir "$REPO")"
SHA="$(sha_of "$REPO" "$SHA")"
TREE="$(tree_of "$REPO" "$SHA")"
[[ -n "$OUT_DIR" ]] || OUT_DIR="$SCRIPT_DIR/work/deploy-${SHA:0:12}"
mkdir -p "$OUT_DIR" "$SCRIPT_DIR/cache"

log "sha=$SHA"
log "tree=$TREE"
log "target=$TARGET"
log "time=$(bangkok_now)"

REUSE=0
STAMP_TREE=""
if [[ -f "$STAMP" ]]; then
  STAMP_TREE="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("tree") or "")' "$STAMP")"
fi

if [[ -d "$GAME/dist" && -f "$GAME/.worker-build/worker.js" ]]; then
  if [[ "$STAMP_TREE" == "$TREE" ]]; then
    REUSE=1
    log "dist reuse: build-meta tree matches $TREE"
  elif [[ "$TRUST_DIST" == 1 ]]; then
    LIVE_TREE="$(tree_of "$REPO" "HEAD")"
    if [[ "$LIVE_TREE" == "$TREE" ]]; then
      REUSE=1
      log "dist reuse: --trust-dist and HEAD tree matches $TREE (no stamp)"
    else
      die "--trust-dist set but HEAD tree $LIVE_TREE != $TREE"
    fi
  else
    log "dist present but stamp tree is '${STAMP_TREE:-none}', wanted $TREE"
  fi
else
  log "no dist or worker build on disk"
fi

if [[ "$REUSE" != 1 ]]; then
  if [[ "$DRY_RUN" == 1 ]]; then
    log "dry-run: would run make verify on $SHA (or check out that commit first if HEAD differs)"
  else
    HEAD_NOW="$(sha_of "$REPO" HEAD)"
    if [[ "$HEAD_NOW" != "$SHA" ]]; then
      die "HEAD is $HEAD_NOW, not $SHA; check out the merge commit before rebuilding (or reuse a stamped dist)"
    fi
    if [[ "$SKIP_VERIFY" == 1 ]]; then
      die "dist does not match $TREE and --skip-verify was set"
    fi
    log "running make verify"
    make -C "$REPO" verify
    python3 - "$GAME" "$SHA" "$TREE" "$SCRIPT_DIR/cache/build-meta.json" <<'PY'
import json, hashlib, time, sys
from pathlib import Path
game, sha, tree, dest = Path(sys.argv[1]), sys.argv[2], sys.argv[3], Path(sys.argv[4])
pkg = json.loads((game/"package.json").read_text())
meta = {
  "sha": sha, "tree": tree, "appVersion": pkg["version"],
  "stampedAt": time.strftime("%Y-%m-%d %H:%M:%S UTC+7", time.localtime()),
  "distIndex": hashlib.sha256((game/"dist"/"index.html").read_bytes()).hexdigest(),
  "worker": hashlib.sha256((game/".worker-build"/"worker.js").read_bytes()).hexdigest(),
}
dest.parent.mkdir(parents=True, exist_ok=True)
dest.write_text(json.dumps(meta, indent=2)+"\n")
print("stamped", dest)
PY
    REUSE=1
  fi
fi

PREPARE=1
if [[ "$SKIP_PREPARE" == 1 ]]; then PREPARE=0; fi
# Static Assets: no KV batches; get-version.js is still written below.
if [[ "$STATIC_ASSETS" == 1 ]]; then PREPARE=0; fi
# On a dry-run with no reusable dist, still write get-version.js but skip huge KV files
# unless dist actually exists.
if [[ "$DRY_RUN" == 1 && "$REUSE" != 1 && ! -d "$GAME/dist" ]]; then
  PREPARE=0
fi

python3 - "$SCRIPT_DIR/lib" "$GAME/dist" "$GAME/.worker-build/worker.js" "$OUT_DIR" "$PREPARE" "$TREE" "$SHA" "$DRY_RUN" "$REUSE" <<'PY'
import json, sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
from deploy_prepare import prepare, GET_VERSION_JS
dist, worker, out, prepare_flag, tree, sha, dry, reuse = sys.argv[2:10]
out = Path(out)
out.mkdir(parents=True, exist_ok=True)
(out/"cf").mkdir(exist_ok=True)
(out/"cf"/"get-version.js").write_text(GET_VERSION_JS)
do_prepare = prepare_flag == "1" and Path(dist).is_dir() and Path(worker).is_file()
plan = {"sha": sha, "tree": tree, "dryRun": dry == "1", "distReuse": reuse == "1"}
if do_prepare:
    plan.update(prepare(Path(dist), Path(worker), out, prepare_uploads=True))
else:
    plan.update(prepare(Path(dist) if Path(dist).is_dir() else Path(out), Path(worker) if Path(worker).is_file() else Path(out/"cf"/"get-version.js"), out, prepare_uploads=False))
    if dry == "1":
        plan["note"] = "dry-run: upload scripts not fully prepared" if not Path(dist).is_dir() else plan.get("note")
(out/"summary.json").write_text(json.dumps(plan, indent=2)+"\n")
print(f"plan {out}/plan.json")
if (out/"PLAN.md").is_file():
    print(f"steps {out}/PLAN.md")
PY

if [[ "$STATIC_ASSETS" == 1 && "$SKIP_PREPARE" != 1 && -d "$GAME/dist" && -f "$GAME/.worker-build/worker.js" ]]; then
  [[ -f "$GAME/scripts/cloudflare/stage-assets.mjs" ]] || die "this commit has no stage-assets.mjs (Static Assets need 0.7.2+)"
  rm -rf "$OUT_DIR/assets-stage"
  node "$GAME/scripts/cloudflare/stage-assets.mjs" "$GAME/dist" "$OUT_DIR/assets-stage" /never
  PREV_ARGS=()
  [[ -f "$SCRIPT_DIR/cache/assets-manifest-latest.json" ]] && PREV_ARGS=(--prev-manifest "$SCRIPT_DIR/cache/assets-manifest-latest.json")
  python3 "$SCRIPT_DIR/lib/deploy_assets.py" prepare "$OUT_DIR/assets-stage" "$OUT_DIR" "$GAME/.worker-build/worker.js" "${PREV_ARGS[@]}"
  cat > "$OUT_DIR/PLAN.md" <<EOF
# NES prod deploy plan (\`nes-game\` only), Workers Static Assets

Never print upload tokens, secrets or player tokens. Save every MCP result below with
CallDynamicTool \`write_to_file: true\` and do not cat those files. No KV writes in this path.

1. **get-version** (read-only): \`$OUT_DIR/cf/get-version.js\` → \`$0 --ingest-version FILE\`
2. **assets-session**: MCP-execute \`$OUT_DIR/cf/assets-session.js\` (write_to_file: true), then
   \`python3 $SCRIPT_DIR/lib/clean_mcp.py SAVED_FILE $OUT_DIR/assets-session-result.json\` and delete SAVED_FILE.
3. **upload from the box**: \`$0 --assets-upload-local $OUT_DIR/assets-session-result.json --out $OUT_DIR\`
   (POSTs the buckets to api.cloudflare.com with the session JWT read from that file; never printed; deletes the file).
4. (unused: the MCP sandbox cannot send the upload JWT)
5. **put-worker-assets**: MCP-execute \`$OUT_DIR/cf/put-worker-assets.js\` (write_to_file: true); clean it with clean_mcp.py.
6. \`$0 --ingest-result FILE\`, then \`$0 --assets-finish $OUT_DIR\` (keeps the manifest, deletes token-bearing scripts), delete the saved session/upload result files, run nes-live-check.sh.
7. Rollback: \`$0 --rollback <version from step 1>\` (that version keeps its own assets/KV; nothing was deleted from KV).
EOF
  log "static assets: steps in $OUT_DIR/PLAN.md"
fi

# Always (re)write rollback template placeholder so the agent sees the command.
log "record rollback: MCP-execute $OUT_DIR/cf/get-version.js  then  $0 --ingest-version FILE"

if [[ "$DRY_RUN" == 1 ]]; then
  log "dry-run: no Worker was updated. Do not execute kv*.js or put-worker.js."
  log "rollback target would be recorded from get-version.js (read-only)."
  exit 0
fi

log "Only --assets-upload-local calls Cloudflare (upload endpoint, session JWT from a file); everything else is MCP."
log "Follow $OUT_DIR/PLAN.md, then $0 --ingest-result FILE and nes-live-check.sh."
exit 0
