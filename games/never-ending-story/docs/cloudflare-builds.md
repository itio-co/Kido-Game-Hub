# Cloudflare Workers Builds for `nes-game` (operator steps)

These steps are for the operator only. Agents do not install the GitHub app, connect Builds, enter secrets, or change Builds settings. Never connect Builds to `nes-game-dev`. Never print secret values.

Story: `nes-cf-builds-secrets`.

## What the repo already has

- `wrangler.jsonc` in this folder: `name` is `nes-game`, production resources only, no dev `APP_BASE`, no secret values, no D1 migration array.
- `scripts/cloudflare/stage-assets.mjs` plus `scripts/cloudflare/merge-old-chunks.mjs` so a new asset set still contains the previous release's hashed `/never/assets/*` files (old tabs / cached service worker).
- Runtime dual-read: `env.GOD_ADMIN_PASSWORD` / `env.STREAK_TOKEN_KEY` (`secret_text`) first, then `await env.GOD_ADMIN_PASSWORD_STORE.get()` / `STREAK_TOKEN_KEY_STORE.get()` if the string is missing. Store bindings are not in `wrangler.jsonc` until you add a real `store_id`.
- Box/MCP deploys still use `nes-deploy.sh`. Generated metadata keeps `secret_text`, `secret_key`, and `secrets_store_secret` via `keep_bindings` and still refuses a live dev `APP_BASE`.

## Dashboard settings (do this in the Cloudflare dashboard)

1. Install the [Cloudflare GitHub app](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/) on the `itio-co` organization, with access to `itio-co/Kido-Game-Hub`.
2. Open Worker **`nes-game` only** → Settings → Builds → Connect, pick GitHub and that repo.
3. Production branch: `main`. Every merge (push) to `main` triggers a Workers Build, and a successful build deploys Worker `nes-game` to production (https://games.itio.space/never/). There is no `release/nes` branch. The release gate is the owner's approval and merge of the release PR into `main`.
4. Only `main` builds. Builds on non-production branches are off (the "Deploy non-production branches" trigger, which ran `wrangler versions upload` for every non-main branch, was removed). No preview uploads, no githack or preview deploys.
5. Root directory: `/` (the monorepo root).
6. Pin `NODE_VERSION=22` in Builds environment variables (not a runtime secret).
7. Watch paths. Enter them as plain paths, **without backticks or quotes**: a path wrapped in backticks never matches, so every push is skipped and no build starts (this is what stopped the 0.11.3 merge from building).
   - Include: `games/never-ending-story/*`, `packages/*`, `Makefile`, `package.json`, `package-lock.json`
   - Exclude: `games/starship/*`, `games/never-ending-story/docs/*`
   - Changes only under `games/never-ending-story/docs/` therefore do not trigger a build.
8. Build command (dependency install is automatic when a lockfile exists):

```
make verify && node games/never-ending-story/scripts/cloudflare/stage-assets.mjs games/never-ending-story/dist games/never-ending-story/.assets-stage /never && node games/never-ending-story/scripts/cloudflare/merge-old-chunks.mjs games/never-ending-story/.assets-stage
```

9. Deploy command — deploy the built Worker to production:

```
npx wrangler deploy -c games/never-ending-story/wrangler.jsonc
```

A successful build on `main` goes to production directly; there is no separate `wrangler versions upload` and dashboard-promote step. After the deploy, run the production live check (`nes-live-check.sh --expect-version <version>`).

The build command in step 8 runs `make verify` (checks, tests, build), then `stage-assets.mjs` (copies `dist` into `.assets-stage` under `/never`), then `merge-old-chunks.mjs` (adds the previous release's hashed `/never/assets/*` files to the stage).

## Troubleshooting: a merge to `main` did not produce a build

If production still serves the previous version and the Builds list in the dashboard still shows the previous commit (for example, after merging a release PR), the merge did not start a build.

- **Do not retry the old build.** A retry rebuilds the commit that build was for, so it only redeploys the old version.
- Check that the production branch in Settings → Builds is `main` and that Builds is still connected to `itio-co/Kido-Game-Hub`.
- To start a new build of the current `main`, push a new commit to `main` (for example a small docs-only PR that the owner merges). The new push makes Builds pick up the latest `main`.
- Fallback: deploy the merge commit from the box with `nes-deploy.sh --sha <merge>`, then run the live check.

### Current build trigger (as configured)

The production trigger for `nes-game` (trigger `9f583491-d90c-4d0b-96c6-5de2acb4f7d9`) is:

| Setting | Value |
|---|---|
| `branch_includes` | `main` |
| `path_includes` | `games/never-ending-story/*`, `packages/*`, `Makefile`, `package.json`, `package-lock.json` |
| `path_excludes` | `games/starship/*`, `games/never-ending-story/docs/*` |
| Deploy command | `npx wrangler deploy -c games/never-ending-story/wrangler.jsonc` |

There is no trigger for non-production branches.

### Starting a build by hand through the API

If a merge did not start a build, a build of a chosen commit can be started through the Cloudflare API (needs the Workers CI permission):

```
POST /accounts/<account_id>/builds/triggers/<trigger_uuid>/builds
{ "branch": "main", "commit_hash": "<full commit sha>" }
```

Use the production trigger above and the commit that is on `main`. Then watch `GET /accounts/<account_id>/builds/builds/<build_uuid>` until it finishes, and run the live check. A retry of an old build rebuilds that old build's commit, so do not use retry to pick up a newer commit.

## Secrets Store (masked card, not chat)

Worker secrets today are `GOD_ADMIN_PASSWORD` and `STREAK_TOKEN_KEY` (`secret_text`). Cloudflare cannot read the current values back, so you must re-enter them if you also want them in the account Secrets Store.

1. In the dashboard, open Secrets Store (created automatically for an admin) and add two secrets with scope `workers`, names `NES_GOD_ADMIN_PASSWORD` and `NES_STREAK_TOKEN_KEY`. Type the values into a masked card or the dashboard field. Do not paste them into chat.
2. Copy the store id, then add this block to `wrangler.jsonc` (same `store_id` for both; different binding names from the `secret_text`):

```jsonc
"secrets_store_secrets": [
  { "binding": "GOD_ADMIN_PASSWORD_STORE", "store_id": "<STORE_ID>", "secret_name": "NES_GOD_ADMIN_PASSWORD" },
  { "binding": "STREAK_TOKEN_KEY_STORE", "store_id": "<STORE_ID>", "secret_name": "NES_STREAK_TOKEN_KEY" }
]
```

3. Deploy a dual-read version without deleting the existing Worker secrets. Only retire `secret_text` in a later, separate release after God login and the streak cycle have been checked on production.

Build-time variables are a different system; do not put these runtime secrets there.

## Rollback

If a Builds run exceeds 20 minutes, drops old chunks, or overwrites routes/bindings, disconnect Builds (Settings → Builds → Disconnect) and go back to `nes-deploy.sh`. Older Worker versions and the KV namespace remain.
