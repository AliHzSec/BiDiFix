import { describe, expect, it } from "vitest";

import { mergeSettings, normalizeSelectorRules } from "../../src/shared/utils/settings";

describe("mergeSettings", () => {
  it("fills layout and advanced defaults for legacy stored settings", () => {
    const merged = mergeSettings({ enabled: false });
    expect(merged.enabled).toBe(false);
    expect(merged.layout).toEqual({ resolveLists: true, resolveTables: true });
    expect(merged.advanced).toEqual({ shadowDom: true, iframes: true, visualDebug: false });
  });

  it("normalizes stored site rules and keeps valid selector rules", () => {
    const merged = mergeSettings({
      siteRules: [
        {
          host: "example.com",
          includeSubdomains: true,
          enabled: true,
          direction: "rtl",
          selectorRules: [{ selector: ".a", direction: "ltr" }],
        },
        // legacy rule missing selectorRules entirely
        { host: "legacy.com" } as never,
      ],
    });
    expect(merged.siteRules[0]!.selectorRules).toEqual([{ selector: ".a", direction: "ltr" }]);
    expect(merged.siteRules[1]!.selectorRules).toEqual([]);
    expect(merged.siteRules[1]!.direction).toBe("auto");
  });
});

describe("normalizeSelectorRules", () => {
  it("drops malformed entries and trims selectors", () => {
    const rules = normalizeSelectorRules([
      { selector: "  .a  ", direction: "rtl" },
      { selector: "", direction: "rtl" }, // empty selector
      { selector: ".b", direction: "sideways" }, // bad direction
      { selector: ".c", direction: "auto" }, // valid (auto allowed at settings level)
      "nope",
    ]);
    expect(rules).toEqual([
      { selector: ".a", direction: "rtl" },
      { selector: ".c", direction: "auto" },
    ]);
  });

  it("returns an empty array for non-array input", () => {
    expect(normalizeSelectorRules(undefined)).toEqual([]);
    expect(normalizeSelectorRules("x")).toEqual([]);
  });
});
