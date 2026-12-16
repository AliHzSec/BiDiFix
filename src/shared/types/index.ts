/**
 * Cross-context, serializable types shared by the core, platform adapter,
 * content script and UI surfaces. Nothing here may depend on browser APIs.
 */

export type Direction = "ltr" | "rtl";

/**
 * A value we may write to a `dir` attribute. "auto" defers to the browser's own
 * bidi algorithm and is used for form fields, whose content changes live as the
 * user types and so cannot carry a single static direction (spec §12).
 */
export type AppliedDirection = Direction | "auto";

/** A site/global direction policy. "auto" means detect from content. */
export type DirectionOverride = "auto" | "rtl" | "ltr";

export type ResolvedDirection = Direction | "neutral";

/**
 * Optional advanced rule: force a direction on elements matching a CSS selector
 * (spec §18 "Custom Rules"). "auto" means detect normally (no override).
 */
export interface SelectorRule {
  selector: string;
  direction: DirectionOverride;
}

/** Per-host behaviour rule. */
export interface SiteRule {
  /** Exact host, e.g. "docs.example.com" (no scheme, no port). */
  host: string;
  /** When true the rule also applies to any subdomain of `host`. */
  includeSubdomains: boolean;
  /** Whether the extension runs on matching hosts. */
  enabled: boolean;
  /** Direction policy for matching hosts. */
  direction: DirectionOverride;
  /** Optional per-selector direction overrides for this host. */
  selectorRules: SelectorRule[];
}

export interface DiagnosticsSettings {
  enabled: boolean;
  /** Hard cap on retained events (spec default: 5000). */
  maxEvents: number;
  /** Retention window in days (spec default: 7). */
  retentionDays: number;
}

export interface LayoutSettings {
  /** Resolve a list's direction from its items as a whole (spec §9). */
  resolveLists: boolean;
  /** Resolve a table's column direction from its cells (spec §10). */
  resolveTables: boolean;
}

export interface AdvancedSettings {
  /** Traverse and observe open shadow roots (spec §16). */
  shadowDom: boolean;
  /** Process same-origin child frames (spec §16). */
  iframes: boolean;
  /** Visually outline elements the extension has modified (spec §20 debug). */
  visualDebug: boolean;
}

export interface PerformanceSettings {
  /** Debounce window for batching DOM mutations. */
  debounceMs: number;
  /**
   * Number of elements processed per time slice before yielding to the browser.
   * It bounds the length of each task (keeping the page responsive), not the
   * total work — the whole page is still processed, just across several slices.
   */
  maxElementsPerBatch: number;
}

export interface Settings {
  /** Global master switch. */
  enabled: boolean;
  /** Process pages automatically on load. */
  autoRun: boolean;
  /** Default direction policy when no site rule matches. */
  defaultDirection: DirectionOverride;
  /**
   * Minimum share of strong characters [0.5..1] the majority direction must
   * reach to override the leading character's direction.
   */
  overrideShare: number;
  /** Minimum count of strong directional characters required to act. */
  minStrongChars: number;
  siteRules: SiteRule[];
  /** CSS selectors whose matching elements (and subtrees) are never processed. */
  excludedSelectors: string[];
  layout: LayoutSettings;
  advanced: AdvancedSettings;
  diagnostics: DiagnosticsSettings;
  performance: PerformanceSettings;
}

export type ProcessingStatus = "fixed" | "unchanged" | "skipped" | "error";

/** Machine-readable reasons an element was skipped or left unchanged. */
export type ProcessingReason =
  | "rtl-dominant-content"
  | "ltr-dominant-content"
  | "user-override"
  | "code-forced-ltr"
  | "form-auto-direction"
  | "already-correct"
  | "low-confidence"
  | "insufficient-signal"
  | "no-strong-directional"
  | "unsupported-element"
  | "unsupported-frame"
  | "unsupported-shadow-root"
  | "protected-editable"
  | "excluded-selector"
  | "already-processed"
  | "processing-limit-reached"
  | "error";

/** A single structured diagnostic record. */
export interface DiagnosticEvent {
  timestamp: string;
  host: string;
  element: string;
  directionDetected: ResolvedDirection;
  rtlCharacters: number;
  ltrCharacters: number;
  confidence: number;
  previousDirection: string | null;
  appliedDirection: AppliedDirection | null;
  status: ProcessingStatus;
  reason: ProcessingReason;
}

export interface ProcessingStats {
  processed: number;
  fixed: number;
  unchanged: number;
  skipped: number;
  warnings: number;
  errors: number;
}

/** Detailed report produced by "Report this element" (spec §21). */
export interface ElementReport {
  timestamp: string;
  host: string;
  frameUrl: string;
  tag: string;
  id: string | null;
  classes: string[];
  attributes: Record<string, string>;
  /** Tag names from the element up to the document root. */
  ancestry: string[];
  ownTextSample: string;
  directionDetected: ResolvedDirection;
  rtlCharacters: number;
  ltrCharacters: number;
  confidence: number;
  decided: boolean;
  reason: ProcessingReason;
  computedDirection: string;
  computedTextAlign: string;
  appliedDirection: AppliedDirection | null;
  originalDir: string | null;
  processed: boolean;
  /** Whether the element is in the top-level frame (false inside an iframe). */
  topFrame: boolean;
  /** Tag of the shadow host if the element lives in a shadow root, else null. */
  shadowHost: string | null;
}

/**
 * Message protocol. Direction is noted per variant:
 *   popup → content (via tabs): GET_STATE, REPROCESS, RESTORE
 *   background → content (via tabs): REPORT_ELEMENT
 *   content/pages → background (via runtime): DIAG_APPEND, DIAG_GET, DIAG_CLEAR, REPORT_STORE
 */
export type Message =
  | { type: "GET_STATE" }
  | { type: "REPROCESS" }
  | { type: "RESTORE" }
  | { type: "REPORT_ELEMENT" }
  | { type: "DIAG_APPEND"; events: DiagnosticEvent[] }
  | { type: "DIAG_GET" }
  | { type: "DIAG_CLEAR" }
  | { type: "REPORT_STORE"; report: ElementReport };

export interface StateResponse {
  host: string;
  globalEnabled: boolean;
  hostEnabled: boolean;
  activeDirection: DirectionOverride;
  stats: ProcessingStats;
}

export interface DiagnosticsResponse {
  events: DiagnosticEvent[];
  lastReport: ElementReport | null;
}

/** Shape persisted under the diagnostics storage key. */
export interface StoredDiagnostics {
  events: DiagnosticEvent[];
  lastReport: ElementReport | null;
}
