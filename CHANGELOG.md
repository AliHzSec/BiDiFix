# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.2] - 2026-12-17

### Fixed

- **Typing lag on live sites** — re-scans of unchanged content no longer re-run
  direction detection. Blocks, lists, and tables now fingerprint their text,
  inherited direction, and own `dir`; a stable fingerprint skips detection
  entirely (measured: re-scan of a 400-item region 17ms → 6ms), and the
  fingerprint records the state after our own write so steady-state scans are
  skipped altogether.
- **Long main-thread slices** — scan slices are now bounded by the idle
  deadline as well as the element cap, so one text-heavy slice can no longer
  monopolize the thread between input events.
- **Debounced flush stalls** — `dedupeRoots` went from O(n²) pairwise
  `contains` scans to a single ancestor walk per node (measured: 1000
  re-rendered siblings 103ms → 0.6ms).
- **Site-side direction changes missed** — the engine's decision signatures now
  include the element's own `dir`, so a site changing a `dir` we applied is
  noticed on the next scan and the engine yields, even when the content is
  unchanged.

### Changed

- The mutation debounce is now **trailing-edge with a max-wait cap**: scans run
  once the page has been quiet for `debounceMs` (previously every `debounceMs`
  throughout a typing session), with a flush forced by 4× `debounceMs` after
  the first mutation of a burst so continuously-mutating pages still get
  processed.
- **Diagnostics are off by default** for new installs; the event buffer no
  longer re-parses every timestamp on each event once full (size is trimmed on
  add, age sweeps run lazily), and the engine skips building diagnostic event
  objects entirely while disabled. Existing installs keep their stored
  setting.

## [1.1.0] - 2026-12-16

Completes the original specification: custom per-selector rules, a light theme,
a fully built-out options page, richer diagnostics, and a spec-derived
regression suite. All changes are backward compatible; existing settings are
migrated automatically with sensible defaults.

### Added

- **Custom per-selector rules** — each per-site rule can carry a list of
  `{ selector, direction }` entries (edited as JSON in the options page) that
  force a direction on matching elements, taking precedence over automatic
  detection while still respecting exclusions and reversibility (spec §18).
- **Light theme** — the popup, options, and diagnostics pages follow the OS
  `prefers-color-scheme`, with a contrast-checked light palette alongside the
  existing dark one (spec §29).
- **Layout controls** — options to independently disable contextual list and
  table resolution; when off, list items and table cells are treated as ordinary
  blocks (spec §20).
- **Advanced controls** — toggles for open Shadow DOM traversal, same-origin
  iframe processing, and a visual-debug mode that outlines every element the
  extension has adjusted (spec §20).
- **Diagnostics context** — element reports now record whether a change was made
  in the top frame and the shadow host (if any), and cross-origin iframes and
  inaccessible shadow roots are logged with `unsupported-frame` /
  `unsupported-shadow-root` reasons (spec §16, §21).
- **About page** — a link to the changelog and project credits (spec §20).

### Changed

- The options page gained **Layout**, **Advanced**, and expanded **About**
  sections, and each website row now has a collapsible editor for its custom
  selector rules with inline JSON validation.

### Internal

- Added a spec-derived regression suite (`tests/fixtures/spec-examples.ts`,
  `tests/unit/spec-scenarios.test.ts`) pinning the documented detection examples
  and end-to-end scenarios from spec §5–§7, §9, §13–§14, §25–§26.

## [1.0.0] - 2026-12-16

First feature-complete, store-ready release. A single shared codebase builds
Manifest V3 extensions for both Chrome (min 114) and Firefox (min 140).

### Added

- **Direction detection engine** — a browser-API-independent core that decides a
  run's base direction with a hybrid rule: the first strong character's
  direction, overridden only by a clear strong-character count majority. This
  corrects both acronym-first Persian text (`API برای …`) and short items whose
  embedded Latin term outnumbers the native letters (`نصب Node.js`). Numbers are
  treated as weak and punctuation as neutral, so they never flip a paragraph.
- **Contextual lists and tables** — a list or table takes the majority direction
  of its items by item vote (not letter volume); nested lists resolve
  independently and a single foreign table cell never reverses the columns.
- **Code is forced LTR** — `pre`/`code` and friends are never direction-detected.
- **Form fields and components** — free-text inputs, `textarea`s, and
  `contenteditable` hosts receive `dir="auto"` (reversible) so they adapt live as
  the user types without touching the value, caret, or editor subtree; non-text
  controls are left alone and `<button>` labels are detected like any block.
- **Open Shadow DOM and same-origin iframes** — the scanner and observer descend
  into open shadow roots, and the content script runs in every same-origin frame
  including `srcdoc`/`about:blank`.
- **Reversible, minimal manipulation** — only the `dir` attribute is ever set,
  recorded via marker attributes so every change is traceable and fully
  reversible; DOM order and layout are never altered. When the site changes a
  `dir` we applied, the engine yields and stops touching that element.
- **Dynamic pages (SPA)** — a debounced `MutationObserver` (childList +
  characterData, never attributes) processes added/changed content.
- **Non-blocking performance** — a lazy generator scan plus `requestIdleCallback`
  time-slicing process even very large pages in full without blocking the main
  thread.
- **Per-site rules** — precise host matching with optional subdomain scope, a
  per-host enable toggle and direction override, and user-configurable exclusion
  selectors.
- **User interface** — a toolbar popup (toggles, override, live stats,
  reprocess/restore), a full options page, and a diagnostics page backed by a
  persistent, background-aggregated event store with search, filter, JSON export,
  and clear.
- **Structured diagnostics** — per-element records with detected direction,
  character counts, confidence, status, and reason; a right-click "Report this
  element" action; local-only storage with configurable caps and retention.
- **Privacy** — everything is computed and stored locally; the extension makes no
  network requests and collects no data.
- **Tooling** — esbuild build pipeline, generated PNG icons, Vitest test suite,
  `web-ext` linting, and GitHub Actions CI (typecheck, tests, both builds, lint).
- **Release packaging** — `npm run package` builds minified artifacts and writes
  store-ready ZIPs to `dist/artifacts/`.

[1.1.2]: https://github.com/AliHzSec/BiDiFix/releases/tag/v1.1.2
[1.1.0]: https://github.com/AliHzSec/BiDiFix/releases/tag/v1.1.0
[1.0.0]: https://github.com/AliHzSec/BiDiFix/releases/tag/v1.0.0
