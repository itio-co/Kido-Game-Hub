# NES agent skills

Skills and scripts used to ship Never Ending Story (NES) to production.

| Path | What it is |
|---|---|
| [skills/nes-ship/SKILL.md](skills/nes-ship/SKILL.md) | Production ship: verify, hand off, deploy Worker `nes-game`, live-check, release, kido close-out, overlay QA |
| [skills/nes-usage-log/SKILL.md](skills/nes-usage-log/SKILL.md) | Append one AI-usage line after each production release |
| [tools/](tools/README.md) | Scripts those skills run |
| [tools/KIDO_RELEASE.md](tools/KIDO_RELEASE.md) | Post-ship kido changelog / close / receipt (not a second deploy path) |

This folder sits next to `games/never-ending-story/AGENTS.md`. There was no
existing `.agents/`, `.cursor/skills`, or `.claude/skills` tree in the
monorepo, so NES-specific skills live here rather than at the repo root or
under a one-off `Agent/Skill` name.

Generated artifacts (`tools/cache/`, `tools/work/`, `tools/usage-log.csv`) are
gitignored and must not be committed.

Optional environment variables (box-specific paths; none are required when you
run the scripts from a Kido-Game-Hub checkout):

| Variable | Purpose |
|---|---|
| `NES_REPO` | Kido-Game-Hub checkout, if auto-detect from cwd / this folder fails |
| `NES_WORK_DIR` | Directory for handoff tarballs and live-check output (box default: `/workspace`) |
| `NES_USAGE_LOG` | Path to the usage CSV (default: `tools/usage-log.csv`, untracked) |
| `NES_KIDO_SKILL` | kido-skill checkout for the kido release close-out |
| `NES_KIDO_BRAINS` | never-ending-story brain checkout, until the game-repo submodule exists |
| `NES_CF_ACCOUNT_ID` | Optional check that a Static Assets upload session belongs to the expected Cloudflare account. Prefer the `accountId` already present in the saved session result. |
