---
name: nes-usage-log
description: >-
  Use when a Never Ending Story (NES) release ships, or when asked to record or
  show AI usage per NES release: appends one line (date, release, usage %,
  weekly limit % used) to the usage log.
---
# NES release usage log

One append-only CSV, header `date,release,usage_pct,limit_pct`. The default
path is `games/never-ending-story/.agents/tools/usage-log.csv` (gitignored, not
committed). Override with `--log` or `NES_USAGE_LOG`.

```bash
TOOLS=<kgh-checkout>/games/never-ending-story/.agents/tools
```

- `usage_pct`: weekly-limit percentage points this release used (after minus before).
- `limit_pct`: weekly limit % used so far, read right after the release.

## Record a release

1. Before starting the release work, call CheckSubscriptionUsage and note the weekly limit % used.
2. After the GitHub release is published, call CheckSubscriptionUsage again.
3. Run `$TOOLS/nes-usage-log.py <version> <after minus before> <after>` (add `--date YYYY-MM-DD` to backfill; date is Asia/Bangkok). It appends `YYYY-MM-DD,<version>,<usage_pct>,<limit_pct>`.
4. Tell the user both numbers in one line with the release.

## Notes

- The % is the plan's weekly limit, shared with other apps and including cloud-agent work. No per-step breakdown.
- If the limit resets mid-release, or hits 100%, note it to the user; still log the best estimate.
- To show the log, read the CSV (if present on this machine) and summarize. Do not commit the CSV or paste long usage histories into the repo.
