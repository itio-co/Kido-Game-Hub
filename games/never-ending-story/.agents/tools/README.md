# NES ship tools

Deterministic helpers for a Never Ending Story production ship, so a release is a few commands plus the steps a typical agent box cannot do itself (git push, PR, merge, GitHub Release, and the Cloudflare MCP `execute` calls).

These scripts live at `games/never-ending-story/.agents/tools/` in [Kido-Game-Hub](https://github.com/itio-co/Kido-Game-Hub). Agent procedure: [../skills/nes-ship/SKILL.md](../skills/nes-ship/SKILL.md). After the GitHub Release, follow [KIDO_RELEASE.md](KIDO_RELEASE.md).

On a machine where a writable `/workspace` exists (the itio box), handoff tarballs and live-check output default there. Set `NES_WORK_DIR`, `NES_REPO`, `NES_USAGE_LOG`, `NES_KIDO_SKILL`, `NES_KIDO_BRAINS`, or `NES_CF_ACCOUNT_ID` if those defaults do not fit. See [../README.md](../README.md).

Production only: Worker `nes-game` at https://games.itio.space/never/. Never point these scripts at `nes-game-dev` or `/dev/never/`.

## Scripts

| Script | Purpose |
|---|---|
| `nes-handoff.sh <version>` | Run `make verify`, check that only changed modules were version-bumped and that commits are `itio-kido`, then write a handoff tarball + `manifest.json`. |
| `nes-deploy.sh` | Prod-only `nes-game` deploy from a merged sha: tree-hash, reuse `dist` when the stamp matches, record the live Worker version as the rollback target, write Cloudflare MCP scripts, print the new version id and time in UTC+7. `--rollback <version>` writes the rollback script. `--dry-run` does not update the Worker. |
| `nes-live-check.sh` | 390×844 screenshot plus the existing calendar and photo e2e specs. All of them abort `/api/`, so no server players are created. Prints a pass/fail summary and screenshot paths. |
| `nes-release-notes.py <version>` | Write Thai + English release notes (build number, module list, changed-module tags) and the exact tag list to create. `--update-releases` upserts `src/data/releases.json` once, before the patch; do not pass it again at ship time. |
| `overlay-pink-qa.py <png...>` | Composite overlays on `#8B1E4F` and the room backdrop, write a contact sheet, and report halo / edge metrics (pixels brighter than the wall, alpha steps). |
| `nes-usage-log.py <version> <pct> <limit>` | Append one line to `usage-log.csv` (gitignored; override with `--log` or `NES_USAGE_LOG`) with the date, release, weekly-limit percentage points used by that ship, and the weekly limit used so far after it. |

## Paths

```bash
# From a Kido-Game-Hub checkout:
TOOLS=games/never-ending-story/.agents/tools
# Or an absolute path to this directory (e.g. a box copy or $NES_TOOLS_DIR).
```

## Typical ship

1. Group small same-module changes into one ship. One module bump, one PR, one deploy, one app release.
2. From the repo, after the work is committed as `itio-kido <itio-kido@users.noreply.github.com>`:

```bash
$TOOLS/nes-handoff.sh 0.6.32 \
  --branch cursor/short-slug \
  --title-en "…" --title-th "…"
```

3. A cloud agent (the box cannot `git push`) fetches the bundle, opens the PR, and merges it.
4. Deploy the merge commit:

`nes-deploy.sh` uploads KV and puts the Worker only. It does not apply D1
migrations and it does not create or rotate secrets.

- If the release adds a D1 table or column, apply that SQL to the production
  database `nes-game` (`65eaf360-4c9b-4a55-a8ec-e4d0be0e9d18`) first. Use a
  Cloudflare MCP `execute` script that `POST`s the idempotent statement (for
  0.6.39, `worker/migrations/003_streak.sql`: `CREATE TABLE IF NOT EXISTS
  player_streak ...`) to `/accounts/{accountId}/d1/database/{PROD_D1}/query`.
  Never point the script at the dev database. Some Workers also create a table
  on first use; still apply the migration before first traffic when you can.
- If the release adds a Worker secret (for 0.6.39, `STREAK_TOKEN_KEY`), set it
  once on `nes-game` as `secret_text`. Generate the value inside the execute
  script and never print, log, or return it. Do not rotate a secret that is
  already set unless you intend to invalidate client tokens.
- Before `put-worker.js` / `put-worker-assets.js`, confirm its metadata uses
  `keep_bindings: ["secret_text", "secret_key", "secrets_store_secret"]` (this keeps every secret by
  name, including `GOD_ADMIN_PASSWORD` and `STREAK_TOKEN_KEY`), includes the
  `observability` object from `wrangler.jsonc` (logs, traces, and `issues.enabled`;
  the Workers API field is `issues`, not the dashboard's `issue_detection`),
  and does not set a dev `APP_BASE`.
- MCP `execute` scripts must be a bare `async () => { ... }` function: no
  leading `//` comments, and no trailing `};`.

```bash
$TOOLS/nes-deploy.sh --sha <merge>
# MCP-execute work/deploy-*/cf/get-version.js  (read-only)
$TOOLS/nes-deploy.sh --ingest-version /path/to/result.json
# MCP-execute each kvN.js, then put-worker.js
$TOOLS/nes-deploy.sh --ingest-result /path/to/result.json
$TOOLS/nes-live-check.sh --expect-version 0.6.32
```

5. Fill PR number, merge sha, Worker ids and deploy time into the notes, then have the cloud agent create `nes-v0.6.32` and any `nes-<module>@<ver>` tags listed by `nes-release-notes.py`.

`--dry-run` on `nes-handoff.sh` / `nes-deploy.sh` is safe: checks and files only, no push and no Worker change. `nes-live-check.sh` against production is read-only (API routes are aborted).

## Overlay QA

```bash
$TOOLS/overlay-pink-qa.py --out /tmp/pink-qa \
  games/never-ending-story/public/img/decor/calendar-wooden-home.png \
  games/never-ending-story/public/img/decor/keepsake-shelf-grandpa-photo.png
```

Check the pink contact sheet before shipping any new overlay.

## Security

Scripts never print or log `GOD_ADMIN_PASSWORD`, `STREAK_TOKEN_KEY`, player tokens, `MESHY_API_KEY`, `TRIPO_API_KEY`, `GH_NEW_TOKEN`, `GITLAB_TOKEN`, `NES_WISH_GRANT_TOKEN`, or system-account tokens (`nessa_…`). They do not read those variables, do not call wrangler login, and do not embed API tokens in the generated Cloudflare scripts (MCP `execute` uses the connected session). Generated `put-worker.js` keeps existing secret bindings by type (`keep_bindings: ["secret_text", "secret_key", "secrets_store_secret"]`) and never resends secret values.

On a failed live check, roll back to the recorded Worker version. Delete only the exact test player IDs that this ship created, if any.

See [../skills/nes-ship/SKILL.md](../skills/nes-ship/SKILL.md) for the agent-facing procedure.

## Workers Static Assets deploy (from 0.7.2, NEG-44)

`nes-deploy.sh --sha <merge> --static-assets` stages `dist` under `/never/` with the repo's
`scripts/cloudflare/stage-assets.mjs`, then `lib/deploy_assets.py` writes Cloudflare MCP scripts
instead of KV batches (no KV writes). Follow the generated `PLAN.md`:

1. `cf/get-version.js` → `python3 lib/clean_mcp.py SAVED gv.json` → `--ingest-version gv.json` (rollback target).
2. `cf/assets-session.js` (write_to_file) → `python3 lib/clean_mcp.py SAVED DIR/assets-session-result.json`, delete SAVED.
3. `--assets-upload-local DIR/assets-session-result.json --out DIR`: uploads the buckets from the box
   (python urllib, Bearer = session JWT read from the file, never printed or on a command line),
   writes `cf/put-worker-assets.js`, deletes the session file. Approved by the owner for 0.7.2 on.
4. `cf/put-worker-assets.js` (write_to_file) → clean → `--ingest-result FILE`.
5. `--assets-finish DIR` keeps the manifest for the next diff and deletes token-bearing files.

Why the box: the MCP sandbox `fetch` to api.cloudflare.com cannot send the upload JWT (401 "Unauthorized"),
and `cloudflare.request()` always sends the session's own auth, which the upload endpoint rejects.
The MCP one-shot / `assets-upN.js` paths are switched off (`MCP_UPLOAD = False`). Saved MCP results of
the session/put steps carry 1-hour tokens: never print them, delete them after the deploy.
`nes-live-check.sh` needs a checkout with `node_modules` (Playwright is already in the monorepo lockfile; `npm install` at the repo root is enough). Pass `--repo PATH` if auto-detect is wrong. The script will symlink this tools directory to the repo's `node_modules` when needed.
Rollback is unchanged (`--rollback <version>`); KV keeps every pre-switch file.
