import type { DirectionOverride, SelectorRule, Settings, SiteRule } from "../types";

export interface ResolvedSiteConfig {
  enabled: boolean;
  direction: DirectionOverride;
  selectorRules: SelectorRule[];
}

/**
 * Precise host matching. A rule matches `host` when it equals the rule host, or
 * — when the rule includes subdomains — when `host` is a dot-delimited
 * subdomain of it. The leading-dot check avoids the classic
 * `endsWith("example.com")` bug that would wrongly match "notexample.com"
 * (spec §18).
 */
export function hostMatchesRule(host: string, rule: SiteRule): boolean {
  const h = host.toLowerCase();
  const target = rule.host.toLowerCase();
  if (h === target) return true;
  if (rule.includeSubdomains) return h.endsWith(`.${target}`);
  return false;
}

/**
 * Resolve the effective configuration for a host.
 *
 * Priority (spec §18): an exact-host rule wins over a subdomain rule, which
 * wins over the global default. Among subdomain rules, the most specific
 * (longest) host wins.
 */
export function resolveSiteConfig(settings: Settings, host: string): ResolvedSiteConfig {
  const h = host.toLowerCase();

  const exact = settings.siteRules.find((rule) => rule.host.toLowerCase() === h);
  if (exact) {
    return {
      enabled: settings.enabled && exact.enabled,
      direction: exact.direction,
      selectorRules: exact.selectorRules,
    };
  }

  const subdomainMatches = settings.siteRules
    .filter((rule) => rule.includeSubdomains && hostMatchesRule(h, rule))
    .sort((a, b) => b.host.length - a.host.length);

  if (subdomainMatches.length > 0) {
    const best = subdomainMatches[0]!;
    return {
      enabled: settings.enabled && best.enabled,
      direction: best.direction,
      selectorRules: best.selectorRules,
    };
  }

  return { enabled: settings.enabled, direction: settings.defaultDirection, selectorRules: [] };
}
