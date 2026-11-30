"""NES module versions, file ownership, and release helpers.

Never reads or prints environment secrets.
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

GAME_REL = "games/never-ending-story"
AUTHOR_NAME = "itio-kido"
AUTHOR_EMAIL = "itio-kido@users.noreply.github.com"

# Stable order used in existing GitHub release notes.
MODULE_ORDER = [
    "core",
    "challenge",
    "character",
    "crossword",
    "cutscene",
    "event-01",
    "event-core",
    "god",
    "god-mode",
    "jigsaw",
    "minigame-core",
    "rhythm",
    "slide",
    "stirfry",
]


def run(repo: Path, args: list[str], check: bool = True) -> str:
    r = subprocess.run(
        args,
        cwd=repo,
        check=check,
        capture_output=True,
        text=True,
    )
    return r.stdout


def game_dir(repo: Path) -> Path:
    d = repo / GAME_REL
    if not d.is_dir():
        raise SystemExit(f"error: game dir not found: {d}")
    return d


def modules_root(repo: Path) -> Path:
    return game_dir(repo) / "src" / "modules"


def _read_json_at(repo: Path, rel: str, ref: str | None) -> dict:
    if ref:
        raw = run(repo, ["git", "show", f"{ref}:{rel}"])
        return json.loads(raw)
    return json.loads((repo / rel).read_text(encoding="utf-8"))


def module_ids(repo: Path, ref: str | None = None) -> list[str]:
    if ref:
        out = run(repo, ["git", "ls-tree", "-r", "--name-only", ref, f"{GAME_REL}/src/modules"])
        ids = []
        for line in out.splitlines():
            parts = line.split("/")
            # games/never-ending-story/src/modules/<id>/module.json
            try:
                i = parts.index("modules")
                mid, last = parts[i + 1], parts[-1]
            except (ValueError, IndexError):
                continue
            if last == "module.json" and mid not in ids:
                ids.append(mid)
        return sorted(ids)
    return sorted(p.parent.name for p in modules_root(repo).glob("*/module.json"))


def versions_at(repo: Path, ref: str | None = None) -> dict[str, str]:
    pkg = _read_json_at(repo, f"{GAME_REL}/package.json", ref)
    app = str(pkg["version"])
    out: dict[str, str] = {"core": app, "app": app}
    for mid in module_ids(repo, ref):
        data = _read_json_at(repo, f"{GAME_REL}/src/modules/{mid}/module.json", ref)
        ver = data.get("version", "app")
        out[mid] = app if ver == "app" else str(ver)
    return out


def format_module_list(vers: dict[str, str]) -> str:
    ids = [m for m in MODULE_ORDER if m in vers] + sorted(
        m for m in vers if m not in MODULE_ORDER and m != "app"
    )
    return ", ".join(f"{m} {vers[m]}" for m in ids)


def owner_of(rel_path: str, known: set[str] | None = None) -> str | None:
    """Map a monorepo-relative path to a NES module id, or None if outside the game."""
    path = rel_path.replace("\\", "/").lstrip("./")
    prefix = GAME_REL + "/"
    if not path.startswith(prefix):
        return None
    rest = path[len(prefix) :]
    if rest.startswith("src/modules/"):
        mid = rest.split("/")[2] if len(rest.split("/")) > 2 else ""
        return mid or None
    if rest.startswith("docs/gdd/"):
        name = Path(rest).stem
        if known and name in known:
            return name
        return "core"
    return "core"


def changed_files(repo: Path, base: str, head: str) -> list[str]:
    out = run(repo, ["git", "diff", "--name-only", f"{base}...{head}"])
    return [line for line in out.splitlines() if line]


def classify_changes(repo: Path, base: str, head: str) -> dict:
    known = set(module_ids(repo, head)) | set(module_ids(repo, base))
    files = changed_files(repo, base, head)
    by_mod: dict[str, list[str]] = {}
    unmapped: list[str] = []
    for f in files:
        owner = owner_of(f, known)
        if owner is None:
            unmapped.append(f)
        else:
            by_mod.setdefault(owner, []).append(f)
    before = versions_at(repo, base)
    after = versions_at(repo, head)
    bumped = sorted(
        m
        for m in sorted(set(before) | set(after))
        if m != "app" and before.get(m) != after.get(m)
    )
    changed_mods = sorted(by_mod)
    errors: list[str] = []
    for m in changed_mods:
        if m not in bumped:
            errors.append(
                f"module '{m}' has file changes but its version was not bumped "
                f"({before.get(m, '?')} unchanged)"
            )
    for m in bumped:
        if m not in changed_mods:
            errors.append(
                f"module '{m}' version {before.get(m)} → {after.get(m)} but no files changed in it"
            )
    return {
        "files": files,
        "by_module": by_mod,
        "unmapped": unmapped,
        "versions_before": {k: before[k] for k in before if k != "app"},
        "versions_after": {k: after[k] for k in after if k != "app"},
        "changed_modules": changed_mods,
        "bumped_modules": bumped,
        "errors": errors,
        "module_list": format_module_list({k: after[k] for k in after if k != "app"}),
    }


def feature_commits(repo: Path, base: str, head: str) -> list[dict]:
    fmt = "%H%x09%an%x09%ae%x09%s"
    out = run(repo, ["git", "log", "--no-merges", f"--format={fmt}", f"{base}..{head}"])
    commits = []
    for line in out.splitlines():
        sha, name, email, subject = line.split("\t", 3)
        commits.append({"sha": sha, "name": name, "email": email, "subject": subject})
    return commits


def author_errors(commits: list[dict]) -> list[str]:
    errors = []
    for c in commits:
        if c["name"] != AUTHOR_NAME or c["email"] != AUTHOR_EMAIL:
            errors.append(
                f"commit {c['sha'][:12]} author is {c['name']} <{c['email']}>; "
                f"expected {AUTHOR_NAME} <{AUTHOR_EMAIL}>"
            )
    return errors


def release_tags(version: str, bumped: list[str], vers: dict[str, str]) -> list[str]:
    tags = [f"nes-v{version.lstrip('v')}"]
    for mid in bumped:
        if mid in ("core", "app"):
            continue
        tags.append(f"nes-{mid}@{vers[mid]}")
    return tags


def tree_of(repo: Path, ref: str) -> str:
    return run(repo, ["git", "rev-parse", f"{ref}^{{tree}}"]).strip()


def sha_of(repo: Path, ref: str) -> str:
    return run(repo, ["git", "rev-parse", f"{ref}^{{commit}}"]).strip()
