#!/usr/bin/env bash
# Verify a NES change, check version bumps and commit author, and write a handoff tarball.
# Never prints env secrets. Does not push or deploy.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"

VERSION=""
REPO=""
BASE="origin/main"
HEAD="HEAD"
BRANCH=""
OUT=""
QA_DIR=""
SKIP_VERIFY=0
DRY_RUN=0
TITLE_EN=""
TITLE_TH=""
BODY_EN=""
BODY_TH=""
ALLOW_DIRTY=0
ALLOW_AUTHOR=0

usage() {
  cat <<'EOF'
Usage: nes-handoff.sh <version> [options]
  --repo PATH
  --base REF          default origin/main
  --head REF          default HEAD
  --branch NAME       feature branch name recorded in the manifest
  --out PATH          tarball path (default $NES_WORK_DIR/nes-vVERSION-handoff.tar.gz,
                      or /workspace on the itio box, else tools/work/)
  --qa DIR            copy into the tarball's qa/
  --skip-verify       do not run make verify (use only when it already passed)
  --dry-run           run checks and print the manifest; do not write a tarball
  --title-en/--title-th/--body-en/--body-th TEXT
  --allow-dirty       allow a dirty worktree (not for a real ship)
  --allow-author      skip the itio-kido author check
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --repo) REPO="$2"; shift 2 ;;
    --base) BASE="$2"; shift 2 ;;
    --head) HEAD="$2"; shift 2 ;;
    --branch) BRANCH="$2"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    --qa) QA_DIR="$2"; shift 2 ;;
    --skip-verify) SKIP_VERIFY=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    --title-en) TITLE_EN="$2"; shift 2 ;;
    --title-th) TITLE_TH="$2"; shift 2 ;;
    --body-en) BODY_EN="$2"; shift 2 ;;
    --body-th) BODY_TH="$2"; shift 2 ;;
    --allow-dirty) ALLOW_DIRTY=1; shift ;;
    --allow-author) ALLOW_AUTHOR=1; shift ;;
    -h|--help) usage; exit 0 ;;
    --*) die "unknown option: $1" ;;
    *)
      if [[ -z "$VERSION" ]]; then VERSION="${1#v}"; shift
      else die "unexpected argument: $1"; fi
      ;;
  esac
done
[[ -n "$VERSION" ]] || { usage >&2; die "version is required"; }

REPO="$(repo_root "${REPO:-}")"
GAME="$(game_dir "$REPO")"
HEAD_SHA="$(sha_of "$REPO" "$HEAD")"
BASE_SHA="$(sha_of "$REPO" "$BASE")"
TREE="$(tree_of "$REPO" "$HEAD")"

if [[ -z "$BRANCH" ]]; then
  BRANCH="$(git -C "$REPO" name-rev --name-only --exclude='remotes/*' --exclude='tags/*' "$HEAD_SHA" 2>/dev/null || true)"
  if [[ -z "$BRANCH" || "$BRANCH" == "undefined" || "$BRANCH" == *'~'* || "$BRANCH" == HEAD ]]; then
    BRANCH="cursor/nes-v${VERSION}"
  fi
fi

if [[ "$ALLOW_DIRTY" != 1 ]]; then
  if [[ -n "$(git -C "$REPO" status --porcelain --untracked-files=normal --ignore-submodules)" ]]; then
    die "worktree is dirty; commit (as $AUTHOR_NAME) or pass --allow-dirty"
  fi
fi

PKG_VER="$(python3 -c 'import sys; from pathlib import Path; sys.path.insert(0, sys.argv[1]); from modules import versions_at
from pathlib import Path
print(versions_at(Path(sys.argv[2]), sys.argv[3])["app"])
' "$SCRIPT_DIR/lib" "$REPO" "$HEAD_SHA")"
if [[ "$PKG_VER" != "$VERSION" ]]; then
  die "package.json at $HEAD_SHA is $PKG_VER, not $VERSION"
fi

CHECK_FILE="$(mktemp)"
MANIFEST_FILE="$(mktemp)"
trap 'rm -f "$CHECK_FILE" "$MANIFEST_FILE"' EXIT

python3 - "$SCRIPT_DIR/lib" "$REPO" "$BASE_SHA" "$HEAD_SHA" "$ALLOW_AUTHOR" "$CHECK_FILE" <<'PY'
import json, sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
from modules import classify_changes, feature_commits, author_errors
repo = Path(sys.argv[2]); base=sys.argv[3]; head=sys.argv[4]; allow=sys.argv[5] == "1"
info = classify_changes(repo, base, head)
commits = feature_commits(repo, base, head)
errs = list(info["errors"])
if not allow:
    errs.extend(author_errors(commits))
if not commits:
    errs.append(f"no non-merge commits in {base}..{head}")
info["commits"] = commits
info["all_errors"] = errs
Path(sys.argv[6]).write_text(json.dumps(info, indent=2) + "\n")
PY

python3 -c 'import json,sys
from pathlib import Path
d=json.loads(Path(sys.argv[1]).read_text())
errs=d.get("all_errors") or []
print("changed modules:", ", ".join(d.get("changed_modules") or ["(none)"]))
print("bumped modules:", ", ".join(d.get("bumped_modules") or ["(none)"]))
print("versions:", d.get("module_list"))
if d.get("unmapped"):
    print("unmapped files (outside the game tree):")
    for f in d["unmapped"]: print("  ", f)
if errs:
    print("checks failed:")
    for e in errs: print("  -", e)
    sys.exit(1)
print("version-bump and author checks passed")
' "$CHECK_FILE"

if [[ "$SKIP_VERIFY" != 1 ]]; then
  log "running make verify in $REPO"
  make -C "$REPO" verify
  python3 - "$GAME" "$HEAD_SHA" "$TREE" "$VERSION" "$SCRIPT_DIR/cache/build-meta.json" <<'PY'
import json, sys, hashlib, time
from pathlib import Path
game = Path(sys.argv[1])
meta = {
  "sha": sys.argv[2],
  "tree": sys.argv[3],
  "appVersion": sys.argv[4],
  "stampedAt": time.strftime("%Y-%m-%d %H:%M:%S UTC+7", time.localtime()),
  "distIndex": hashlib.sha256((game/"dist"/"index.html").read_bytes()).hexdigest() if (game/"dist"/"index.html").is_file() else None,
  "worker": hashlib.sha256((game/".worker-build"/"worker.js").read_bytes()).hexdigest() if (game/".worker-build"/"worker.js").is_file() else None,
}
path = Path(sys.argv[5])
path.parent.mkdir(parents=True, exist_ok=True)
path.write_text(json.dumps(meta, indent=2)+"\n")
print(f"stamped {path}")
PY
else
  log "skipping make verify"
fi

python3 - "$SCRIPT_DIR/lib" "$REPO" "$BASE_SHA" "$HEAD_SHA" "$TREE" "$VERSION" "$BRANCH" "$CHECK_FILE" "$MANIFEST_FILE" <<'PY'
import json, sys
from pathlib import Path
# argv: [-, lib, repo, base, head, tree, version, branch, check, manifest]
check = json.loads(Path(sys.argv[8]).read_text())
man = {
  "version": sys.argv[6],
  "branch": sys.argv[7],
  "head": sys.argv[4],
  "base": sys.argv[3],
  "tree": sys.argv[5],
  "author": "itio-kido <itio-kido@users.noreply.github.com>",
  "changed_modules": check.get("changed_modules") or [],
  "bumped_modules": check.get("bumped_modules") or [],
  "versions": check.get("versions_after") or {},
  "module_list": check.get("module_list"),
  "commits": check.get("commits") or [],
}
Path(sys.argv[9]).write_text(json.dumps(man, indent=2) + "\n")
PY

MANIFEST="$(cat "$MANIFEST_FILE")"

log "branch=$BRANCH"
log "head=$HEAD_SHA"
log "tree=$TREE"
log "base=$BASE_SHA"

if [[ "$DRY_RUN" == 1 ]]; then
  printf '%s\n' "$MANIFEST"
  log "dry-run: no tarball written"
  exit 0
fi

if [[ -z "$OUT" ]]; then
  OUT="$(default_work_dir)/nes-v${VERSION}-handoff.tar.gz"
fi
if [[ "$OUT" == *.tar.gz ]]; then
  STAGE="${OUT%.tar.gz}"
else
  STAGE="$OUT"
  OUT="${OUT%/}.tar.gz"
fi
rm -rf "$STAGE"
mkdir -p "$STAGE"
cp "$MANIFEST_FILE" "$STAGE/manifest.json"

SLUG="$(python3 -c 'import re,sys; print(re.sub(r"[^a-z0-9-]+","-",sys.argv[1].lower()).strip("-") or "ship")' "$BRANCH")"
# git bundle needs a named ref; a raw SHA range is treated as empty.
CREATED_REF=0
if git -C "$REPO" show-ref --verify --quiet "refs/heads/$BRANCH"; then
  EXISTING="$(git -C "$REPO" rev-parse "refs/heads/$BRANCH")"
  if [[ "$EXISTING" != "$HEAD_SHA" ]]; then
    die "branch $BRANCH is at $EXISTING, not $HEAD_SHA"
  fi
else
  git -C "$REPO" update-ref "refs/heads/$BRANCH" "$HEAD_SHA"
  CREATED_REF=1
  trap 'rm -f "$CHECK_FILE" "$MANIFEST_FILE"; if [[ "${CREATED_REF:-0}" == 1 ]]; then git -C "$REPO" update-ref -d "refs/heads/$BRANCH" || true; fi' EXIT
fi
git -C "$REPO" bundle create "$STAGE/${SLUG}.bundle" "$BASE_SHA..$BRANCH" "$BRANCH"
if [[ "$CREATED_REF" == 1 ]]; then
  git -C "$REPO" update-ref -d "refs/heads/$BRANCH"
  CREATED_REF=0
fi
git -C "$REPO" format-patch --stdout --binary "$BASE_SHA..$HEAD_SHA" > "$STAGE/0001-v${VERSION}.patch"

python3 - "$STAGE" "$VERSION" "$BRANCH" "$HEAD_SHA" "$TREE" "$BASE_SHA" "$SLUG" "${TITLE_EN:-<English summary of the change>}" "${TITLE_TH:-<สรุปภาษาไทย>}" "${BODY_EN:-}" "${BODY_TH:-}" "$MANIFEST_FILE" "$SCRIPT_DIR" <<'PY'
import json, sys
from pathlib import Path
stage, version, branch, head, tree, base, slug = sys.argv[1:8]
title_en, title_th, body_en, body_th = sys.argv[8:12]
man = json.loads(Path(sys.argv[12]).read_text())
tools = sys.argv[13]
tools_rel = "games/never-ending-story/.agents/tools"
mods = man.get("module_list") or ""
changed = ", ".join(man.get("changed_modules") or []) or "none"
readme = f"""# NES v{version} handoff

The commit is local only. Run `make verify` before shipping if this tarball was built with `--skip-verify`.

| Item | Value |
|---|---|
| Branch | `{branch}` |
| Commit | `{head}` |
| Tree | `{tree}` |
| Author | itio-kido <itio-kido@users.noreply.github.com> |
| Base | `{base}` |
| Versions | {mods} |
| Changed modules | {changed} |

```
git fetch /path/to/{slug}.bundle {head}:{branch}
git checkout {branch} && git rev-parse HEAD   # must be {head}
git push -u origin {branch}
```
If main moved, run `git am --committer-date-is-author-date 0001-v{version}.patch` on current main. Keep author itio-kido and the same branch name.

Then:
1. Open a PR titled "feat(nes): v{version} {title_en}" with PR_BODY.md as the body, and merge it.
2. Deploy per DEPLOY.md (production Worker `nes-game` only).
3. Create Release nes-v{version} from RELEASE_NOTES.md (see also the Tags section).
"""
(Path(stage)/"README.md").write_text(readme)
deploy = f"""# Deploy v{version}: production Worker `nes-game` ONLY (never nes-game-dev or /dev/never)

1. After the merge, confirm `git rev-parse <merge>^{{tree}}` == `{tree}`. If it matches, reuse the box `dist` from `make verify` on `{head}` (build {version}) when `{tools_rel}/cache/build-meta.json` (this checkout: `{tools}`) has that tree. Otherwise run `make verify` on the merge commit.
2. Record the live `nes-game` Worker version id as the rollback target.
3. Deploy with `{tools_rel}/nes-deploy.sh --sha <merge> --static-assets` (Cloudflare MCP `execute` steps are written to the plan; do not log in to wrangler or read tokens).
4. Live check with `{tools_rel}/nes-live-check.sh --expect-version {version}`. The screenshot and e2e specs abort `/api/`, so they create no server players. All checks must pass.
5. On failure, roll back: `{tools_rel}/nes-deploy.sh --rollback <version-from-step-2>`. Delete only the exact test player IDs you created, if any.
6. Never print MESHY_API_KEY, TRIPO_API_KEY, GOD_ADMIN_PASSWORD, STREAK_TOKEN_KEY, or player tokens.
Ship tools live at `{tools_rel}` in the repo. On a box you may set NES_TOOLS_DIR or NES_WORK_DIR if scripts or scratch files live elsewhere.
"""
(Path(stage)/"DEPLOY.md").write_text(deploy)
body = body_en or title_en
pr = f"""## Summary
v{version}: {title_en}

{body}

## Versions
{mods}

Changed modules: {changed}
"""
(Path(stage)/"PR_BODY.md").write_text(pr)
PY

NOTES_ARGS=( "$SCRIPT_DIR/nes-release-notes.py" "$VERSION" --repo "$REPO" --base "$BASE_SHA" --head "$HEAD_SHA" --manifest "$STAGE/manifest.json" --out "$STAGE/RELEASE_NOTES.md" )
[[ -n "$TITLE_EN" ]] && NOTES_ARGS+=( --title-en "$TITLE_EN" )
[[ -n "$TITLE_TH" ]] && NOTES_ARGS+=( --title-th "$TITLE_TH" )
[[ -n "$BODY_EN" ]] && NOTES_ARGS+=( --body-en "$BODY_EN" )
[[ -n "$BODY_TH" ]] && NOTES_ARGS+=( --body-th "$BODY_TH" )
python3 "${NOTES_ARGS[@]}" >/dev/null

if [[ -n "$QA_DIR" ]]; then
  [[ -d "$QA_DIR" ]] || die "qa dir not found: $QA_DIR"
  mkdir -p "$STAGE/qa"
  cp -a "$QA_DIR"/. "$STAGE/qa/"
fi

tar -C "$(dirname "$STAGE")" -czf "$OUT" "$(basename "$STAGE")"
log "wrote $OUT"
log "manifest $STAGE/manifest.json"
ls -la "$OUT"
