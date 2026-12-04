"""Observability settings for nes-game Worker script-upload metadata.

Mirrors games/never-ending-story/wrangler.jsonc so a nes-deploy.sh upload does
not wipe dashboard Observability. The Workers upload API and official Wrangler
config use `observability.issues`, not the dashboard snippet's
`issue_detection`. The upload schema also requires `observability.enabled`.
"""
from __future__ import annotations

import copy
import json
import re
from pathlib import Path
from typing import Any

# Fallback if wrangler.jsonc cannot be read. Keep in sync with wrangler.jsonc.
DEFAULT_OBSERVABILITY: dict[str, Any] = {
    "enabled": True,
    "logs": {
        "enabled": True,
        "head_sampling_rate": 1,
        "invocation_logs": True,
        "persist": True,
    },
    "traces": {
        "enabled": True,
        "head_sampling_rate": 1,
        "persist": True,
    },
    "issues": {"enabled": True},
}

# Fields accepted on the Workers script-upload metadata `observability` object
# (Cloudflare OpenAPI: PUT /accounts/{account_id}/workers/scripts/{script_name}).
API_KEYS = (
    "enabled",
    "head_sampling_rate",
    "logs",
    "traces",
    "issues",
    "agents",
    "redact_query_string",
)


def strip_jsonc(text: str) -> str:
    text = re.sub(r"/\*[\s\S]*?\*/", "", text)
    return re.sub(r"^\s*//.*$", "", text, flags=re.M)


def normalize_observability(obs: dict[str, Any]) -> dict[str, Any]:
    raw = dict(obs)
    # Dashboard "sync this into wrangler" snippet uses issue_detection;
    # Wrangler docs and the upload API use issues.
    if "issue_detection" in raw and "issues" not in raw:
        raw["issues"] = raw.pop("issue_detection")
    else:
        raw.pop("issue_detection", None)
    out = {k: raw[k] for k in API_KEYS if k in raw}
    if "enabled" not in out:
        for section in ("logs", "traces", "issues"):
            val = out.get(section)
            if isinstance(val, dict) and val.get("enabled"):
                out["enabled"] = True
                break
    return out


def find_wrangler(
    explicit: Path | str | None = None, hint: Path | str | None = None
) -> Path | None:
    candidates: list[Path] = []
    if explicit:
        candidates.append(Path(explicit))
    if hint:
        h = Path(hint)
        # Only treat the hint itself as wrangler.jsonc; worker.js / dist paths are directories or other files.
        if h.name == "wrangler.jsonc":
            candidates.append(h)
        candidates.extend(
            [
                h / "wrangler.jsonc",
                h.parent / "wrangler.jsonc",
                h.parent.parent / "wrangler.jsonc",
            ]
        )
    candidates.append(Path("wrangler.jsonc"))
    # .agents/tools/lib -> game dir. nes-tools/lib has no wrangler sibling.
    here = Path(__file__).resolve().parent
    candidates.append(here.parent.parent / "wrangler.jsonc")
    seen: set[Path] = set()
    for p in candidates:
        try:
            resolved = p.resolve()
        except OSError:
            continue
        if resolved in seen or not resolved.is_file():
            continue
        seen.add(resolved)
        return resolved
    return None


def load_observability(
    explicit: Path | str | None = None, hint: Path | str | None = None
) -> dict[str, Any]:
    path = find_wrangler(explicit, hint)
    if path is None:
        return copy.deepcopy(DEFAULT_OBSERVABILITY)
    data = json.loads(strip_jsonc(path.read_text(encoding="utf-8")))
    obs = data.get("observability")
    if not isinstance(obs, dict):
        return copy.deepcopy(DEFAULT_OBSERVABILITY)
    return normalize_observability(obs)
