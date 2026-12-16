import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MutationManager, dedupeRoots } from "../../src/core/dom/mutation-manager";

describe("dedupeRoots", () => {
  beforeEach(() => {
    document.body.innerHTML = `<div id="outer"><p id="inner">x</p></div><aside id="sibling">y</aside>`;
  });

  it("drops a node contained by another node in the set", () => {
    const outer = document.getElementById("outer")!;
    const inner = document.getElementById("inner")!;
    const result = dedupeRoots(new Set<Node>([outer, inner]));
    expect(result).toEqual([outer]); // inner is redundant under outer
  });

  it("keeps independent siblings", () => {
    const outer = document.getElementById("outer")!;
    const sibling = document.getElementById("sibling")!;
    const result = dedupeRoots(new Set<Node>([outer, sibling]));
    expect(result).toHaveLength(2);
    expect(result).toContain(outer);
    expect(result).toContain(sibling);
  });
});

describe("MutationManager", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("coalesces several synchronous mutations into one deduped batch", async () => {
    const batches: Node[][] = [];
    const mm = new MutationManager((roots) => batches.push(roots), { debounceMs: 10 });
    mm.observe(document.body);

    // Insert a container, then a child into it, in the same task. Both the
    // container and the child are reported as added nodes.
    const container = document.createElement("div");
    document.body.appendChild(container);
    const child = document.createElement("p");
    container.appendChild(child);

    await new Promise((resolve) => setTimeout(resolve, 40));

    expect(batches).toHaveLength(1); // debounced into a single batch
    expect(batches[0]).toContain(container);
    expect(batches[0]).not.toContain(child); // redundant under the container
    mm.disconnect();
  });
});
