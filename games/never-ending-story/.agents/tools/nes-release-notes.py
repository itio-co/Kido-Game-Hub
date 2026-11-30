#!/usr/bin/env python3
"""Generate NES GitHub release notes (Thai + English) and the tag list.

Placeholders are left for PR number, merge sha, Worker version, and times when
those are not passed. Never reads or prints environment secrets.
"""
from __future__ import annotations

import argparse
import os
import json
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
    env = os.environ.get("NES_REPO")
    candidates = []
    if env:
        candidates.append(Path(env))
    here = Path.cwd()
    candidates.extend([here, *here.parents])
    # tools live at games/never-ending-story/.agents/tools
    candidates.extend(Path(__file__).resolve().parents)
    fallback = os.environ.get("NES_REPO_FALLBACK")
    if fallback:
        candidates.append(Path(fallback))
    candidates.append(Path("/workspace/kgh"))  # legacy box default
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
    p.add_argument("version", help="app version, e.g. 0.6.31 or v0.6.31")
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
    return p.parse_args()


def maybe_file(value: str | None) -> str | None:
    if not value:
        return None
    if value.startswith("@") and Path(value[1:]).is_file():
        return Path(value[1:]).read_text(encoding="utf-8").strip()
    return value.strip()


def fill(value: str | None, placeholder: str) -> str:
    return value if value else placeholder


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
    sys.stdout.write(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
