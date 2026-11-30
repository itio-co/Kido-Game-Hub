# In-game release notes (`releases.json`)

The Settings footer opens an in-game panel that reads this file at build time. The game never calls the GitHub API, so the list works offline in the PWA.

## Schema

```json
{
  "releases": [
    {
      "version": "0.7.7",
      "date": "2026-11-30",
      "title": { "en": "…", "th": "…" },
      "body": { "en": "…", "th": "…" },
      "url": "https://github.com/itio-co/Kido-Game-Hub/releases/tag/nes-v0.7.7"
    }
  ]
}
```

- `releases` is newest-first (descending semver).
- `date` is the production deploy day in Asia/Bangkok, `YYYY-MM-DD`.
- `title.en` and `body.en` are required (body may be `""` when the official notes had no short paragraph).
- `title.th` and `body.th` are official Thai text only. Leave them `""` when the GitHub release has no Thai section — the panel falls back to English. Do not invent a translation.
- `url` is the GitHub Release page for `nes-vX.Y.Z`.
- Only published app releases (`nes-v*`). Do not add module tags or unreleased versions. Do not invent titles or bodies.

## Adding an entry for a new production release

1. Write the usual notes with `nes-release-notes.py` (Thai + English titles and bodies).
2. Pass `--update-releases` so the script upserts this file from those titles/bodies and the deploy date, then validates the catalog:

   ```bash
   python3 /workspace/nes-tools/nes-release-notes.py 0.7.x \
     --repo /path/to/Kido-Game-Hub \
     --title-en "…" --title-th "…" --body-en "…" --body-th "…" \
     --deployed "DD Mon YYYY HH:MM" \
     --out /workspace/nes-tools/work/rel-0.7.x/RELEASE_NOTES.md \
     --update-releases
   ```

3. Or edit this JSON by hand using only text from the release notes, keep newest first, then validate:

   ```bash
   python3 /workspace/nes-tools/nes-release-notes.py --validate-releases --repo /path/to/Kido-Game-Hub
   ```

The catalog is bundled into the web build (`src/lib/releases.ts` imports this file). Commit the JSON with the game change.
