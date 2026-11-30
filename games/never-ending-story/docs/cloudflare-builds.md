# Cloudflare Workers Builds for `nes-game` (operator steps)

These steps are for the operator only. Agents do not install the GitHub app, connect Builds, enter secrets, push `release/nes`, or promote a Worker version. Never connect Builds to `nes-game-dev`. Never print secret values.

Story: `nes-cf-builds-secrets`.

## What the repo already has

- `wrangler.jsonc` in this folder: `name` is `nes-game`, production resources only, no dev `APP_BASE`, no secret values, no D1 migration array.
- `scripts/cloudflare/stage-assets.mjs` plus `scripts/cloudflare/merge-old-chunks.mjs` so a new asset set still contains the previous release's hashed `/never/assets/*` files (old tabs / cached service worker).
- Runtime dual-read: `env.GOD_ADMIN_PASSWORD` / `env.STREAK_TOKEN_KEY` (`secret_text`) first, then `await env.GOD_ADMIN_PASSWORD_STORE.get()` / `STREAK_TOKEN_KEY_STORE.get()` if the string is missing. Store bindings are not in `wrangler.jsonc` until you add a real `store_id`.
- Box/MCP deploys still use `nes-deploy.sh`. Generated metadata keeps `secret_text`, `secret_key`, and `secrets_store_secret` via `keep_bindings` and still refuses a live dev `APP_BASE`.

## Dashboard settings (do this in the Cloudflare dashboard)

1. Install the [Cloudflare GitHub app](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/) on the `itio-co` organization, with access to `itio-co/Kido-Game-Hub`.
2. Open Worker **`nes-game` only** → Settings → Builds → Connect, pick GitHub and that repo.
3. Production branch: `release/nes`. Create and push that branch only when releasing. Do not auto-deploy every merge to `main`.
4. Turn **Enable Preview Builds** off. Leave builds on non-production branches off. No githack or preview deploys.
5. Root directory: `/` (the monorepo root).
6. Pin `NODE_VERSION=22` in Builds environment variables (not a runtime secret).
7. Watch paths
   - Include: `games/never-ending-story/*`, `packages/*`, `Makefile`, `package.json`, `package-lock.json`
   - Exclude: `games/starship/*`
8. Build command (dependency install is automatic when a lockfile exists):

```
make verify && node games/never-ending-story/scripts/cloudflare/stage-assets.mjs games/never-ending-story/dist games/never-ending-story/.assets-stage /never && node games/never-ending-story/scripts/cloudflare/merge-old-chunks.mjs games/never-ending-story/.assets-stage
```

9. Deploy command — upload a Worker version only, never promote it automatically:

```
npx wrangler versions upload -c games/never-ending-story/wrangler.jsonc
```

Do not set this to `npx wrangler deploy`. After the version is up and live-check passes, wait for the user to say "release", then promote the version the same way as today.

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
