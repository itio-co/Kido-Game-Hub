# Deploy to games.itio.space/never (Cloudflare)

Live: https://games.itio.space/never/ (`/never` redirects to `/never/`).

| Piece | Value |
|---|---|
| Worker | `nes-game` (`worker/index.ts`, bundled with `npx rolldown worker/index.ts --format esm`) |
| Static files | From 0.7.2: Workers Static Assets, binding `ASSETS`, files staged under `/never/` by `scripts/cloudflare/stage-assets.mjs` (plus a generated `_headers`). Routing: `html_handling: none`, `not_found_handling: none`, `run_worker_first` for `/never`, `/never/`, `index.html`, `god.html`, `/god`, `/god/*`, `/callback`, `/s/*`, `/r/*` (share and room pages plus their `og.png`), `/api/*` (including `/api/share/*`), `modules.json`. Fallback and god snapshots: Workers KV `nes-game-assets` (`fd398000ddb740198d25474d340f9d13`), binding `ASSETS_KV`, key = path under `/never` (e.g. `/index.html`), metadata `{ct, h}` |
| Database | D1 `nes-game` (`65eaf360-4c9b-4a55-a8ec-e4d0be0e9d18`), binding `DB`, schema `worker/schema.sql` (idempotent) |
| DNS | `games.itio.space` AAAA `100::` proxied (placeholder origin for the route) |
| Route | `games.itio.space/never*` → `nes-game` |

Static Assets upload without wrangler (0.7.2): `POST /workers/scripts/{name}/assets-upload-session` with the manifest (`/never/...` → `{hash, size}`), then `POST /workers/assets/upload?base64=true` as multipart with the session JWT as `Authorization: Bearer` (only files Cloudflare asks for in `buckets`), then PUT the Worker with `assets: {jwt: <completion>, config}` and an `assets` binding. The box tooling (`nes-tools`, `deploy_assets.py`) writes these as Cloudflare MCP `execute` scripts; the upload step uses the sandbox `fetch` because `cloudflare.request()` always sends the session's own auth. Upload JWTs live only in box files and are never printed. Until 0.7.0 the files were in KV and served by the Worker (ETag, `immutable` cache for `/assets/*`, `no-cache` for HTML).

## Steps (any machine with API access)

1. `npm run build` (Vite `base: './'` → works under `/never/`; routing is hash-based).
2. Upload `dist/*` to KV with bulk PUT `/accounts/{acct}/storage/kv/namespaces/{ns}/bulk` — `[{key, value(base64), base64:true, metadata:{ct,h}}]`. `scripts/cloudflare/mk.mjs` + `kv.mjs` build the manifest and ≤2 MB batches. Keep old hashed `/assets/*` keys (clients with an old cached `index.html` still need them).
3. Apply `worker/schema.sql` with D1 `/query`. If the database already exists from before 0.6.11, also run `worker/migrations/002_ruleset.sql` once (adds `runs.ruleset` and backfills the v0.6.10 ruleset). Skip that file on a brand-new database that already got the column from `schema.sql`.
   From 0.6.39, `worker/migrations/003_streak.sql` adds `player_streak` (the Worker also creates it on first use, so this step is optional).
   From 0.6.40 (player roles), `worker/migrations/004_roles.sql` adds `players.role`, `role_updated_at`, `role_updated_by`. It is optional because the Worker adds the columns itself on first role read; run it once if you want the schema in place before traffic (a second run fails with "duplicate column name", harmless). It promotes nobody: designate the first `god` / `super_god` players from `/never/god` with the admin password. No new secret.
   `worker/migrations/005_wishes.sql` adds `god_wishes` for the God Mode Wish inbox (the Worker also creates it on first use, so this step is optional). No new Cloudflare resource or secret: it reuses D1 `DB`, KV `ASSETS_KV` (inspect links) and `GOD_ADMIN_PASSWORD`.
4. Secrets: `GOD_ADMIN_PASSWORD` and, from 0.6.39, `STREAK_TOKEN_KEY` (random 32 bytes, base64). Set them as Worker secrets only, never in source or metadata; generate the value inside the call that sets it so it is never printed. Deploys keep existing secret bindings.
5. PUT the worker script (multipart: metadata `{main_module, compatibility_date, bindings:[kv ASSETS_KV, d1 DB, assets ASSETS], keep_bindings, observability}` + `worker.js`). `observability` must be copied from `wrangler.jsonc` (logs, traces, and `issues.enabled` — the Workers API field is `issues`, not the dashboard's `issue_detection`). Omitting it turns Observability off.

A GitHub Action would need a `CLOUDFLARE_API_TOKEN` secret with Workers Scripts/KV/D1 edit on the account (not created).

## Isolated spaces

Deployment spaces use `/<space>/never/`, with `dev` at
`https://games.itio.space/dev/never/`. Legacy production stays `/never/`.
Set the Worker plain-text `APP_BASE` binding to `/dev/never` for the dev release;
omitting it retains `/never`. Each space needs its own Worker, KV namespace, D1
and admin secret. Do not bind a dev Worker to production resources or copy data.

The Worker injects the base into both HTML entries. Client API calls and local
save/draft keys use that base; production storage keys remain unchanged. God
uses a partition-specific cookie name and path. Non-production service workers
are network-only and do not create or clear caches. This is operational isolation,
not an origin security boundary: same-host JavaScript can access other paths.
Use separate origins if untrusted code must be isolated.

Dev resources provisioned for this release:
- Worker target: `nes-game-dev`
- KV: `nes-game-dev-assets` (`1f761c42cfb240afb23e5ff941ad3d9e`)
- D1: `nes-game-dev` (`6a7404ed-8e15-447d-800f-a8eea69af505`)
- Intended route: `games.itio.space/dev/never/*` (activate only after upload/tests)

This does not implement independently released frontend modules. Build game/God
as before and upload the resulting artifacts only to the selected space's KV.
The localhost editor save endpoint is not a hosted authoring backend.

## Workers Builds and Secrets Store (0.8.1, story `nes-cf-builds-secrets`)

Production `wrangler.jsonc` lives in this folder (`name`: `nes-game`). It never sets a dev `APP_BASE` and never contains secret values. Old hashed `/never/assets/*` files are merged by `scripts/cloudflare/merge-old-chunks.mjs` before `wrangler versions upload`. The Worker reads `GOD_ADMIN_PASSWORD` and `STREAK_TOKEN_KEY` from `secret_text` first, then from optional Secrets Store bindings `GOD_ADMIN_PASSWORD_STORE` / `STREAK_TOKEN_KEY_STORE`. Operator steps (GitHub app, Builds connect, branch `release/nes`, watch paths, re-entering secrets through a masked card) are in `docs/cloudflare-builds.md`. Do not connect `nes-game-dev`.
