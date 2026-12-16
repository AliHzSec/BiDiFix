import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../../src/shared/constants";
import type { Settings, SiteRule } from "../../src/shared/types";
import { hostMatchesRule, resolveSiteConfig } from "../../src/shared/utils/site-matcher";

function settingsWith(rules: SiteRule[], enabled = true): Settings {
  return { ...structuredClone(DEFAULT_SETTINGS), enabled, siteRules: rules };
}

describe("hostMatchesRule", () => {
  it("matches exact host", () => {
    const rule: SiteRule = {
      host: "example.com",
      includeSubdomains: false,
      enabled: true,
      direction: "auto",
    };
    expect(hostMatchesRule("example.com", rule)).toBe(true);
    expect(hostMatchesRule("docs.example.com", rule)).toBe(false);
  });

  it("does NOT match a confusable suffix (notexample.com)", () => {
    const rule: SiteRule = {
      host: "example.com",
      includeSubdomains: true,
      enabled: true,
      direction: "auto",
    };
    expect(hostMatchesRule("notexample.com", rule)).toBe(false);
    expect(hostMatchesRule("docs.example.com", rule)).toBe(true);
    expect(hostMatchesRule("example.com", rule)).toBe(true);
  });
});

describe("resolveSiteConfig", () => {
  it("falls back to global default when no rule matches", () => {
    const s = settingsWith([]);
    expect(resolveSiteConfig(s, "example.com")).toEqual({ enabled: true, direction: "auto" });
  });

  it("an exact-host rule wins over a subdomain rule", () => {
    const s = settingsWith([
      { host: "example.com", includeSubdomains: true, enabled: false, direction: "auto" },
      { host: "docs.example.com", includeSubdomains: false, enabled: true, direction: "rtl" },
    ]);
    expect(resolveSiteConfig(s, "docs.example.com")).toEqual({ enabled: true, direction: "rtl" });
    expect(resolveSiteConfig(s, "api.example.com").enabled).toBe(false);
  });

  it("the global master switch gates per-host enablement", () => {
    const s = settingsWith(
      [{ host: "example.com", includeSubdomains: false, enabled: true, direction: "auto" }],
      false,
    );
    expect(resolveSiteConfig(s, "example.com").enabled).toBe(false);
  });

  it("the most specific subdomain rule wins", () => {
    const s = settingsWith([
      { host: "example.com", includeSubdomains: true, enabled: true, direction: "ltr" },
      { host: "team.example.com", includeSubdomains: true, enabled: true, direction: "rtl" },
    ]);
    expect(resolveSiteConfig(s, "a.team.example.com").direction).toBe("rtl");
  });
});
