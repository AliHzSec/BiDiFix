/**
 * Cross-context, serializable types shared by the core, platform adapter,
 * content script and UI surfaces. Nothing here may depend on browser APIs.
 */

export type Direction = "ltr" | "rtl";

/** A site/global direction policy. "auto" means detect from content. */
export type DirectionOverride = "auto" | "rtl" | "ltr";

export type ResolvedDirection = Direction | "neutral";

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
}

export interface DiagnosticsSettings {
  enabled: boolean;
  /** Hard cap on retained events (spec default: 5000). */
  maxEvents: number;
  /** Retention window in days (spec default: 7). */
  retentionDays: number;
}

export interface PerformanceSettings {
  /** Debounce window for batching DOM mutations. */
  debounceMs: number;
  /** Upper bound on elements processed per batch. */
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
  | "already-correct"
  | "low-confidence"
  | "insufficient-signal"
  | "no-strong-directional"
  | "unsupported-element"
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
  appliedDirection: Direction | null;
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

/** Message protocol between popup/background and content scripts. */
export type Message =
  | { type: "GET_STATE" }
  | { type: "SET_GLOBAL_ENABLED"; enabled: boolean }
  | { type: "SET_HOST_ENABLED"; host: string; enabled: boolean }
  | { type: "SET_HOST_DIRECTION"; host: string; direction: DirectionOverride }
  | { type: "REPROCESS" }
  | { type: "RESTORE" };

export interface StateResponse {
  host: string;
  globalEnabled: boolean;
  hostEnabled: boolean;
  activeDirection: DirectionOverride;
  stats: ProcessingStats;
}
