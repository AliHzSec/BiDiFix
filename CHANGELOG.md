# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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

[1.0.0]: https://github.com/AliHzSec/BiDiFix/releases/tag/v1.0.0
