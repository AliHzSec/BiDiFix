import { EventLogger } from "../core";
import { createPlatform, getExtensionApi } from "../platform/browser/browser-adapter";
import { DEFAULT_SETTINGS, DIAGNOSTICS_KEY, SETTINGS_KEY } from "../shared/constants";
import type {
  DiagnosticsResponse,
  ElementReport,
  Message,
  Settings,
  StoredDiagnostics,
} from "../shared/types";
import { mergeSettings } from "../shared/utils/settings";

const api = getExtensionApi();
const platform = createPlatform();

const CONTEXT_MENU_ID = "bidifix-report-element";
const DIAGNOSTICS_PAGE = "diagnostics/diagnostics.html";

// The service worker is non-persistent (MV3): in-memory state is rebuilt from
// storage on every wake-up, and mutations are persisted back (debounced).
const diagnostics = new EventLogger(DEFAULT_SETTINGS.diagnostics);
let lastReport: ElementReport | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

const ready = initialize();

async function initialize(): Promise<void> {
  const settings = mergeSettings(await platform.storage.get<Settings>(SETTINGS_KEY));
  diagnostics.setOptions(settings.diagnostics);
  const stored = await platform.storage.get<StoredDiagnostics>(DIAGNOSTICS_KEY);
  if (stored) {
    for (const event of stored.events ?? []) diagnostics.add(event);
    lastReport = stored.lastReport ?? null;
  }
}

function schedulePersist(): void {
  if (persistTimer !== null) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void persist();
  }, 1000);
}

async function persist(): Promise<void> {
  const payload: StoredDiagnostics = { events: [...diagnostics.getEvents()], lastReport };
  await platform.storage.set(DIAGNOSTICS_KEY, payload);
}

async function ensureDefaults(): Promise<void> {
  const existing = await platform.storage.get<Settings>(SETTINGS_KEY);
  if (existing === undefined) {
    await platform.storage.set(SETTINGS_KEY, DEFAULT_SETTINGS);
  }
}

function createContextMenu(): void {
  // Remove-then-create keeps this idempotent across worker restarts/installs.
  api.contextMenus.removeAll(() => {
    api.contextMenus.create({
      id: CONTEXT_MENU_ID,
      title: "BiDiFix: Report this element",
      contexts: ["all"],
    });
  });
}

// --- Lifecycle listeners (must be registered synchronously at top level) -----
api.runtime.onInstalled.addListener(() => {
  void ensureDefaults();
  createContextMenu();
});

api.runtime.onStartup?.addListener(() => {
  createContextMenu();
});

api.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID || tab?.id === undefined) return;
  void platform.messaging
    .sendToTab(tab.id, { type: "REPORT_ELEMENT" })
    .catch((error) => console.error("[BiDiFix] report request failed", error));
});

platform.storage.onChanged<Settings>(SETTINGS_KEY, (value) => {
  diagnostics.setOptions(mergeSettings(value).diagnostics);
});

platform.messaging.onMessage(async (message) => {
  const msg = message as Message;
  await ready;
  switch (msg.type) {
    case "DIAG_APPEND": {
      for (const event of msg.events) diagnostics.add(event);
      schedulePersist();
      return { ok: true };
    }
    case "DIAG_GET": {
      const response: DiagnosticsResponse = { events: [...diagnostics.getEvents()], lastReport };
      return response;
    }
    case "DIAG_CLEAR": {
      diagnostics.clear();
      lastReport = null;
      await persist();
      return { ok: true };
    }
    case "REPORT_STORE": {
      lastReport = msg.report;
      schedulePersist();
      await api.tabs.create({ url: api.runtime.getURL(DIAGNOSTICS_PAGE) });
      return { ok: true };
    }
    default:
      return undefined;
  }
});
