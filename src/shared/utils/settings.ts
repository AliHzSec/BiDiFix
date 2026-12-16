import { DEFAULT_SETTINGS } from "../constants";
import type { DirectionOverride, SelectorRule, Settings, SiteRule } from "../types";

const DIRECTIONS: ReadonlySet<DirectionOverride> = new Set(["auto", "rtl", "ltr"]);

export function normalizeSelectorRules(value: unknown): SelectorRule[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): SelectorRule[] => {
    if (typeof entry !== "object" || entry === null) return [];
    const { selector, direction } = entry as Record<string, unknown>;
    if (typeof selector !== "string" || selector.trim().length === 0) return [];
    if (typeof direction !== "string" || !DIRECTIONS.has(direction as DirectionOverride)) return [];
    return [{ selector: selector.trim(), direction: direction as DirectionOverride }];
  });
}

/** Coerce a possibly-legacy stored rule into a complete, valid SiteRule. */
function normalizeSiteRule(rule: Partial<SiteRule>): SiteRule {
  return {
    host: typeof rule.host === "string" ? rule.host : "",
    includeSubdomains: rule.includeSubdomains === true,
    enabled: rule.enabled !== false,
    direction: DIRECTIONS.has(rule.direction as DirectionOverride)
      ? (rule.direction as DirectionOverride)
      : "auto",
    selectorRules: normalizeSelectorRules(rule.selectorRules),
  };
}

/** Merge persisted (possibly partial/legacy) settings over the defaults. */
export function mergeSettings(stored: Partial<Settings> | undefined): Settings {
  if (!stored) return structuredClone(DEFAULT_SETTINGS);
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    layout: { ...DEFAULT_SETTINGS.layout, ...stored.layout },
    advanced: { ...DEFAULT_SETTINGS.advanced, ...stored.advanced },
    diagnostics: { ...DEFAULT_SETTINGS.diagnostics, ...stored.diagnostics },
    performance: { ...DEFAULT_SETTINGS.performance, ...stored.performance },
    siteRules: Array.isArray(stored.siteRules) ? stored.siteRules.map(normalizeSiteRule) : [],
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
      : {
          host,
          includeSubdomains: false,
          enabled: settings.enabled,
          direction: "auto",
          selectorRules: [],
        };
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
