# Extracting `@itio/kido-ui` to a Standalone Repository (`itio-co/kido-ui`)

`packages/kido-ui` is engineered to be self-contained inside `itio-co/Kido-Game-Hub` so it can be extracted cleanly into `itio-co/kido-ui` with full git history and zero code rewrites.

---

## 1. Pre-Extraction Readiness Checklist

All items below are enforced continuously by `packages/kido-ui/tests/boundary.test.ts`:

- [x] **Zero monorepo boundary leaks:** No file under `src/`, `demo/`, or `tests/` imports outside `packages/kido-ui/`.
- [x] **100% pure-TS core:** `src/core/` has zero imports from `svelte`, `react`, `vue`, or `monaco-editor`.
- [x] **Clean `exports` map:** `. `, `./core`, `./svelte`, `./react`, `./vue`, `./style`, `./style/kido-vars.css`, `./styles/*`, `./themes`, `./editor`, `./package.json`.
- [x] **Optional framework peerDependencies:** `svelte`, `react`, and `vue` are declared in `peerDependencies` with `optional: true` in `peerDependenciesMeta`.
- [x] **Swift Package included:** `swift/Package.swift` is self-contained under `swift/` and can be referenced directly via Swift Package Manager once extracted.
- [x] **Framework examples included:** `examples/shared`, `examples/svelte`, `examples/react`, and `examples/vue` only reference files inside `packages/kido-ui/` and move with the split.
- [x] **Independent scripts:** `npm test`, `npm run typecheck`, `npm run build`, and `npm run build:demo` all run solely inside `packages/kido-ui`.

---

## 2. Step-by-Step `git subtree split` Procedure

```bash
# 1. Start from an up-to-date Kido-Game-Hub main branch
git clone https://github.com/itio-co/Kido-Game-Hub.git kgh-extract
cd kgh-extract
git checkout main

# 2. Split packages/kido-ui into a standalone branch preserving commit history
git subtree split --prefix=packages/kido-ui -b kido-ui-standalone

# 3. Push the split branch to the new standalone repository
git remote add kido-ui https://github.com/itio-co/kido-ui.git
git push kido-ui kido-ui-standalone:main
```

---

## 3. Post-Extraction Updates in `itio-co/kido-ui`

1. **`LICENSE`**: Add a root `LICENSE` file and update `package.json`:
   - `"license": "MIT"` (or organization license)
   - `"repository": { "type": "git", "url": "https://github.com/itio-co/kido-ui.git" }`
   - `"publishConfig": { "access": "public" }` (or GitHub Packages registry URL)
2. **Lockfile**: Run `npm install` at the new repo root to generate a standalone `package-lock.json`.
3. **CI Workflow**: Copy the template below to `.github/workflows/ci.yml`.
4. **First Release**: Tag `v0.1.0` (this also enables Swift Package Manager consumers to depend on `https://github.com/itio-co/kido-ui.git` at `0.1.0`).
5. **Update `Kido-Game-Hub`**:
   - Replace `"@itio/kido-ui": "*"` in `games/never-ending-story/package.json` with the published version (e.g. `"^0.1.0"`).
   - Remove `packages/kido-ui` from `Kido-Game-Hub` once downstream builds pass.

---

## 4. GitHub Actions CI Template (`.github/workflows/ci.yml`)

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  test-and-build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run typecheck
      - run: npm test
      - run: npm run build
      - run: npm run build:demo

  swift-package:
    runs-on: macos-15
    steps:
      - uses: actions/checkout@v4
      - name: Build & test KidoUI Swift Package
        working-directory: swift
        run: swift test
```
