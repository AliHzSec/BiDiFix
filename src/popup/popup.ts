import { createPlatform, getExtensionApi } from "../platform/browser/browser-adapter";
import { SETTINGS_KEY } from "../shared/constants";
import type { DirectionOverride, Settings, StateResponse } from "../shared/types";
import { mergeSettings, upsertSiteRule } from "../shared/utils/settings";
import { resolveSiteConfig } from "../shared/utils/site-matcher";

const platform = createPlatform();
const api = getExtensionApi();

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`BiDiFix popup: missing element #${id}`);
  return node as T;
}

const ui = {
  version: el<HTMLSpanElement>("version"),
  status: el<HTMLSpanElement>("status"),
  statusLabel: el<HTMLSpanElement>("status-label"),
  globalToggle: el<HTMLInputElement>("global-toggle"),
  host: el<HTMLSpanElement>("host"),
  hostToggle: el<HTMLInputElement>("host-toggle"),
  direction: el<HTMLSelectElement>("direction"),
  notice: el<HTMLParagraphElement>("notice"),
  reprocess: el<HTMLButtonElement>("reprocess"),
  restore: el<HTMLButtonElement>("restore"),
  openSettings: el<HTMLButtonElement>("open-settings"),
  openDiagnostics: el<HTMLButtonElement>("open-diagnostics"),
  stats: {
    processed: el<HTMLSpanElement>("stat-processed"),
    fixed: el<HTMLSpanElement>("stat-fixed"),
    skipped: el<HTMLSpanElement>("stat-skipped"),
    warnings: el<HTMLSpanElement>("stat-warnings"),
  },
};

let settings: Settings;
let host: string | null = null;
let tabId: number | null = null;

function showNotice(message: string): void {
  ui.notice.textContent = message;
  ui.notice.hidden = false;
}

function setStatus(active: boolean): void {
  ui.status.dataset.state = active ? "active" : "idle";
  ui.statusLabel.textContent = active ? "Active" : "Idle";
}

function renderStats(state: StateResponse | null): void {
  const s = state?.stats;
  ui.stats.processed.textContent = String(s?.processed ?? 0);
  ui.stats.fixed.textContent = String(s?.fixed ?? 0);
  ui.stats.skipped.textContent = String(s?.skipped ?? 0);
  ui.stats.warnings.textContent = String(s?.warnings ?? 0);
}

async function persist(next: Settings): Promise<void> {
  settings = next;
  await platform.storage.set(SETTINGS_KEY, next);
}

async function refreshStats(): Promise<void> {
  if (tabId === null) return;
  try {
    const state = await platform.messaging.sendToTab<StateResponse>(tabId, { type: "GET_STATE" });
    renderStats(state);
    setStatus(state.hostEnabled);
  } catch {
    // Content script not present (e.g. the page was open before install, or a
    // restricted page). Report honestly rather than showing fabricated stats.
    renderStats(null);
    setStatus(false);
    showNotice("Not active on this tab. Reload the page to apply BiDiFix.");
  }
}

function applyHostControls(): void {
  if (!host) return;
  const site = resolveSiteConfig(settings, host);
  ui.hostToggle.checked = site.enabled;
  ui.hostToggle.disabled = !settings.enabled;
  ui.direction.value = site.direction;
  ui.direction.disabled = !settings.enabled;
}

async function init(): Promise<void> {
  ui.version.textContent = `v${api.runtime.getManifest().version}`;
  settings = mergeSettings(await platform.storage.get<Settings>(SETTINGS_KEY));
  ui.globalToggle.checked = settings.enabled;

  const tab = await platform.tabs.getActive();
  if (!tab) {
    showNotice("No active tab.");
    disableSiteControls();
    return;
  }
  tabId = tab.id;

  let url: URL;
  try {
    url = new URL(tab.url);
  } catch {
    showNotice("This page is not supported.");
    disableSiteControls();
    return;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    ui.host.textContent = url.protocol.replace(":", "");
    showNotice("BiDiFix only runs on web pages.");
    disableSiteControls();
    return;
  }

  host = url.hostname;
  ui.host.textContent = host;
  applyHostControls();
  await refreshStats();
}

function disableSiteControls(): void {
  ui.hostToggle.disabled = true;
  ui.direction.disabled = true;
  ui.reprocess.disabled = true;
  ui.restore.disabled = true;
}

ui.globalToggle.addEventListener("change", async () => {
  await persist({ ...settings, enabled: ui.globalToggle.checked });
  applyHostControls();
});

ui.hostToggle.addEventListener("change", async () => {
  if (!host) return;
  await persist(upsertSiteRule(settings, host, { enabled: ui.hostToggle.checked }));
});

ui.direction.addEventListener("change", async () => {
  if (!host) return;
  const direction = ui.direction.value as DirectionOverride;
  await persist(upsertSiteRule(settings, host, { direction }));
});

ui.reprocess.addEventListener("click", async () => {
  if (tabId === null) return;
  try {
    await platform.messaging.sendToTab(tabId, { type: "REPROCESS" });
  } catch {
    showNotice("Reload the page to apply BiDiFix.");
  }
  await refreshStats();
});

ui.restore.addEventListener("click", async () => {
  if (tabId === null) return;
  try {
    await platform.messaging.sendToTab(tabId, { type: "RESTORE" });
  } catch {
    /* content script absent; nothing to restore */
  }
  await refreshStats();
});

ui.openSettings.addEventListener("click", () => {
  api.runtime.openOptionsPage();
});

ui.openDiagnostics.addEventListener("click", () => {
  void api.tabs.create({ url: api.runtime.getURL("diagnostics/diagnostics.html") });
});

void init().catch((error) => {
  console.error("[BiDiFix] popup init failed", error);
  showNotice("Failed to load popup.");
});
