#!/usr/bin/env python3
"""Append one NES release's AI usage to usage-log.csv.

Usage comes from CheckSubscriptionUsage (weekly-limit percentage points used
by that release). The reading is not shell-accessible, so pass it as an
argument. Never reads or prints secrets.
"""
from __future__ import annotations

import argparse
import os
import csv
import re
import sys
from datetime import datetime, timezone, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path

BANGKOK = timezone(timedelta(hours=7))
def log_path() -> Path:
    env = os.environ.get("NES_USAGE_LOG")
    if env:
        return Path(env)
    return Path(__file__).resolve().parent / "usage-log.csv"


LOG = log_path()
FIELDS = ["date", "release", "usage_pct", "limit_pct"]


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("version", help="app version, e.g. 0.6.32 or v0.6.32")
    p.add_argument("pct", help="weekly-limit percentage points used by this release, e.g. 7.3")
    p.add_argument("limit", help="weekly limit used so far after this release, e.g. 95")
    p.add_argument(
        "--date",
        default=None,
        help="date as YYYY-MM-DD in UTC+7 Asia/Bangkok (default: today)",
    )
    p.add_argument(
        "--log",
        default=None,
        help="CSV path (default: NES_USAGE_LOG or usage-log.csv next to this script; not committed)",
    )
    return p.parse_args()


def normalize_version(raw: str) -> str:
    v = raw.strip()
    if v.lower().startswith("nes-"):
        v = v[4:]
    if v.lower().startswith("v"):
        v = v[1:]
    if not re.fullmatch(r"\d+\.\d+\.\d+", v):
        raise SystemExit(f"error: version must look like 0.6.32 (got {raw!r})")
    return v


def fmt_pct(raw: str, name: str = "usage_pct") -> str:
    text = raw.strip().rstrip("%")
    try:
        value = Decimal(text)
    except InvalidOperation:
        raise SystemExit(f"error: {name} must be a number (got {raw!r})")
    if value < 0:
        raise SystemExit(f"error: {name} cannot be negative (got {raw})")
    out = format(value.quantize(Decimal("0.0001")), "f").rstrip("0").rstrip(".")
    return out or "0"


def parse_date(raw: str | None) -> str:
    if raw is None or raw.strip() == "":
        return datetime.now(BANGKOK).strftime("%Y-%m-%d")
    text = raw.strip()
    try:
        dt = datetime.strptime(text, "%Y-%m-%d")
    except ValueError:
        raise SystemExit(f"error: --date must be YYYY-MM-DD (got {raw!r})")
    return dt.strftime("%Y-%m-%d")


def ensure_header(path: Path) -> None:
    if path.is_file() and path.stat().st_size > 0:
        return
    path.write_text(",".join(FIELDS) + "\n", encoding="utf-8")


def main() -> None:
    args = parse_args()
    global LOG
    if args.log:
        LOG = Path(args.log)
    row = {
        "date": parse_date(args.date),
        "release": normalize_version(args.version),
        "usage_pct": fmt_pct(args.pct),
        "limit_pct": fmt_pct(args.limit, "limit_pct"),
    }
    ensure_header(LOG)
    with LOG.open("a", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=FIELDS, lineterminator="\n")
        writer.writerow(row)
    print(f"appended {LOG}: {row['date']},{row['release']},{row['usage_pct']},{row['limit_pct']}")


if __name__ == "__main__":
    main()
