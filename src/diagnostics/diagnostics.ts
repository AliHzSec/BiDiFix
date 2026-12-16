import { buildStats } from "../core";
import { createPlatform } from "../platform/browser/browser-adapter";
import type { DiagnosticEvent, DiagnosticsResponse, ElementReport } from "../shared/types";

const platform = createPlatform();
const DISPLAY_CAP = 1000;

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`BiDiFix diagnostics: missing element #${id}`);
  return node as T;
}

const ui = {
  refresh: el<HTMLButtonElement>("refresh"),
  stats: {
    processed: el<HTMLSpanElement>("s-processed"),
    fixed: el<HTMLSpanElement>("s-fixed"),
    unchanged: el<HTMLSpanElement>("s-unchanged"),
    skipped: el<HTMLSpanElement>("s-skipped"),
    warnings: el<HTMLSpanElement>("s-warnings"),
    errors: el<HTMLSpanElement>("s-errors"),
  },
  reportCard: el<HTMLElement>("report-card"),
  reportBody: el<HTMLPreElement>("report-body"),
  copyReport: el<HTMLButtonElement>("copy-report"),
  search: el<HTMLInputElement>("search"),
  statusFilter: el<HTMLSelectElement>("status-filter"),
  exportBtn: el<HTMLButtonElement>("export"),
  copyAll: el<HTMLButtonElement>("copy-all"),
  clear: el<HTMLButtonElement>("clear"),
  countLine: el<HTMLParagraphElement>("count-line"),
  eventsBody: el<HTMLTableSectionElement>("events-body"),
  empty: el<HTMLParagraphElement>("empty"),
};

let events: DiagnosticEvent[] = [];
let lastReport: ElementReport | null = null;

function renderStats(): void {
  const s = buildStats(events);
  ui.stats.processed.textContent = String(s.processed);
  ui.stats.fixed.textContent = String(s.fixed);
  ui.stats.unchanged.textContent = String(s.unchanged);
  ui.stats.skipped.textContent = String(s.skipped);
  ui.stats.warnings.textContent = String(s.warnings);
  ui.stats.errors.textContent = String(s.errors);
}

function renderReport(): void {
  if (!lastReport) {
    ui.reportCard.hidden = true;
    return;
  }
  ui.reportCard.hidden = false;
  ui.reportBody.textContent = JSON.stringify(lastReport, null, 2);
}

function matches(event: DiagnosticEvent): boolean {
  const statusFilter = ui.statusFilter.value;
  if (statusFilter && event.status !== statusFilter) return false;
  const query = ui.search.value.trim().toLowerCase();
  if (!query) return true;
  return (
    event.host.toLowerCase().includes(query) ||
    event.element.toLowerCase().includes(query) ||
    event.reason.toLowerCase().includes(query)
  );
}

function cell(text: string, className?: string): HTMLTableCellElement {
  const td = document.createElement("td");
  td.textContent = text; // textContent, never innerHTML: event strings are untrusted
  if (className) td.className = className;
  return td;
}

function renderEvents(): void {
  // Newest first.
  const filtered = events.filter(matches).reverse();
  const shown = filtered.slice(0, DISPLAY_CAP);

  ui.eventsBody.replaceChildren(
    ...shown.map((event) => {
      const tr = document.createElement("tr");
      const time = new Date(event.timestamp).toLocaleTimeString();
      tr.append(
        cell(time),
        cell(event.host),
        cell(event.element, "element"),
        cell(event.directionDetected),
        cell(`${event.rtlCharacters} / ${event.ltrCharacters}`),
        cell(event.confidence.toFixed(2)),
      );
      const status = document.createElement("td");
      const badge = document.createElement("span");
      badge.className = `badge ${event.status}`;
      badge.textContent = event.status;
      status.append(badge);
      tr.append(status, cell(event.reason));
      return tr;
    }),
  );

  ui.empty.hidden = events.length > 0;
  const truncated = filtered.length > shown.length ? ` (showing first ${DISPLAY_CAP})` : "";
  ui.countLine.textContent =
    events.length === 0 ? "" : `${filtered.length} of ${events.length} events${truncated}`;
}

function renderAll(): void {
  renderStats();
  renderReport();
  renderEvents();
}

async function load(): Promise<void> {
  const response = await platform.messaging.sendToRuntime<DiagnosticsResponse>({
    type: "DIAG_GET",
  });
  events = response.events ?? [];
  lastReport = response.lastReport ?? null;
  renderAll();
}

function download(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function copy(data: unknown): Promise<void> {
  try {
    await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
  } catch (error) {
    console.error("[BiDiFix] clipboard write failed", error);
  }
}

ui.refresh.addEventListener("click", () => void load());
ui.search.addEventListener("input", renderEvents);
ui.statusFilter.addEventListener("change", renderEvents);
ui.exportBtn.addEventListener("click", () =>
  download("bidifix-diagnostics.json", { events, lastReport }),
);
ui.copyAll.addEventListener("click", () => void copy({ events, lastReport }));
ui.copyReport.addEventListener("click", () => void copy(lastReport));
ui.clear.addEventListener("click", async () => {
  await platform.messaging.sendToRuntime({ type: "DIAG_CLEAR" });
  await load();
});

void load().catch((error) => {
  console.error("[BiDiFix] diagnostics load failed", error);
  ui.countLine.textContent = "Failed to load diagnostics (is the extension active?).";
});
