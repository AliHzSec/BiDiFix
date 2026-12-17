import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

  it("resets the debounce on further mutations (trailing edge)", async () => {
    vi.useFakeTimers();
    try {
      const batches: Node[][] = [];
      const mm = new MutationManager((roots) => batches.push(roots), { debounceMs: 10 });
      mm.observe(document.body);

      document.body.appendChild(document.createElement("div"));
      await vi.advanceTimersByTimeAsync(0); // observer fires, flush due at t=10
      await vi.advanceTimersByTimeAsync(9); // t=9: nothing yet
      document.body.appendChild(document.createElement("p"));
      await vi.advanceTimersByTimeAsync(0); // observer fires, flush re-armed at t=19
      await vi.advanceTimersByTimeAsync(9); // t=18: a leading-edge debounce would have flushed at 10
      expect(batches).toHaveLength(0);

      await vi.advanceTimersByTimeAsync(1); // t=19
      expect(batches).toHaveLength(1);
      mm.disconnect();
    } finally {
      vi.useRealTimers();
    }
  });

  it("forces a flush after maxWait even under continuous mutations", async () => {
    vi.useFakeTimers();
    try {
      const batches: Node[][] = [];
      const mm = new MutationManager((roots) => batches.push(roots), { debounceMs: 10 });
      mm.observe(document.body);

      // A page that mutates every 5ms (half the debounce) must still see
      // batches; without a maxWait cap a trailing debounce could starve.
      for (let i = 0; i < 20; i++) {
        document.body.appendChild(document.createElement("span"));
        await vi.advanceTimersByTimeAsync(5);
      }
      expect(batches.length).toBeGreaterThan(0);
      mm.disconnect();
    } finally {
      vi.useRealTimers();
    }
  });
});
