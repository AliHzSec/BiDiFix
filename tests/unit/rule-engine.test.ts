import { beforeEach, describe, expect, it } from "vitest";

import { compileSelectorRules, matchSelectorRules } from "../../src/core/engine/rule-engine";

const probe = () => document.createElement("div");

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("compileSelectorRules", () => {
  it("keeps only forced (rtl/ltr) rules with valid selectors", () => {
    const compiled = compileSelectorRules(
      [
        { selector: ".a", direction: "rtl" },
        { selector: ".b", direction: "auto" }, // auto = detect normally -> dropped
        { selector: ":::bad", direction: "ltr" }, // invalid selector -> dropped
        { selector: "#c", direction: "ltr" },
      ],
      probe(),
    );
    expect(compiled).toEqual([
      { selector: ".a", direction: "rtl" },
      { selector: "#c", direction: "ltr" },
    ]);
  });
});

describe("matchSelectorRules", () => {
  it("maps every matching element (incl. root) to its forced direction", () => {
    document.body.innerHTML = `<div class="a" id="x">x</div><p class="a">y</p><span>z</span>`;
    const matches = matchSelectorRules(document.body, [{ selector: ".a", direction: "rtl" }]);
    expect(matches.size).toBe(2);
    expect(matches.get(document.getElementById("x")!)).toBe("rtl");
  });

  it("includes the root element itself when it matches", () => {
    document.body.innerHTML = `<div class="a">x</div>`;
    const root = document.querySelector(".a")!;
    const matches = matchSelectorRules(root, [{ selector: ".a", direction: "ltr" }]);
    expect(matches.get(root)).toBe("ltr");
  });

  it("first matching rule wins for an element", () => {
    document.body.innerHTML = `<div class="a">x</div>`;
    const matches = matchSelectorRules(document.body, [
      { selector: ".a", direction: "rtl" },
      { selector: "div", direction: "ltr" },
    ]);
    expect(matches.get(document.querySelector(".a")!)).toBe("rtl");
  });
});
