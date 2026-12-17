import {
  EventLogger,
  MutationManager,
  ProcessingEngine,
  RestoreManager,
  buildElementReport,
  buildStats,
  collectOpenShadowRoots,
} from "../core";
import { createPlatform } from "../platform/browser/browser-adapter";
import { DEFAULT_SETTINGS, SETTINGS_KEY } from "../shared/constants";
import type { DiagnosticEvent, Message, Settings, StateResponse } from "../shared/types";
import { mergeSettings } from "../shared/utils/settings";
import { resolveSiteConfig } from "../shared/utils/site-matcher";

const platform = createPlatform();
const host = location.hostname;

let settings: Settings = structuredClone(DEFAULT_SETTINGS);
const logger = new EventLogger(DEFAULT_SETTINGS.diagnostics);
const restore = new RestoreManager();
let engine: ProcessingEngine | null = null;
let observer: MutationManager | null = null;
let lastContextElement: Element | null = null;

// --- Forward diagnostics to the background store (debounced batches) ---------
const outbound: DiagnosticEvent[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

logger.subscribe((event) => {
  outbound.push(event);
  if (flushTimer === null) flushTimer = setTimeout(flushDiagnostics, 800);
});

function flushDiagnostics(): void {
  flushTimer = null;
  if (outbound.length === 0) return;
  const batch = outbound.splice(0, outbound.length);
  void platform.messaging.sendToRuntime({ type: "DIAG_APPEND", events: batch }).catch(() => {
    // The background worker may be unavailable; the events remain in this
    // page's own logger for popup stats, so this is non-fatal.
  });
}

// --- Processing lifecycle ----------------------------------------------------
async function loadSettings(): Promise<void> {
  const stored = await platform.storage.get<Settings>(SETTINGS_KEY);
  settings = mergeSettings(stored);
  logger.setOptions(settings.diagnostics);
}

function detectionOptions() {
  return { overrideShare: settings.overrideShare, minStrongChars: settings.minStrongChars };
}

function start(): void {
  const site = resolveSiteConfig(settings, host);
  if (!site.enabled || !settings.autoRun) return;
  // Skip same-origin child frames when iframe processing is disabled (spec §16).
  if (!settings.advanced.iframes && window.top !== window.self) return;

  engine = new ProcessingEngine({
    config: {
      host,
      directionPolicy: site.direction,
      overrideShare: settings.overrideShare,
      minStrongChars: settings.minStrongChars,
      maxElementsPerBatch: settings.performance.maxElementsPerBatch,
      excludedSelectors: settings.excludedSelectors,
      selectorRules: site.selectorRules,
      resolveLists: settings.layout.resolveLists,
      resolveTables: settings.layout.resolveTables,
      includeShadowDom: settings.advanced.shadowDom,
    },
    logger,
    restore,
  });
  setVisualDebug(settings.advanced.visualDebug);

  observer = new MutationManager(
    (roots) => {
      for (const node of roots) {
        if (node.nodeType === Node.ELEMENT_NODE) enqueueScan(node as Element);
      }
    },
    { debounceMs: settings.performance.debounceMs },
  );
  observer.observe(document.body ?? document.documentElement);
  enqueueScan(document.documentElement);
  logInaccessibleFrames();
}

/**
 * Record a diagnostic for each iframe this frame cannot reach into (cross-origin
 * restriction). Same-origin frames run their own content script and process
 * themselves, so they need no logging here (spec §16: "Logging of diagnostics
 * in cases where access is not possible").
 */
function logInaccessibleFrames(): void {
  for (const frame of Array.from(document.querySelectorAll("iframe"))) {
    let accessible = false;
    try {
      accessible = frame.contentDocument !== null;
    } catch {
      accessible = false; // SecurityError on cross-origin access
    }
    if (!accessible) {
      logger.add({
        timestamp: new Date().toISOString(),
        host,
        element: frame.src ? `iframe[${frame.src}]` : "iframe",
        directionDetected: "neutral",
        rtlCharacters: 0,
        ltrCharacters: 0,
        confidence: 0,
        previousDirection: null,
        appliedDirection: null,
        status: "skipped",
        reason: "unsupported-frame",
      });
    }
  }
}

// --- Idle-scheduled, time-sliced scanning ------------------------------------
// Process the page across requestIdleCallback slices so a large or busy page
// never blocks the main thread. The engine yields after each slice; we keep
// pumping while idle time remains and reschedule when it runs out.
const scanQueue: Element[] = [];
let activeSlices: Generator<number> | null = null;
let pumpScheduled = false;

function enqueueScan(root: Element): void {
  scanQueue.push(root);
  schedulePump();
}

function schedulePump(): void {
  if (pumpScheduled) return;
  pumpScheduled = true;
  const ric = (globalThis as { requestIdleCallback?: typeof requestIdleCallback })
    .requestIdleCallback;
  if (typeof ric === "function") {
    ric((deadline) => pump(deadline), { timeout: 1000 });
  } else {
    // Fallback (e.g. older engines): run on a macrotask with no time budget.
    setTimeout(() => pump(null), 0);
  }
}

function pump(deadline: IdleDeadline | null): void {
  pumpScheduled = false;
  const hasTime = (): boolean => deadline === null || deadline.timeRemaining() > 1;
  // Bound each slice by the idle budget as well as the element cap: a slice
  // stops as soon as the deadline runs low, so one text-heavy slice can never
  // monopolize the main thread between input events.
  const shouldYield = deadline === null ? undefined : () => deadline.timeRemaining() < 1;

  while (hasTime()) {
    if (!activeSlices) {
      const root = scanQueue.shift();
      if (!root || !engine) return; // queue drained
      observeShadowRoots(root); // web components may have appeared
      activeSlices = engine.processInChunks(root, shouldYield ? { shouldYield } : undefined);
    }
    if (activeSlices.next().done) activeSlices = null;
  }

  if (activeSlices || scanQueue.length > 0) schedulePump(); // more work remains
}

/** Visual debug (spec §20): outline elements the extension has modified. */
const DEBUG_STYLE_ID = "bidifix-visual-debug";

function setVisualDebug(on: boolean): void {
  const existing = document.getElementById(DEBUG_STYLE_ID);
  if (!on) {
    existing?.remove();
    return;
  }
  if (existing) return;
  const style = document.createElement("style");
  style.id = DEBUG_STYLE_ID;
  style.textContent =
    "[data-bidifix-applied]{outline:1px dashed rgba(91,140,255,.8)!important;outline-offset:-1px;}";
  (document.head ?? document.documentElement).appendChild(style);
}

/** Observe each open shadow root so dynamic web-component content is caught. */
function observeShadowRoots(root: Element): void {
  if (!observer || !settings.advanced.shadowDom) return;
  for (const shadowRoot of collectOpenShadowRoots(root)) {
    observer.observe(shadowRoot);
  }
}

function stop(): void {
  observer?.disconnect();
  observer = null;
  engine = null;
  scanQueue.length = 0;
  activeSlices = null; // abandon any in-flight slices; a restart re-scans
  setVisualDebug(false);
}

function restoreAll(): void {
  restore.restoreAll(document.documentElement);
  logger.clear();
}

/** Settings changed elsewhere: cleanly revert, reload, and restart. */
async function reconfigure(): Promise<void> {
  stop();
  restoreAll();
  await loadSettings();
  start();
}

// --- Messaging ---------------------------------------------------------------
platform.messaging.onMessage((message) => {
  const msg = message as Message;
  switch (msg.type) {
    case "GET_STATE": {
      const site = resolveSiteConfig(settings, host);
      const response: StateResponse = {
        host,
        globalEnabled: settings.enabled,
        hostEnabled: site.enabled,
        activeDirection: site.direction,
        stats: buildStats(logger.getEvents()),
      };
      return response;
    }
    case "REPROCESS": {
      if (engine) enqueueScan(document.documentElement);
      return { ok: true };
    }
    case "RESTORE": {
      restoreAll();
      stop();
      return { ok: true };
    }
    case "REPORT_ELEMENT": {
      if (!lastContextElement) return { ok: false };
      const report = buildElementReport(
        lastContextElement,
        host,
        location.href,
        detectionOptions(),
        window.top === window.self,
      );
      void platform.messaging
        .sendToRuntime({ type: "REPORT_STORE", report })
        .catch((error) => console.error("[BiDiFix] failed to store element report", error));
      return { ok: true };
    }
    default:
      return undefined;
  }
});

platform.storage.onChanged<Settings>(SETTINGS_KEY, () => {
  void reconfigure();
});

// Track the most recently right-clicked element so the context-menu "Report
// this element" action knows which element the user meant.
document.addEventListener(
  "contextmenu",
  (event) => {
    lastContextElement = event.target instanceof Element ? event.target : null;
  },
  true,
);

// --- Boot --------------------------------------------------------------------
void (async () => {
  await loadSettings();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => start(), { once: true });
  } else {
    start();
  }
})();
