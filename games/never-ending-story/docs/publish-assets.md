# Publish step: God-only pictures in a private R2 bucket

kido `nes-publish-asset-cdn` · world 0.1.1 · flow-editor 0.1.1

The repo is the only source of every picture. Nobody edits the bucket by hand.

## Rule

`src/modules/world/publish.ts` reads the world library (YAML-LD):

| Picture | Where it goes |
|---|---|
| file under `public/`, no `published: false` (every picture the live game uses today) | **public**: stays in `dist` / Static Assets, unchanged |
| file under `public/` with `published: false` (not released yet) | **private**: stripped from `dist`, uploaded to R2 |
| file outside `public/` (`assets-src/` canonical references, generation inputs) | **private**: never in `dist`, uploaded to R2 |

**Editor-only floor plans** (owner, 2026-12-16): the player map images (a house's `planImages`, today
`public/img/house-map.jpg` and `house-map-2f.jpg`) stay public and unchanged. Any other floor-plan picture, such as a more
detailed plan with camera positions that only the editor uses, is God-only: put it in the world library with
`published: false` (a file outside `public/` is private anyway). The world validator rejects a floor-plan view
(id ending in `/plan-...`) whose file is under `public/`, is not in `planImages`, and is not `published: false`.
No editor-only floor-plan image exists yet; none was created.

To release a picture: set `published: true` (or remove `published: false`) in its world YAML; the next build ships it.

## Every build

`vite build` runs `publishedAssetsPlugin` (`scripts/publishAssets.mjs`): it deletes private files that `public/` copied
into `dist`, then **fails the build** when `dist` still holds a private picture by path, by identical bytes, or by name in a
script / json / html file. The asset manifest in the player bundle skips private files too.
The former public copies `showcase/clock-ref.png` and `showcase/nightstand-ref.png` were removed (owner, 2026-12-16): the
reference crops live only as `assets-src/{clock,nightstand}/ref/*-ref.png`, which are private. Any byte copy of a private
picture in dist fails the build.

```bash
node scripts/publishAssets.mjs                    # dry run (default): public list + R2 list
node scripts/publishAssets.mjs --check-dist dist  # leak check only
```

## Serving

`GET /never/api/god/asset/<file>` (`src/modules/flow-editor/server.ts`, `flowEditorAssetApi`):
401 without a session, 403 without `admin:access` + `feature:flow-editor`, 400 unsafe path, 404 for a file that is not on
the private list (built into the Worker) or not uploaded, 503 when the `EDITOR_ASSETS` binding is missing or R2 fails.
Headers: `cache-control: private, no-store`, `x-content-type-options: nosniff`, `x-robots-tag: noindex, nofollow`,
`cross-origin-resource-policy: same-origin`, `content-security-policy: default-src 'none'; sandbox`.
The editor loads private pictures with the God bearer into object URLs; published ones still come from Static Assets.

## Release steps (only after the owner says «release»)

Run in order, from `games/never-ending-story/`, with Cloudflare credentials that the owner provides for the release:

1. **Create the private bucket once** (before the merge to main: Workers Builds uploads `wrangler.jsonc`, and an
   `r2_buckets` binding to a missing bucket fails the upload):
   `NES_PUBLISH_CONFIRM=release node scripts/publishAssets.mjs --apply --create-bucket`
   (or `npx wrangler r2 bucket create nes-editor-assets`). Do not enable an r2.dev URL or a custom domain.
2. **Upload the private set** from the repo (every release that changes the private set):
   `node scripts/publishAssets.mjs` (check the dry-run list), then
   `NES_PUBLISH_CONFIRM=release node scripts/publishAssets.mjs --apply`
   (one `wrangler r2 object put nes-editor-assets/<file> --remote` per file, content-type from the extension).
3. **Direct deploys (`/workspace/nes-tools/nes-deploy.sh`)**: its Worker metadata lists bindings explicitly, so add
   `{ type: "r2_bucket", name: "EDITOR_ASSETS", bucket_name: "nes-editor-assets" }` there after step 1. Without it the
   route answers 503 and nothing else changes.
4. Live check as God: `/never/editor` shows the reference pictures; anonymous `GET /never/api/god/asset/<file>` is 401.
