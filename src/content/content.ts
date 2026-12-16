import {
  EventLogger,
  MutationManager,
  ProcessingEngine,
  RestoreManager,
  buildStats,
} from "../core";
import { createPlatform } from "../platform/browser/browser-adapter";
import { DEFAULT_SETTINGS, SETTINGS_KEY } from "../shared/constants";
import type { Message, Settings, StateResponse } from "../shared/types";
import { mergeSettings } from "../shared/utils/settings";
import { resolveSiteConfig } from "../shared/utils/site-matcher";

const platform = createPlatform();
const host = location.hostname;

let settings: Settings = structuredClone(DEFAULT_SETTINGS);
const logger = new EventLogger(DEFAULT_SETTINGS.diagnostics);
const restore = new RestoreManager();
let engine: ProcessingEngine | null = null;
let observer: MutationManager | null = null;

async function loadSettings(): Promise<void> {
  const stored = await platform.storage.get<Settings>(SETTINGS_KEY);
  settings = mergeSettings(stored);
  logger.setOptions(settings.diagnostics);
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
    },
    logger,
    restore,
  });

  engine.processTree(document.documentElement);

  observer = new MutationManager(
    (roots) => {
      if (!engine) return;
      for (const node of roots) {
        if (node.nodeType === Node.ELEMENT_NODE) engine.processTree(node as Element);
      }
    },
    { debounceMs: settings.performance.debounceMs },
  );
  observer.observe(document.body ?? document.documentElement);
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
    default:
      return undefined;
  }
});

platform.storage.onChanged<Settings>(SETTINGS_KEY, () => {
  void reconfigure();
});

void (async () => {
  await loadSettings();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => start(), { once: true });
  } else {
    start();
  }
})();
