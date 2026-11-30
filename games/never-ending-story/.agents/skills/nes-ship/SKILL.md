---
name: nes-ship
description: >-
  When shipping, releasing, or deploying Never Ending Story (NES) to production:
  verify, hand off a tarball, deploy Worker nes-game, live-check, write release
  notes, log release usage, run the kido close-out, or QA overlays on a dark
  pink background. Not for the dev Worker or /dev/never/.
---
# NES production ship

Use this skill whenever a Never Ending Story change should go to production
(https://games.itio.space/never/, Worker `nes-game`). Follow the scripts in
`games/never-ending-story/.agents/tools/` (see its README.md) instead of
re-deriving the pipeline.

On a machine where those scripts are checked out as part of Kido-Game-Hub,
run them from that repo-relative path. Box-specific locations are configurable
(`NES_REPO`, `NES_WORK_DIR`, `NES_TOOLS_DIR`, `NES_USAGE_LOG`, `NES_KIDO_SKILL`,
`NES_KIDO_BRAINS`, `NES_CF_ACCOUNT_ID`); see [../../README.md](../../README.md).

```bash
TOOLS=<kgh-checkout>/games/never-ending-story/.agents/tools
# Optional, if you keep a copy or symlink of the tools elsewhere:
# TOOLS=${NES_TOOLS_DIR:-$TOOLS}
```

## Hard rules

- Production only. Never deploy, live-check, or bind to `nes-game-dev` or `https://games.itio.space/dev/never/`.
- One module bump, one PR, one production deploy, one app release. Group small same-module changes into a single ship rather than opening a new cycle for each tweak.
- Code and commit messages in English. Player-facing strings in `src/locales/*.json`. GDDs in Thai.
- Commits authored as `itio-kido <itio-kido@users.noreply.github.com>`.
- Every PR mention in user-facing text must be a clickable `https://github.com/itio-co/Kido-Game-Hub/pull/<N>` link.
- Self-merge only after `make verify` (or `nes-handoff.sh`) has passed. No githack previews.
- Never print or log `GOD_ADMIN_PASSWORD`, `STREAK_TOKEN_KEY`, player tokens, `MESHY_API_KEY`, `TRIPO_API_KEY`, `GH_NEW_TOKEN`, `GITLAB_TOKEN`, `NES_WISH_GRANT_TOKEN`, or system-account tokens (`nessa_…`). Do not log in to wrangler or read API tokens.
- Test cleanup deletes only the exact player IDs the test created. The stock live checks abort `/api/` and should create none.
- New overlays must be checked on dark pink `#8B1E4F` with `overlay-pink-qa.py` before they ship.
- God Mode (`god-mode`) is a different module from God admin (`god`).
- Every release appends one usage line via the `nes-usage-log` skill (steps 0 and 9).
- Every release also gets a kido close-out (step 8). See `tools/KIDO_RELEASE.md`. It is not a second deploy path; do not run `/kido deploy`.

## Scripts

Run from any cwd; pass `--repo` if the checkout is not obvious.

1. `nes-handoff.sh <version>`: `make verify`, version-bump check (only changed modules), author check, handoff tarball + `manifest.json` (branch, head sha, tree hash, changed modules, versions). `--dry-run` stops after the checks and manifest.
2. `nes-deploy.sh --sha <merge> --static-assets`: tree hash, reuse `dist` when `cache/build-meta.json` matches, stage Workers Static Assets, write Cloudflare MCP scripts under `work/deploy-*/cf/`. `--dry-run` writes the plan and does not update the Worker. `--rollback <version>` writes the rollback script. After a read-only `get-version` or a deploy, `--ingest-version` / `--ingest-result` record and print the Worker version id and the time in UTC+7 (Bangkok). Omitting `--static-assets` writes the older KV upload scripts; that is not the current production path (from 0.7.2).
3. `nes-live-check.sh`: 390x844 screenshot plus `calendarPanelLayout` and `photoPanelLayout` e2e. All abort `/api/`. Use `--expect-version <v>`. Needs a checkout with `node_modules`.
4. `nes-release-notes.py <version>`: Thai + English notes (build number, full module list, placeholders for PR / merge / Worker ids / times) and the exact tag list: `nes-vX.Y.Z` plus `nes-<module>@<ver>` only for changed non-core modules. Before the production patch, run it once with `--update-releases` so `src/data/releases.json` gets this version (commit that with the release). Do **not** pass `--update-releases` again at GitHub Release time. `--validate-releases` checks the catalog without writing notes.
5. `overlay-pink-qa.py <png...>`: contact sheets on `#8B1E4F` and the room backdrop, plus halo / edge metrics.
6. `nes-usage-log.py <version> <pct> <limit>`: appends `date,release,usage_pct,limit_pct` to `usage-log.csv` (gitignored; override with `--log` or `NES_USAGE_LOG`).

## Flow

0. **Usage baseline.** Follow the `nes-usage-log` skill: note the CheckSubscriptionUsage weekly % before any work.
1. **Batch.** If several open requests touch the same module, implement them together and bump that module once. Do not start a second ship cycle for a follow-up that could have ridden along.
2. **Implement and verify locally.** Keep the work on a feature branch (`cursor/<slug>`). Run overlay QA if assets changed.
2b. **List kido stories and write the in-game catalog (before the user says "release").** Show the user every kido story in this version (slug + one-line what it delivered). Then run `nes-release-notes.py X.Y.Z --update-releases` and commit `src/data/releases.json`. Wait for the user to say "release" before deploying.
3. **Handoff** (no push from a box that cannot `git push`):

   ```bash
   $TOOLS/nes-handoff.sh X.Y.Z \
     --branch cursor/<slug> \
     --title-en "..." --title-th "..."
   ```

   This writes `$NES_WORK_DIR/nes-vX.Y.Z-handoff.tar.gz` (on the itio box, `/workspace` when writable). If `make verify` already ran on this tree, `--skip-verify` is allowed.
4. **Push, PR, merge** (cloud agent, or any machine with git auth). A typical agent box cannot `git push`. Hand the tarball to a cloud agent: fetch the bundle, push the branch, open the PR with `PR_BODY.md`, merge it, and return the PR number and merge sha. Do not deploy from the cloud agent.
5. **Deploy** (box + Cloudflare MCP `execute` only), Workers Static Assets path from 0.7.2:

   ```bash
   $TOOLS/nes-deploy.sh --sha <merge> --static-assets --repo <checkout>
   ```

   If the merge tree equals the handoff tree, reuse `dist`. Then follow the generated `PLAN.md`:

   - MCP-execute `cf/get-version.js` (read-only). Clean the saved result with `python3 $TOOLS/lib/clean_mcp.py SAVED OUT`, then `$TOOLS/nes-deploy.sh --ingest-version OUT` records the rollback target. Delete `SAVED`.
   - MCP-execute `cf/assets-session.js` (`write_to_file: true`). Clean it the same way. Saved session/upload results carry short-lived upload tokens: never print them.
   - `$TOOLS/nes-deploy.sh --assets-upload-local DIR/assets-session-result.json --out DIR` uploads from the box (session JWT is read from the file, never printed or put on a command line) and writes `cf/put-worker-assets.js`.
   - MCP-execute `cf/put-worker-assets.js` (`write_to_file: true`). Clean, then `$TOOLS/nes-deploy.sh --ingest-result FILE` prints the new version id and the deploy time in UTC+7.
   - `$TOOLS/nes-deploy.sh --assets-finish DIR` keeps the manifest for the next diff and deletes token-bearing files. Also delete the saved MCP result files of the session/upload steps.

   Use `$file:/absolute/path` so MCP scripts are not pasted into chat. Do not run upload or put-worker steps during a dry run.

   `nes-deploy.sh` does not apply D1 migrations and does not create or rotate secrets. If the release adds a table or a Worker secret, follow `tools/README.md` (set secrets as `secret_text` inside the execute script and never print them; confirm `keep_bindings: ["secret_text", "secret_key", "secrets_store_secret"]` and no dev `APP_BASE` before put-worker).
6. **Live check:**

   ```bash
   $TOOLS/nes-live-check.sh --expect-version X.Y.Z --repo <checkout-with-node_modules>
   ```

   On failure, `$TOOLS/nes-deploy.sh --rollback <recorded-version>` and MCP-execute the written rollback script. Do not leave production broken.
7. **GitHub Release.** Fill PR number, merge sha, Worker version, rollback id, and deploy time into the notes (or pass them to `nes-release-notes.py` **without** `--update-releases`; the catalog was already updated in step 2b). The cloud agent creates the tags listed in the notes (`nes-vX.Y.Z` plus `nes-<module>@<ver>` for changed non-core modules) and publishes the GitHub Release (Thai + English, build number, module list). Mark it latest.
8. **Kido release.** After the GitHub Release exists, follow `tools/KIDO_RELEASE.md` for the kido(s) whose work actually shipped in this version: changelog, close, receipt, push the brain branch. Do not run `/kido deploy`.
9. **Usage log.** Follow the `nes-usage-log` skill to append the release's line and tell the user.

## What stays manual

- Git push, opening/merging the PR, and creating GitHub tags/releases when the current machine has no working git auth.
- The Cloudflare MCP `execute` calls themselves (the scripts only write the JS).
- The human-language summary of the change (`--title-en` / `--title-th` / body).
- Visual judgement of the pink contact sheet (metrics catch halos and hard alpha steps; they do not replace a look).

## Security reminders

Generated Worker metadata must keep existing secret bindings by name only and must not set `APP_BASE` to a dev path. Never dump the environment. Never embed credentials in plan files, logs, or release notes. Never commit `tools/cache/`, `tools/work/`, `usage-log.csv`, or saved MCP result files.
