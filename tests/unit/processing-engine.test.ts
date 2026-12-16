import { beforeEach, describe, expect, it } from "vitest";
import { buildStats } from "../../src/core/diagnostics/diagnostic-engine";
import { EventLogger } from "../../src/core/diagnostics/event-logger";
import { ProcessingEngine } from "../../src/core/engine/processing-engine";
import { RestoreManager } from "../../src/core/restoration/restore-manager";
import { DEFAULT_SETTINGS } from "../../src/shared/constants";
import type { DirectionOverride } from "../../src/shared/types";

function makeEngine(policy: DirectionOverride = "auto", excludedSelectors: string[] = []) {
  const logger = new EventLogger(DEFAULT_SETTINGS.diagnostics);
  const restore = new RestoreManager();
  const engine = new ProcessingEngine({
    config: {
      host: "test.local",
      directionPolicy: policy,
      overrideShare: 0.75,
      minStrongChars: 1,
      maxElementsPerBatch: 1000,
      excludedSelectors,
    },
    logger,
    restore,
  });
  return { engine, logger, restore };
}

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("ProcessingEngine", () => {
  it("sets rtl on a Persian block (even when it starts with English)", () => {
    document.body.innerHTML = `<p id="a">API برای ارسال درخواست استفاده می‌شود.</p>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    expect(document.getElementById("a")!.getAttribute("dir")).toBe("rtl");
  });

  it("does not add a redundant dir to English in an LTR page", () => {
    document.body.innerHTML = `<p id="b">The quick brown fox jumps over the lazy dog.</p>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    expect(document.getElementById("b")!.hasAttribute("dir")).toBe(false);
  });

  it("isolates an English block inside an RTL container as ltr", () => {
    document.body.innerHTML = `<div dir="rtl"><p id="c">Hello world, this is english text here</p></div>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    expect(document.getElementById("c")!.getAttribute("dir")).toBe("ltr");
  });

  it("forces code blocks LTR regardless of Persian comments", () => {
    document.body.innerHTML = `<pre id="d">// بررسی وضعیت کاربر\nconst userStatus = "فعال";</pre>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    expect(document.getElementById("d")!.getAttribute("dir")).toBe("ltr");
  });

  it("keeps list markers independent: li gets dir, ul does not", () => {
    document.body.innerHTML = `
      <ul id="list">
        <li id="e">نصب Node.js</li>
        <li id="f">Configure the API endpoint</li>
      </ul>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    expect(document.getElementById("e")!.getAttribute("dir")).toBe("rtl");
    expect(document.getElementById("f")!.hasAttribute("dir")).toBe(false); // english, already ltr
    expect(document.getElementById("list")!.hasAttribute("dir")).toBe(false); // layout untouched
  });

  it("does not reorder table columns or set dir on table/tr", () => {
    document.body.innerHTML = `
      <table id="t"><tbody><tr id="r">
        <td id="g">معماری پروژه</td>
        <td id="h">API Reference</td>
      </tr></tbody></table>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    expect(document.getElementById("g")!.getAttribute("dir")).toBe("rtl");
    expect(document.getElementById("t")!.hasAttribute("dir")).toBe(false);
    expect(document.getElementById("r")!.hasAttribute("dir")).toBe(false);
    const cells = Array.from(document.querySelectorAll("#r td")).map((c) => c.id);
    expect(cells).toEqual(["g", "h"]); // logical order preserved
  });

  it("skips protected editable elements and their subtree", () => {
    document.body.innerHTML = `<div contenteditable="true"><p id="p">متن قابل ویرایش است و طولانی</p></div>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    expect(document.getElementById("p")!.hasAttribute("dir")).toBe(false);
  });

  it("is reversible via the restore manager", () => {
    document.body.innerHTML = `<p id="a">این یک پاراگراف فارسی طولانی است.</p>`;
    const { engine, restore } = makeEngine();
    engine.processTree(document.body);
    expect(document.getElementById("a")!.getAttribute("dir")).toBe("rtl");
    restore.restoreAll(document.body);
    expect(document.getElementById("a")!.hasAttribute("dir")).toBe(false);
  });

  it("does not reprocess unchanged elements (no duplicate events)", () => {
    document.body.innerHTML = `<p id="a">این یک پاراگراف فارسی طولانی است.</p>`;
    const { engine, logger } = makeEngine();
    engine.processTree(document.body);
    const afterFirst = logger.getEvents().length;
    engine.processTree(document.body);
    expect(logger.getEvents().length).toBe(afterFirst);
  });

  it("skips elements matching an excluded selector (and ignores invalid ones)", () => {
    document.body.innerHTML = `
      <p id="a">این پاراگراف باید اصلاح شود و متن کافی دارد</p>
      <div class="no-fix"><p id="b">این پاراگراف نباید اصلاح شود چون مستثنا است</p></div>`;
    const { engine } = makeEngine("auto", [".no-fix", "::::invalid"]);
    engine.processTree(document.body);
    expect(document.getElementById("a")!.getAttribute("dir")).toBe("rtl");
    expect(document.getElementById("b")!.hasAttribute("dir")).toBe(false);
  });

  it("honours a forced-RTL direction policy", () => {
    document.body.innerHTML = `<p id="b">The quick brown fox jumps over the lazy dog.</p>`;
    const { engine } = makeEngine("rtl");
    engine.processTree(document.body);
    expect(document.getElementById("b")!.getAttribute("dir")).toBe("rtl");
  });

  it("produces summary stats", () => {
    document.body.innerHTML = `<p>سلام دنیا این یک آزمایش است</p><p>Hello world here</p>`;
    const { engine, logger } = makeEngine();
    engine.processTree(document.body);
    const stats = buildStats(logger.getEvents());
    expect(stats.processed).toBeGreaterThan(0);
    expect(stats.fixed).toBeGreaterThanOrEqual(1);
  });
});
