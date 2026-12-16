import { describe, expect, it } from "vitest";

import { collectOpenShadowRoots } from "../../src/core/dom/shadow-dom";

describe("collectOpenShadowRoots", () => {
  it("collects open shadow roots, including nested ones", () => {
    document.body.innerHTML = `<div id="outer"></div>`;
    const outer = document.getElementById("outer")!;
    const outerRoot = outer.attachShadow({ mode: "open" });
    outerRoot.innerHTML = `<section id="inner"></section>`;
    const innerRoot = outerRoot.getElementById("inner")!.attachShadow({ mode: "open" });

    const roots = collectOpenShadowRoots(document.body);

    expect(roots).toContain(outerRoot);
    expect(roots).toContain(innerRoot);
    expect(roots).toHaveLength(2);
  });

  it("ignores closed shadow roots (unreachable from content scripts)", () => {
    document.body.innerHTML = `<div id="host"></div>`;
    document.getElementById("host")!.attachShadow({ mode: "closed" });

    expect(collectOpenShadowRoots(document.body)).toHaveLength(0);
  });

  it("returns an empty array when there are no shadow roots", () => {
    document.body.innerHTML = `<p>plain tree</p>`;
    expect(collectOpenShadowRoots(document.body)).toEqual([]);
  });
});
