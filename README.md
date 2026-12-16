# BiDiFix

Fixing bidirectional text on the web.

BiDiFix is an open-source, cross-browser extension that detects and corrects the
display of bidirectional (RTL/LTR) text — Persian, Arabic, Hebrew mixed with
English and other LTR content — without altering the page's logical content,
DOM order, or layout.

> **Status:** Chrome (Manifest V3), actively developed. The architecture is
> browser-agnostic and Firefox-ready; a Firefox build is planned but not yet
> shipped.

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

Requires Node 18+ (developed on Node 26).

```
npm install
npm run build          # builds dist/chrome
npm run watch          # rebuild on change (chrome)
npm test               # run unit tests
npm run typecheck      # tsc --noEmit
```

### Load in Chrome

1. `npm run build`
2. Open `chrome://extensions`, enable **Developer mode**.
3. **Load unpacked** → select `dist/chrome`.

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
  selectors.
- Content script with a debounced `MutationObserver`; service worker.
- **Popup** — global/host toggles, direction override, live stats,
  reprocess/restore, links to settings and diagnostics.
- **Options page** — general, detection, websites (per-host rule editor),
  exclusions, performance, diagnostics, and privacy settings, with auto-save.
- **Diagnostics page** — persistent, background-aggregated event store with
  summary stats, search/status filter, JSON export, copy, and clear.
- **Report this element** — right-click context menu that captures a detailed,
  DOM-grounded report and opens it in the diagnostics page.

Planned (next phases): specialized form/component handlers, Shadow DOM
traversal, observing site-driven `dir` changes, icons, and the Firefox build.

## Known limitations

These are inherent browser constraints, not bugs:

- **Closed Shadow DOM** cannot be traversed by content scripts.
- **Cross-origin iframes** cannot be accessed.
- **Canvas** text is rendered pixels and cannot be processed without OCR.
- Editable elements (`input`, `textarea`, `contenteditable`) are intentionally
  left untouched in this phase to avoid disturbing caret/selection behaviour.

## License

MIT — see [LICENSE](./LICENSE).
