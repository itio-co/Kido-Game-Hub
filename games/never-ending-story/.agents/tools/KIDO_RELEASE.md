# Kido release for Never Ending Story

There is **no** `/kido release` command in kido-skill. For NES, "kido release"
is the close-out that runs **after** a production GitHub Release, so the brain
records what shipped. It is not a second deploy path.

Canonical skill steps this maps to:

| Kido verb | Role in an NES ship |
|---|---|
| `/kido changelog` | Write the per-kido `CHANGELOG.md` (overview + details) |
| `/kido close` | Mark the kido `completed`, release the session lock, keep the brain folder |
| `/kido changelog collect` | Optional: fold overviews into the game's root changelog |
| `/kido deploy` | **Do not run for production.** NES deploys only through `nes-ship`. Write a receipt by hand instead. |
| `/kido sync` | Optional and rare: merge the `never-ending-story` brain branch into kido-brain `main` (collective memory) |
| `/kido summary day` / `/kido update blog` | Itionians daily blog, not the NES product release. Skip unless the owner asks. |

Brain repo: `https://gitlab.com/itio-io/kido-brain.git`, branch `never-ending-story`.
Project folder: `never-ending-story/`.
Game repo: GitHub `itio-co/Kido-Game-Hub` / `games/never-ending-story/`.
`issue:` and `mr:` stay `none`. Do not file GitLab issues or MRs for NES.

## When to run it

After **nes-ship step 7** (GitHub Release `nes-vX.Y.Z` plus module tags, marked
latest) and alongside **step 8** (usage log). Never before the live check has
passed and the Release exists.

A kido is in that release only if its work actually shipped in `nes-vX.Y.Z`.
Do not close a still-open story (for example 0.8.0 while shipping 0.7.4).

## Constants (configurable)

Box-specific paths below are the itio-box defaults. Override them with the
environment variables, or edit the assignments, if kido-skill or the brain
checkout live elsewhere.

```bash
# Author for every brain commit
export GIT_AUTHOR_NAME=itio-kido
export GIT_AUTHOR_EMAIL=itio-kido@users.noreply.github.com
export GIT_COMMITTER_NAME=itio-kido
export GIT_COMMITTER_EMAIL=itio-kido@users.noreply.github.com

KIDO_SKILL="${NES_KIDO_SKILL:-/workspace/kido-skill}"
# Until Kido-Game-Hub has the submodule, use a dedicated checkout:
BRAINS="${NES_KIDO_BRAINS:-/workspace/kido-brain-never-ending-story}"
# After the submodule is added, prefer:
# BRAINS=<kgh-checkout>/.kido/brains

PROJECT=never-ending-story
KIDO="python3 $KIDO_SKILL/scripts"
```

Always pass `--brains "$BRAINS" --project "$PROJECT"`. Auto-detect will not
choose this project from a Kido-Game-Hub origin name alone.

## One-time setup (already done 2026-11-30, except the game-repo submodule)

The brain branch and first stories already exist. To mount the brain inside a
Kido-Game-Hub checkout (needed for a later `chore(kido): advance brain submodule`
commit):

```bash
cd <kgh-checkout>
# only on a clean feature branch, not on a dirty WIP tree
mkdir -p .kido
git submodule add -b never-ending-story \
  https://gitlab.com/itio-io/kido-brain.git .kido/brains
# if "add" complains the checkout already exists, instead:
#   git submodule add -b never-ending-story --force \
#     https://gitlab.com/itio-io/kido-brain.git .kido/brains
git add .gitmodules .kido/brains
git commit -m "chore(kido): mount never-ending-story brain submodule"
```

The box cannot `git push` to GitHub. Hand that commit to the nes-ship cloud
agent as its own small PR, or piggy-back on a later NES PR if the owner agrees.

## Per-release procedure

Replace `X.Y.Z`, `SLUG`, `PR`, `MERGE`, `WORKER`, and `ROLLBACK` with the
values from the GitHub Release and `nes-deploy.sh --ingest-result`.

### 1. Pull the brain and list what is open

```bash
cd "$BRAINS"
git checkout never-ending-story
git pull --ff-only origin never-ending-story

$KIDO/kido-status.py --list --all \
  --brains "$BRAINS" --project "$PROJECT"
```

Pick every kido whose work is in `nes-vX.Y.Z`. Typical mapping:

| Release | Kido slug |
|---|---|
| 0.7.4 | `nes-074-orientation-gate` |
| 0.7.5 | `nes-075-i18n` |
| 0.8.0 | `nes-080-ui-dock-framework` |

### 2. Write the per-kido changelog

```bash
$KIDO/kido-brain.py changelog "$SLUG" \
  --brains "$BRAINS" --project "$PROJECT" \
  --title "NES vX.Y.Z — {short title}"
```

The script only scaffolds `CHANGELOG.md` when the file is missing. Then edit
it: keep **one short overview bullet** between the
`<!-- collector-overview:start -->` and `<!-- collector-overview:end -->`
markers (this is what a future root collector will copy). Put file-level
detail under `## Details`.

Overview idiom:

```markdown
- **NES vX.Y.Z — {title}**: {one or two sentences on what shipped and why it
  matters}. Kido [`{slug}`](../{YYYYMM}/{kido-id}/CHANGELOG.md), GitHub Release
  [nes-vX.Y.Z](https://github.com/itio-co/Kido-Game-Hub/releases/tag/nes-vX.Y.Z),
  [Kido-Game-Hub #{PR}](https://github.com/itio-co/Kido-Game-Hub/pull/{PR}).
```

Do **not** hand-edit a generated root `CHANGELOG.md` if one is later collected;
fix the brain file and re-run the collector.

Check the gate:

```bash
$KIDO/kido-brain.py changelog "$SLUG" --check \
  --brains "$BRAINS" --project "$PROJECT"
```

### 3. Confirm close, then close

`/kido close` is irreversible at the brain-metadata level (the folder stays).
Confirm with the owner unless they already asked to close this kido as part of
the ship (for example they said «release» for this exact version and the live
check passed).

```bash
# --skip-issue and --skip-preview are required: NES has issue: none
# and does not use kido preview namespaces.
$KIDO/kido-lifecycle.py close "$SLUG" \
  --brains "$BRAINS" --project "$PROJECT" \
  --skip-issue --skip-preview
```

If close refuses because `CHANGELOG.md` is missing, go back to step 2. Do not
pass `--allow-missing-changelog` for a normal NES ship.

After close, `meta.md` must show `status: completed`, a `closed:` date, and
`lock: none`. Update `handoff.md` with the official close summary if the helper
did not already (Status = COMPLETED, Summary, Artifacts, Changed files).

If a kido worktree was created under a KGH checkout at
`.kido/worktrees/{slug}`, remove it **from outside the worktree**:

```bash
cd <kgh-checkout>
git worktree remove .kido/worktrees/"$SLUG"
```

Skip that when work was done in a standalone checkout (leave that tree
alone unless the owner wants it cleaned up).

### 4. Write the release receipt

In the closed kido's `artifacts/` directory (create it if needed):

```text
{BRAINS}/never-ending-story/{YYYYMM}/{kido-id}/artifacts/release-vX.Y.Z.md
```

Use this shape (times in Asia/Bangkok, UTC+7):

```markdown
# NES vX.Y.Z — kido release receipt

- Kido: `{slug}` (`{kido-id}`)
- GitHub Release: https://github.com/itio-co/Kido-Game-Hub/releases/tag/nes-vX.Y.Z
- PR: https://github.com/itio-co/Kido-Game-Hub/pull/{PR}
- Merge sha: `{MERGE}`
- Worker `nes-game` version id: `{WORKER}`
- Rollback target: `{ROLLBACK}`
- Deployed at: {YYYY-MM-DD HH:MM} Asia/Bangkok (UTC+7)
- Live check: passed (`nes-live-check.sh --expect-version X.Y.Z`)

This receipt records a deploy that already happened through nes-ship.
It is not itself a deploy.
```

Also add or refresh a **Deployed state** section in `handoff.md` with the same
facts. Never write deploy state into `meta.md`.

### 5. Commit and push the brain

```bash
cd "$BRAINS"
git checkout never-ending-story
git add "never-ending-story/{YYYYMM}/{kido-id}/"
git commit -m "kido: close $SLUG — NES vX.Y.Z"

git push origin never-ending-story

# Verify the push landed (do not trust "ok" or git status -sb alone):
LOCAL=$(git rev-parse HEAD)
REMOTE=$(git ls-remote origin refs/heads/never-ending-story | awk '{print $1}')
test "$LOCAL" = "$REMOTE" && echo "brain push ok $LOCAL"
```

If the box cannot push, write a bundle and stop:

```bash
git bundle create "${NES_WORK_DIR:-/tmp}/never-ending-story.bundle" \
  origin/never-ending-story..never-ending-story
```

Then ask a machine with GitLab access to `git pull` the bundle onto
`never-ending-story` and push. Never print `GITLAB_TOKEN` or related secrets.

If the game repo already has the `.kido/brains` submodule, advance the pointer
on a feature branch (cloud agent pushes to GitHub):

```bash
cd <kgh-checkout>
git add .kido/brains
git commit -m "chore(kido): advance brain submodule after NES vX.Y.Z"
```

### 6. Optional — collect a game-repo changelog

kido-skill's `scripts/changelog_collect.sh` lives in the yailang repo and is
not vendored here yet. When NES grows a root changelog, add collector markers
to `games/never-ending-story/CHANGELOG.md` (or a new file at that path):

```markdown
<!-- kido-collector:start -->
<!-- kido-collector:end -->
```

and vendor or port the collector so it walks
`.kido/brains/never-ending-story/**/CHANGELOG.md`. Until that cutover, the
**brain** `CHANGELOG.md` plus the GitHub Release notes are the official record.
Do not start a parallel hand-maintained changelog that will conflict later.

### 7. Optional — `/kido sync`

Only at a clean checkpoint (no in-flight brain edits). Publishes the project
branch into kido-brain `main`:

```bash
$KIDO/kido-lifecycle.py sync \
  --brains "$BRAINS" --project "$PROJECT"
```

Not part of a routine 0.7.x ship. Do not run it in the same breath as close if
other NES kidos are still mid-edit on the branch (the branch as a whole is
merged, not a single folder).

### 8. Status and usage log

```bash
$KIDO/kido-status.py "$SLUG" \
  --brains "$BRAINS" --project "$PROJECT"
```

Then the usual `nes-usage-log` step from nes-ship, if it has not already run.

## What not to do

- Do not run `/kido deploy`, `wrangler`, or any Worker update as part of kido
  release. Production already moved in nes-ship.
- Do not file GitLab issues, GitLab MRs, or set `issue:` / `mr:` to `auto`.
- Do not `/kido sync` by default, and do not merge the brain into `main` when
  sibling kidos are half-written.
- Do not close a kido whose work did not ship in this `nes-vX.Y.Z`.
- Do not treat `git status -sb` or a wrapper «ok» as proof of a brain push.

## Retroactive 0.7.3

0.7.3 shipped (GitHub Release `nes-v0.7.3`, [Kido-Game-Hub #69](https://github.com/itio-co/Kido-Game-Hub/pull/69))
**before** NES used kido. A retroactive kido + close + receipt is **not**
required. Ask the owner if they want one; if yes, file a short completed
story (`nes-073-landscape-challenge-wording` or similar) with a changelog and
receipt pointing at the existing Release, and close it in the same session.

## First stories (filed 2026-11-30)

| Slug | Id | Ship |
|---|---|---|
| `nes-074-orientation-gate` | `20261130033911_nes-074-orientation-gate` | 0.7.4 |
| `nes-075-i18n` | `20261130033912_nes-075-i18n` | 0.7.5 |
| `nes-080-ui-dock-framework` | `20261130033912_nes-080-ui-dock-framework` | 0.8.0 |

Web (after the branch is pushed):

`https://gitlab.com/itio-io/kido-brain/-/tree/never-ending-story/never-ending-story/202611/{kido-id}`
