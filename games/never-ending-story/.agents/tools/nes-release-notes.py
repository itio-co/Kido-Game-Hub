#!/usr/bin/env python3
"""Generate NES GitHub release notes (Thai + English) and the tag list.

Placeholders are left for PR number, merge sha, Worker version, and times when
those are not passed. Never reads or prints environment secrets.

Pass --update-releases to upsert the in-game catalog at
games/never-ending-story/src/data/releases.json (bundled at build time so the
Settings panel works offline). Pass --validate-releases to check that file
without writing notes. See games/never-ending-story/src/data/README.md.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "lib"))
from modules import (  # noqa: E402
    classify_changes,
    format_module_list,
    game_dir,
    release_tags,
    sha_of,
    tree_of,
    versions_at,
)

BANGKOK = timezone(timedelta(hours=7))


def repo_root(hint: str | None) -> Path:
    if hint:
        return Path(hint).resolve()
    import os
    env = os.environ.get("NES_REPO")
    candidates = []
    if env:
        candidates.append(Path(env))
    here = Path.cwd()
    candidates.extend([here, *here.parents])
    candidates.extend(Path(__file__).resolve().parents)
    fallback = os.environ.get("NES_REPO_FALLBACK")
    if fallback:
        candidates.append(Path(fallback))
    candidates.append(Path("/workspace/kgh"))
    seen: set[Path] = set()
    for p in candidates:
        p = p.resolve()
        if p in seen:
            continue
        seen.add(p)
        if (p / ".git").exists() and (p / "games/never-ending-story").is_dir():
            return p
    raise SystemExit("error: cannot find the Kido-Game-Hub repo (pass --repo or set NES_REPO)")


def load_manifest(path: Path) -> dict:
    if path.suffix == ".json":
        return json.loads(path.read_text(encoding="utf-8"))
    # Accept a handoff directory
    man = path / "manifest.json"
    if man.is_file():
        return json.loads(man.read_text(encoding="utf-8"))
    raise SystemExit(f"error: no manifest.json at {path}")


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("version", nargs="?", default=None, help="app version, e.g. 0.6.31 or v0.6.31")
    p.add_argument("--repo", default=None)
    p.add_argument("--base", default="origin/main")
    p.add_argument("--head", default="HEAD")
    p.add_argument("--manifest", default=None, help="handoff manifest.json or directory")
    p.add_argument("--title-en", default=None, help="one-line English summary of the change")
    p.add_argument("--title-th", default=None, help="one-line Thai summary of the change")
    p.add_argument("--body-en", default=None, help="English paragraph (or @file)")
    p.add_argument("--body-th", default=None, help="Thai paragraph (or @file)")
    p.add_argument("--pr", default=None, help="PR number, without #")
    p.add_argument("--merge", default=None, help="merge commit sha")
    p.add_argument("--worker", default=None, help="new nes-game Worker version id")
    p.add_argument("--rollback", default=None, help="rollback Worker version id")
    p.add_argument("--rollback-label", default=None, help="previous app version label, e.g. v0.6.30")
    p.add_argument("--deployed", default=None, help="deploy time already in UTC+7")
    p.add_argument("--out", default=None, help="write markdown here (also printed)")
    p.add_argument(
        "--releases-json",
        default=None,
        help="in-game catalog JSON (default: <repo>/games/never-ending-story/src/data/releases.json)",
    )
    p.add_argument(
        "--update-releases",
        action="store_true",
        help="upsert this version into the in-game releases.json catalog",
    )
    p.add_argument(
        "--validate-releases",
        action="store_true",
        help="validate the in-game releases.json catalog and exit if used alone",
    )
    return p.parse_args()


def maybe_file(value: str | None) -> str | None:
    if not value:
        return None
    if value.startswith("@") and Path(value[1:]).is_file():
        return Path(value[1:]).read_text(encoding="utf-8").strip()
    return value.strip()


def fill(value: str | None, placeholder: str) -> str:
    return value if value else placeholder


RELEASES_REL = Path("games/never-ending-story/src/data/releases.json")
GITHUB_RELEASE = "https://github.com/itio-co/Kido-Game-Hub/releases/tag/nes-v{version}"


def version_key(version: str) -> tuple[int, ...]:
    return tuple(int(part) for part in version.lstrip("v").split("."))


def releases_path(repo: Path, override: str | None) -> Path:
    return Path(override).resolve() if override else repo / RELEASES_REL


def parse_deployed_date(deployed: str | None) -> str:
    if deployed:
        months = {m: i for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1)}
        m = re.search(r"(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})", deployed)
        if m and m.group(2) in months:
            return f"{int(m.group(3)):04d}-{months[m.group(2)]:02d}-{int(m.group(1)):02d}"
    return datetime.now(BANGKOK).date().isoformat()


def validate_releases(data: object, *, path: Path) -> list[dict]:
    if not isinstance(data, dict) or not isinstance(data.get("releases"), list):
        raise SystemExit(f"error: {path} must be an object with a releases array")
    seen: set[str] = set()
    rows: list[dict] = []
    for i, entry in enumerate(data["releases"]):
        if not isinstance(entry, dict):
            raise SystemExit(f"error: {path} releases[{i}] must be an object")
        version = str(entry.get("version") or "")
        if not version or any(not p.isdigit() for p in version.split(".")):
            raise SystemExit(f"error: {path} releases[{i}] has a bad version")
        if version in seen:
            raise SystemExit(f"error: {path} duplicate version {version}")
        seen.add(version)
        date = str(entry.get("date") or "")
        if len(date) != 10 or date[4] != "-" or date[7] != "-":
            raise SystemExit(f"error: {path} {version} has a bad date {date!r}")
        title = entry.get("title") if isinstance(entry.get("title"), dict) else {}
        body = entry.get("body") if isinstance(entry.get("body"), dict) else {}
        if not str(title.get("en") or "").strip():
            raise SystemExit(f"error: {path} {version} is missing title.en")
        if "th" not in title or "en" not in body or "th" not in body:
            raise SystemExit(f"error: {path} {version} must have title/body en and th strings (th may be empty)")
        expected = GITHUB_RELEASE.format(version=version)
        if entry.get("url") != expected:
            raise SystemExit(f"error: {path} {version} url must be {expected}")
        rows.append(entry)
    order = [row["version"] for row in rows]
    if order != sorted(order, key=version_key, reverse=True):
        raise SystemExit(f"error: {path} must be sorted newest-first")
    return rows


def load_releases(path: Path) -> dict:
    if not path.is_file():
        return {"releases": []}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise SystemExit(f"error: {path} is not valid JSON: {exc}") from exc
    return data


def upsert_release(path: Path, entry: dict) -> None:
    data = load_releases(path)
    releases = [row for row in data.get("releases", []) if isinstance(row, dict) and row.get("version") != entry["version"]]
    releases.append(entry)
    releases.sort(key=lambda row: version_key(str(row["version"])), reverse=True)
    data["releases"] = releases
    validate_releases(data, path=path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def notes(args: argparse.Namespace) -> tuple[str, list[str], dict]:
    version = args.version.lstrip("v")
    man = load_manifest(Path(args.manifest)) if args.manifest else {}
    repo = repo_root(args.repo or man.get("repo"))
    base = man.get("base") or args.base
    head = man.get("head") or args.head
    try:
        info = classify_changes(repo, base, head)
        vers = info["versions_after"]
        bumped = info["bumped_modules"]
        tree = tree_of(repo, head)
        head_sha = sha_of(repo, head)
    except SystemExit:
        raise
    except Exception as e:
        # Fall back to current tree versions if the base ref is missing.
        vers = {k: v for k, v in versions_at(repo, None).items() if k != "app"}
        bumped = man.get("changed_modules") or man.get("bumped_modules") or ["core"]
        info = {
            "changed_modules": bumped,
            "bumped_modules": bumped,
            "module_list": format_module_list(vers),
            "fallback_reason": str(e),
        }
        tree = man.get("tree") or ""
        head_sha = man.get("head") or ""

    if man.get("versions"):
        vers = man["versions"]
    if man.get("changed_modules"):
        bumped = list(man["changed_modules"])
        info["changed_modules"] = bumped
        info["bumped_modules"] = bumped
    module_list = format_module_list(vers)
    tags = release_tags(version, bumped, vers)
    merge = fill(args.merge or man.get("merge"), "<MERGE_SHA>")
    pr = args.pr or man.get("pr")
    if pr:
        pr_bit_en = f"PR #{pr}, https://github.com/itio-co/Kido-Game-Hub/pull/{pr}"
        pr_bit_th = pr_bit_en
    else:
        pr_bit_en = "PR #<N>, https://github.com/itio-co/Kido-Game-Hub/pull/<N>"
        pr_bit_th = pr_bit_en
    worker = fill(args.worker or man.get("worker_version"), "<WORKER_VERSION_ID>")
    rollback = fill(args.rollback or man.get("rollback_version"), "<PREVIOUS_LIVE_VERSION_ID>")
    rb_label = args.rollback_label or man.get("rollback_label")
    rb_suffix = f" ({rb_label})" if rb_label else ""
    deployed = fill(args.deployed or man.get("deployed"), "<DD Mmm YYYY HH:MM> UTC+7")
    title_en = maybe_file(args.title_en) or man.get("title_en") or "<English summary of the change>"
    title_th = maybe_file(args.title_th) or man.get("title_th") or "<สรุปภาษาไทย>"
    body_en = maybe_file(args.body_en) or man.get("body_en") or title_en
    body_th = maybe_file(args.body_th) or man.get("body_th") or title_th
    only_core = bumped == ["core"] or bumped == []
    tag_note = (
        f"Tags: nes-v{version} on the merge commit. Only core changed, so there are no extra module tags."
        if only_core
        else "Tags: "
        + ", ".join(tags)
        + " on the merge commit. Module tags are only for the changed non-core modules."
    )
    md = f"""# nes-v{version}

Title: Never Ending Story v{version}

Production deploy of {title_en} ({pr_bit_en}) from merge commit {merge}.

{body_en}

- Live: https://games.itio.space/never/
- Build: {version}
- Worker: nes-game version {worker}, deployed {deployed}
- Rollback Worker version: {rollback}{rb_suffix}

## Modules
{module_list}.

## ไทย
นำขึ้นโปรดักชันแล้ว: {title_th} ({pr_bit_th}) จากคอมมิต {merge}

{body_th}

- เล่นได้ที่: https://games.itio.space/never/
- เลข build: {version}
- Worker: nes-game เวอร์ชัน {worker} ขึ้นเมื่อ {deployed}
- Worker สำหรับย้อนกลับ: {rollback}{rb_suffix}

## เวอร์ชันโมดูล
{module_list}.

{tag_note}
"""
    meta = {
        "version": version,
        "tags": tags,
        "modules": vers,
        "changed_modules": bumped,
        "module_list": module_list,
        "head": head_sha,
        "tree": tree,
        "merge": args.merge,
        "pr": pr,
    }
    return md, tags, meta


def main() -> int:
    args = parse_args()
    if not args.version and not args.validate_releases:
        raise SystemExit("error: version is required unless --validate-releases is set")
    if args.validate_releases and not args.version and not args.update_releases:
        repo = repo_root(args.repo)
        path = releases_path(repo, args.releases_json)
        rows = validate_releases(load_releases(path), path=path)
        sys.stdout.write(f"{path}: {len(rows)} releases ok\n")
        return 0
    md, tags, meta = notes(args)
    text = md.rstrip() + "\n\n## Tags to create\n\n" + "\n".join(f"- `{t}`" for t in tags) + "\n"
    if args.out:
        out = Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(text, encoding="utf-8")
        (out.parent / "release-tags.json").write_text(
            json.dumps({"tags": tags, **{k: meta[k] for k in ("version", "changed_modules", "head", "tree")}}, indent=2)
            + "\n",
            encoding="utf-8",
        )
    if args.update_releases or args.validate_releases:
        repo = repo_root(args.repo or (load_manifest(Path(args.manifest)).get("repo") if args.manifest else None))
        path = releases_path(repo, args.releases_json)
        if args.update_releases:
            version = args.version.lstrip("v")
            title_en = maybe_file(args.title_en) or ""
            title_th = maybe_file(args.title_th) or ""
            body_en = maybe_file(args.body_en) or ""
            body_th = maybe_file(args.body_th) or ""
            if not title_en.strip():
                raise SystemExit("error: --update-releases needs --title-en")
            upsert_release(path, {
                "version": version,
                "date": parse_deployed_date(args.deployed),
                "title": {"en": title_en.strip(), "th": title_th.strip()},
                "body": {"en": body_en.strip(), "th": body_th.strip()},
                "url": GITHUB_RELEASE.format(version=version),
            })
            sys.stdout.write(f"updated {path} with v{version}\n")
        else:
            rows = validate_releases(load_releases(path), path=path)
            sys.stdout.write(f"{path}: {len(rows)} releases ok\n")
    sys.stdout.write(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
