import { describe, expect, it } from "vitest";

import { scanElements } from "../../src/core/dom/dom-scanner";

describe("scanElements", () => {
  it("yields candidates in pre-order (container before its items)", () => {
    document.body.innerHTML = `<ul><li>one</li><li>two</li></ul><pre>code</pre>`;
    const kinds = [...scanElements(document.body)].map((c) => `${c.element.tagName}:${c.kind}`);
    expect(kinds).toEqual(["UL:list", "LI:block", "LI:block", "PRE:code"]);
  });

  it("prunes skipped subtrees and respects shouldSkip", () => {
    document.body.innerHTML = `<p id="keep">a</p><div id="drop"><p>x</p></div><script>1</script>`;
    const kinds = [...scanElements(document.body, { shouldSkip: (el) => el.id === "drop" })].map(
      (c) => c.element.id || c.element.tagName,
    );
    // #drop (and its child) pruned by shouldSkip; <script> pruned as skip.
    expect(kinds).toEqual(["keep"]);
  });

  it("skips shadow roots when includeShadow is false", () => {
    document.body.innerHTML = `<div id="host"></div>`;
    const shadow = document.getElementById("host")!.attachShadow({ mode: "open" });
    shadow.innerHTML = `<p>inside</p>`;
    const withShadow = [...scanElements(document.body, { includeShadow: true })];
    const without = [...scanElements(document.body, { includeShadow: false })];
    expect(withShadow.some((c) => c.element.tagName === "P")).toBe(true);
    expect(without.some((c) => c.element.tagName === "P")).toBe(false);
  });

  it("is lazy — pulling one candidate does not require walking the whole tree", () => {
    document.body.innerHTML = Array.from({ length: 50 }, (_, i) => `<p>item ${i}</p>`).join("");
    const gen = scanElements(document.body);
    const first = gen.next();
    expect(first.done).toBe(false);
    expect(first.value!.element.tagName).toBe("P");
    // The generator is resumable and has not been exhausted by the single pull.
    expect(gen.next().done).toBe(false);
  });
});
