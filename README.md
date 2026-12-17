# BiDiFix

[![CI](https://github.com/AliHzSec/BiDiFix/actions/workflows/ci.yml/badge.svg)](https://github.com/AliHzSec/BiDiFix/actions/workflows/ci.yml)

Fixing bidirectional text on the web.

BiDiFix is an open-source, cross-browser extension that detects and corrects the
display of bidirectional (RTL/LTR) text — Persian, Arabic, Hebrew mixed with
English and other LTR content — without altering the page's logical content,
DOM order, or layout.

> **Status:** Manifest V3, actively developed. A single shared codebase builds
> for both **Chrome** (min 114) and **Firefox** (min 140); the Chrome build is
> the primary test target so far.

## Why

`dir="auto"` decides direction from the _first_ strongly-directional character,
so a Persian paragraph beginning with an English acronym (`API برای ...`) is
mis-rendered as LTR. BiDiFix uses a hybrid rule: it takes the first strong
character's direction, but lets a clear strong-character count majority override
it. This fixes both the acronym-first case and short Persian items whose
embedded Latin term (e.g. `نصب Node.js`) outnumbers the Persian letters. It then
sets a standard `dir` and lets the browser's BiDi engine do the per-character
reordering. Numbers and punctuation are weak and never flip a paragraph.

## Architecture

The code is split so the detection/decision logic is completely independent of
any browser API (spec §2.1):

```
src/
  core/         Browser-agnostic engine (DOM + pure logic only, no chrome.*)
    detection/  Unicode classification, char counting, confidence, detection
    dom/        Element classification, scanning, own-text, MutationObserver
    engine/     Processing orchestration + reprocessing guards
    diagnostics/Event logging + stats
    restoration/Traceable, reversible dir changes
  platform/     WebExtension adapter — the ONLY place that touches chrome.*/browser.*
  content/      Content script (wires core + platform, runs on pages)
  background/   Service worker (default settings)
  popup/        Toolbar UI (dark theme)
  shared/       Types, constants, settings/site-matching utils
manifests/      base.json + per-browser overrides, merged at build time
scripts/        esbuild build pipeline
tests/          Vitest unit tests (jsdom)
```

A single shared codebase produces independent per-browser builds; browser
differences live only in `platform/` and `manifests/`.

## Develop

Requires Node 23.6+ (the build script runs TypeScript directly via Node's
native type stripping); developed on Node 26.

```
npm install
npm run build          # build dist/chrome
npm run build:firefox  # build dist/firefox
npm run build:all      # build both
npm run watch          # rebuild on change (chrome)
npm run icons          # regenerate the PNG icons
npm test               # run unit tests
npm run typecheck      # tsc --noEmit
npm run lint:ext       # web-ext lint of the Firefox build
npm run build:release  # minified, source-map-free build of both targets
npm run package        # build:release + store-ready ZIPs in dist/artifacts
```

### Packaging a release

`npm run package` produces `dist/artifacts/bidifix-chrome-v<version>.zip` and
`dist/artifacts/bidifix-firefox-v<version>.zip`, each with `manifest.json` at the
archive root. The Chrome ZIP uploads to the Chrome Web Store; the Firefox ZIP
uploads to AMO. The build is reproducible from source with `npm ci` followed by
`npm run build:release` (Node 23.6+), which AMO reviewers can run to verify the
minified artifacts.

CI (GitHub Actions) runs typecheck, tests, both builds, and the Firefox lint on
every push and pull request to `master`.

### Automated releases

Pushing a semantic-version tag (`v*`, e.g. `v1.1.2`) triggers the **Release**
workflow (`.github/workflows/release.yml`): it verifies the tag matches the
`package.json` version, runs the full quality gate (typecheck, tests,
production build + packaging, Firefox lint), then creates a GitHub Release for
the tag with auto-generated notes and uploads both ZIPs as assets. The tag and
`package.json` must agree beforehand — land a release commit bumping them
(same as the `chore(release)` commits), then tag it:

```
git tag -a v1.1.2 -m "BiDiFix 1.1.2"
git push origin v1.1.2
```

Download the assets from the release page
(`https://github.com/AliHzSec/BiDiFix/releases`); they are also attached to
the release created for the tag.

### Load in Chrome

1. `npm run build`
2. Open `chrome://extensions`, enable **Developer mode**.
3. **Load unpacked** → select `dist/chrome`.

### Load in Firefox

1. `npm run build:firefox`
2. Open `about:debugging#/runtime/this-firefox`.
3. **Load Temporary Add-on…** → select `dist/firefox/manifest.json`.

Firefox requires version 140+ (for the data-collection consent manifest key).
On first use it may prompt to grant host access, since MV3 host permissions are
opt-in there.

## Scope of this phase

Implemented:

- Detection engine, DOM scanning/own-text analysis, processing engine (block +
  code handling), reversible application, and diagnostics logging.
- **Contextual direction for lists and tables** — a list (`ul`/`ol`) or table
  takes the majority direction of its items (by item vote, not letter volume),
  so a mostly-Persian list flips its markers to the right as a whole while each
  item still renders correctly; nested lists resolve independently, and a single
  foreign table cell never reverses the columns (spec §9, §10).
- Per-site rules with precise host matching; user-configurable exclusion
  selectors; optional **custom per-selector direction rules** per host
  (`{ "selector": ".article", "direction": "rtl" }`) that override detection
  (spec §18).
- Content script with a debounced `MutationObserver`; service worker.
- **Popup** — global/host toggles, direction override, live stats,
  reprocess/restore, links to settings and diagnostics.
- **Options page** — general, detection, layout (list/table resolution),
  websites (per-host rule + custom-selector editor), exclusions, performance,
  diagnostics/privacy, advanced (Shadow DOM, iframes, visual debug), and about
  (version, changelog, credits), with auto-save.
- **Diagnostics page** — persistent, background-aggregated event store with
  summary stats, search/status filter, JSON export, copy, and clear.
- **Report this element** — right-click context menu that captures a detailed,
  DOM-grounded report and opens it in the diagnostics page.
- **Dark and light themes** across popup, options, and diagnostics, following the
  OS `prefers-color-scheme` (spec §29).
- **Open Shadow DOM** — the scanner descends into open shadow roots and the
  `MutationObserver` observes them too, so web components built with Shadow DOM
  are processed like the rest of the page (spec §16).
- **Same-origin iframes** — the content script runs in every same-origin frame
  (`all_frames`), including `srcdoc` and `about:blank` frames
  (`match_about_blank`), each processing its own document (spec §16).
- **Yields to the site** — if the page changes a `dir` we applied, the engine
  treats the element as site-owned: it drops its own markers and never writes to
  that element again, so it can't fight the site in a loop (spec §2.6). All
  writes go through one chokepoint, which makes this provable.
- **Form fields and components** — free-text inputs, `textarea`s, and
  `contenteditable` hosts get `dir="auto"` (reversible), so they adapt live as
  the user types without us touching the value, caret, or the editor's subtree;
  non-text controls (checkbox, submit, date, …) are left alone, and a
  `<button>`'s static label is direction-detected like any other block
  (spec §12).
- **Extension icons** — generated at build time (`npm run icons`) and bundled
  into both builds for the toolbar and extensions UI.
- **Non-blocking, whole-page processing** — the DOM scan is a lazy generator and
  the engine processes elements in time-sliced chunks driven by
  `requestIdleCallback`, so even very large pages are processed in full without
  ever blocking the main thread (the per-slice size is configurable). Mutations
  are debounced and reduced to a minimal set of changed roots (spec §15, §23).
- **Cross-browser builds** — Chrome and Firefox builds from one codebase,
  validated by `web-ext lint`, with GitHub Actions CI running typecheck, tests,
  both builds, and the lint on every push/PR.
- **Spec-derived regression suite** — the detection examples and end-to-end
  scenarios from the specification (§5–§7, §9, §13–§14, §25–§26) are encoded as
  fixtures in `tests/fixtures/spec-examples.ts` and exercised in
  `tests/unit/spec-scenarios.test.ts`, so the documented behaviour is pinned
  against regressions.

Planned (next phases): broader manual testing of the Firefox build on live
pages.

## Known limitations

These are inherent browser constraints, not bugs:

- **Closed Shadow DOM** cannot be traversed by content scripts.
- **Cross-origin iframes** cannot be accessed; each is logged in diagnostics
  with the `unsupported-frame` reason. Same-origin frames run their own content
  script.
- **Canvas** text is rendered pixels and cannot be processed without OCR.
- Inside an editor (`contenteditable`) only the host receives `dir="auto"`; the
  content subtree is deliberately left untouched to protect caret and selection
  behaviour, so a multi-paragraph editor gets one base direction rather than
  per-paragraph detection.

## License

MIT — see [LICENSE](./LICENSE).
