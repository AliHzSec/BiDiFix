import type { Settings } from "../types";

/** Storage key under which settings are persisted. */
export const SETTINGS_KEY = "bidifix.settings";

/** Storage key under which aggregated diagnostics are persisted. */
export const DIAGNOSTICS_KEY = "bidifix.diagnostics";

/** Marker attributes applied to elements the extension modifies. */
export const ATTR_APPLIED = "data-bidifix-applied";
export const ATTR_ORIGINAL_DIR = "data-bidifix-orig-dir";

/** Sentinel stored in {@link ATTR_ORIGINAL_DIR} when the element had no `dir`. */
export const ORIGINAL_DIR_NONE = "\u0000none";

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  autoRun: true,
  defaultDirection: "auto",
  overrideShare: 0.75,
  minStrongChars: 1,
  siteRules: [],
  excludedSelectors: [],
  layout: {
    resolveLists: true,
    resolveTables: true,
  },
  advanced: {
    shadowDom: true,
    iframes: true,
    visualDebug: false,
  },
  diagnostics: {
    enabled: true,
    maxEvents: 5000,
    retentionDays: 7,
  },
  performance: {
    debounceMs: 150,
    maxElementsPerBatch: 400,
  },
};
