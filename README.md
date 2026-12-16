# BiDiFix

Fixing bidirectional text on the web.

BiDiFix is an open-source, cross-browser extension that detects and corrects the
display of bidirectional (RTL/LTR) text — Persian, Arabic, Hebrew mixed with
English and other LTR content — without altering the page's logical content,
DOM order, or layout.

> **Status:** Phase 1 — Chrome (Manifest V3). The architecture is browser-agnostic
> and Firefox-ready; a Firefox build is planned but not yet shipped.

## Why

`dir="auto"` decides direction from the *first* strongly-directional character,
so a Persian paragraph beginning with an English acronym (`API برای ...`) is
mis-rendered as LTR. BiDiFix decides from the *dominant* strong-character count,
which is symmetric and robust, then sets a standard `dir` and lets the browser's
BiDi engine do the per-character reordering. Numbers and punctuation are weak and
never flip a paragraph.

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

Implemented: the detection engine, DOM scanning/own-text analysis, the
processing engine (block + code handling), reversible application, diagnostics
logging, per-site rules with precise host matching, the content script with a
debounced `MutationObserver`, the service worker, and the popup (global/host
toggles, direction override, stats, reprocess/restore).

Planned (next phases): specialized list/table/form/component handlers, the
options and diagnostics pages, Shadow DOM traversal, "report this element",
icons, and the Firefox build.

## Known limitations

These are inherent browser constraints, not bugs:

- **Closed Shadow DOM** cannot be traversed by content scripts.
- **Cross-origin iframes** cannot be accessed.
- **Canvas** text is rendered pixels and cannot be processed without OCR.
- Editable elements (`input`, `textarea`, `contenteditable`) are intentionally
  left untouched in this phase to avoid disturbing caret/selection behaviour.

## License

MIT — see [LICENSE](./LICENSE).
