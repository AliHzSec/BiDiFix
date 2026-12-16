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

  engine = new ProcessingEngine({
    config: {
      host,
      directionPolicy: site.direction,
      overrideShare: settings.overrideShare,
      minStrongChars: settings.minStrongChars,
      maxElementsPerBatch: settings.performance.maxElementsPerBatch,
      excludedSelectors: settings.excludedSelectors,
    },
    logger,
    restore,
  });

  engine.processTree(document.documentElement);

  observer = new MutationManager(
    (roots) => {
      if (!engine) return;
      for (const node of roots) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          const element = node as Element;
          engine.processTree(element);
          observeShadowRoots(element); // web components may have appeared
        }
      }
    },
    { debounceMs: settings.performance.debounceMs },
  );
  observer.observe(document.body ?? document.documentElement);
  observeShadowRoots(document.documentElement);
}

/** Observe each open shadow root so dynamic web-component content is caught. */
function observeShadowRoots(root: Element): void {
  if (!observer) return;
  for (const shadowRoot of collectOpenShadowRoots(root)) {
    observer.observe(shadowRoot);
  }
}

function stop(): void {
  observer?.disconnect();
  observer = null;
  engine = null;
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
      engine?.processTree(document.documentElement);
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
