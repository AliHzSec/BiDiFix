import { DEFAULT_SETTINGS } from "../constants";
import type { DirectionOverride, Settings, SiteRule } from "../types";

/** Merge persisted (possibly partial/legacy) settings over the defaults. */
export function mergeSettings(stored: Partial<Settings> | undefined): Settings {
  if (!stored) return structuredClone(DEFAULT_SETTINGS);
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    diagnostics: { ...DEFAULT_SETTINGS.diagnostics, ...stored.diagnostics },
    performance: { ...DEFAULT_SETTINGS.performance, ...stored.performance },
    siteRules: Array.isArray(stored.siteRules) ? stored.siteRules : [],
    excludedSelectors: Array.isArray(stored.excludedSelectors) ? stored.excludedSelectors : [],
  };
}

/**
 * Return a copy of `settings` with an exact-host rule for `host` updated via
 * `patch`, creating the rule if absent. Used by the popup/options UI.
 */
export function upsertSiteRule(
  settings: Settings,
  host: string,
  patch: Partial<Pick<SiteRule, "enabled" | "direction" | "includeSubdomains">>,
): Settings {
  const rules = settings.siteRules.slice();
  const index = rules.findIndex((rule) => rule.host.toLowerCase() === host.toLowerCase());
  const base: SiteRule =
    index >= 0
      ? rules[index]!
      : { host, includeSubdomains: false, enabled: settings.enabled, direction: "auto" };
  const updated: SiteRule = { ...base, ...patch };
  if (index >= 0) rules[index] = updated;
  else rules.push(updated);
  return { ...settings, siteRules: rules };
}

export function directionLabel(direction: DirectionOverride): string {
  switch (direction) {
    case "rtl":
      return "Force RTL";
    case "ltr":
      return "Force LTR";
    case "auto":
      return "Auto";
  }
}
