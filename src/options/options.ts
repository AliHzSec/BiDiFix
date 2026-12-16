import { createPlatform, getExtensionApi } from "../platform/browser/browser-adapter";
import { SETTINGS_KEY } from "../shared/constants";
import type { DirectionOverride, Settings, SiteRule } from "../shared/types";
import { mergeSettings } from "../shared/utils/settings";

const platform = createPlatform();
const api = getExtensionApi();

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`BiDiFix options: missing element #${id}`);
  return node as T;
}

function clamp(value: number, min: number, max: number, fallback: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

const ui = {
  enabled: el<HTMLInputElement>("opt-enabled"),
  autorun: el<HTMLInputElement>("opt-autorun"),
  defaultDir: el<HTMLSelectElement>("opt-default-dir"),
  override: el<HTMLInputElement>("opt-override"),
  overrideOut: el<HTMLOutputElement>("opt-override-out"),
  minStrong: el<HTMLInputElement>("opt-minstrong"),
  sitesList: el<HTMLDivElement>("sites-list"),
  addSite: el<HTMLButtonElement>("add-site"),
  exclusions: el<HTMLTextAreaElement>("opt-exclusions"),
  debounce: el<HTMLInputElement>("opt-debounce"),
  maxBatch: el<HTMLInputElement>("opt-maxbatch"),
  diagEnabled: el<HTMLInputElement>("opt-diag-enabled"),
  maxEvents: el<HTMLInputElement>("opt-maxevents"),
  retention: el<HTMLInputElement>("opt-retention"),
  openDiagnostics: el<HTMLButtonElement>("open-diagnostics"),
  clearDiagnostics: el<HTMLButtonElement>("clear-diagnostics"),
  version: el<HTMLSpanElement>("version"),
  saved: el<HTMLSpanElement>("saved"),
};

let settings: Settings;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let savedFlashTimer: ReturnType<typeof setTimeout> | null = null;

function createSiteRow(rule: SiteRule): HTMLDivElement {
  const row = document.createElement("div");
  row.className = "site-row";
  row.innerHTML = `
    <input class="host-input" type="text" placeholder="example.com" />
    <label class="col-label"><input type="checkbox" class="row-subdomains" /> subdomains</label>
    <label class="col-label"><input type="checkbox" class="row-enabled" /> enabled</label>
    <select class="select row-direction">
      <option value="auto">Auto</option>
      <option value="rtl">Force RTL</option>
      <option value="ltr">Force LTR</option>
    </select>
    <button class="icon-btn row-remove" type="button" title="Remove">✕</button>`;

  (row.querySelector(".host-input") as HTMLInputElement).value = rule.host;
  (row.querySelector(".row-subdomains") as HTMLInputElement).checked = rule.includeSubdomains;
  (row.querySelector(".row-enabled") as HTMLInputElement).checked = rule.enabled;
  (row.querySelector(".row-direction") as HTMLSelectElement).value = rule.direction;

  row.addEventListener("change", scheduleSave);
  row.addEventListener("input", scheduleSave);
  (row.querySelector(".row-remove") as HTMLButtonElement).addEventListener("click", () => {
    row.remove();
    scheduleSave();
  });
  return row;
}

function renderSites(rules: SiteRule[]): void {
  ui.sitesList.replaceChildren(...rules.map(createSiteRow));
}

function collectSites(): SiteRule[] {
  return Array.from(ui.sitesList.querySelectorAll<HTMLDivElement>(".site-row"))
    .map((row) => ({
      host: (row.querySelector(".host-input") as HTMLInputElement).value.trim().toLowerCase(),
      includeSubdomains: (row.querySelector(".row-subdomains") as HTMLInputElement).checked,
      enabled: (row.querySelector(".row-enabled") as HTMLInputElement).checked,
      direction: (row.querySelector(".row-direction") as HTMLSelectElement)
        .value as DirectionOverride,
    }))
    .filter((rule) => rule.host.length > 0);
}

function collect(): Settings {
  return {
    ...settings,
    enabled: ui.enabled.checked,
    autoRun: ui.autorun.checked,
    defaultDirection: ui.defaultDir.value as DirectionOverride,
    overrideShare: clamp(parseFloat(ui.override.value), 0.5, 1, settings.overrideShare),
    minStrongChars: clamp(parseInt(ui.minStrong.value, 10), 1, 20, settings.minStrongChars),
    siteRules: collectSites(),
    excludedSelectors: ui.exclusions.value
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0),
    diagnostics: {
      ...settings.diagnostics,
      enabled: ui.diagEnabled.checked,
      maxEvents: clamp(
        parseInt(ui.maxEvents.value, 10),
        100,
        50000,
        settings.diagnostics.maxEvents,
      ),
      retentionDays: clamp(
        parseInt(ui.retention.value, 10),
        1,
        90,
        settings.diagnostics.retentionDays,
      ),
    },
    performance: {
      ...settings.performance,
      debounceMs: clamp(parseInt(ui.debounce.value, 10), 0, 2000, settings.performance.debounceMs),
      maxElementsPerBatch: clamp(
        parseInt(ui.maxBatch.value, 10),
        50,
        5000,
        settings.performance.maxElementsPerBatch,
      ),
    },
  };
}

function render(): void {
  ui.enabled.checked = settings.enabled;
  ui.autorun.checked = settings.autoRun;
  ui.defaultDir.value = settings.defaultDirection;
  ui.override.value = String(settings.overrideShare);
  ui.overrideOut.value = settings.overrideShare.toFixed(2);
  ui.minStrong.value = String(settings.minStrongChars);
  renderSites(settings.siteRules);
  ui.exclusions.value = settings.excludedSelectors.join("\n");
  ui.debounce.value = String(settings.performance.debounceMs);
  ui.maxBatch.value = String(settings.performance.maxElementsPerBatch);
  ui.diagEnabled.checked = settings.diagnostics.enabled;
  ui.maxEvents.value = String(settings.diagnostics.maxEvents);
  ui.retention.value = String(settings.diagnostics.retentionDays);
}

function flashSaved(): void {
  ui.saved.hidden = false;
  if (savedFlashTimer !== null) clearTimeout(savedFlashTimer);
  savedFlashTimer = setTimeout(() => {
    ui.saved.hidden = true;
  }, 1200);
}

function scheduleSave(): void {
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    settings = collect();
    await platform.storage.set(SETTINGS_KEY, settings);
    flashSaved();
  }, 300);
}

async function init(): Promise<void> {
  ui.version.textContent = `v${api.runtime.getManifest().version}`;
  settings = mergeSettings(await platform.storage.get<Settings>(SETTINGS_KEY));
  render();

  ui.override.addEventListener("input", () => {
    ui.overrideOut.value = parseFloat(ui.override.value).toFixed(2);
  });

  for (const control of [
    ui.enabled,
    ui.autorun,
    ui.defaultDir,
    ui.override,
    ui.minStrong,
    ui.exclusions,
    ui.debounce,
    ui.maxBatch,
    ui.diagEnabled,
    ui.maxEvents,
    ui.retention,
  ]) {
    control.addEventListener("change", scheduleSave);
  }

  ui.addSite.addEventListener("click", () => {
    ui.sitesList.appendChild(
      createSiteRow({ host: "", includeSubdomains: false, enabled: true, direction: "auto" }),
    );
  });

  ui.openDiagnostics.addEventListener("click", () => {
    void api.tabs.create({ url: api.runtime.getURL("diagnostics/diagnostics.html") });
  });

  ui.clearDiagnostics.addEventListener("click", async () => {
    await platform.messaging.sendToRuntime({ type: "DIAG_CLEAR" });
    flashSaved();
  });
}

void init().catch((error) => console.error("[BiDiFix] options init failed", error));
