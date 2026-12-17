import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildStats } from "../../src/core/diagnostics/diagnostic-engine";
import { EventLogger } from "../../src/core/diagnostics/event-logger";
import { ProcessingEngine } from "../../src/core/engine/processing-engine";
import { RestoreManager } from "../../src/core/restoration/restore-manager";
import { DEFAULT_SETTINGS } from "../../src/shared/constants";
import type { DirectionOverride, SelectorRule } from "../../src/shared/types";

interface EngineOverrides {
  excludedSelectors?: string[];
  selectorRules?: SelectorRule[];
  resolveLists?: boolean;
  resolveTables?: boolean;
  includeShadowDom?: boolean;
}

function makeEngine(policy: DirectionOverride = "auto", overrides: EngineOverrides = {}) {
  // Diagnostics default to off now; these tests assert on logged events, so
  // enable them explicitly.
  const logger = new EventLogger({ ...DEFAULT_SETTINGS.diagnostics, enabled: true });
  const restore = new RestoreManager();
  const engine = new ProcessingEngine({
    config: {
      host: "test.local",
      directionPolicy: policy,
      overrideShare: 0.75,
      minStrongChars: 1,
      maxElementsPerBatch: 1000,
      excludedSelectors: overrides.excludedSelectors ?? [],
      selectorRules: overrides.selectorRules ?? [],
      resolveLists: overrides.resolveLists ?? true,
      resolveTables: overrides.resolveTables ?? true,
      includeShadowDom: overrides.includeShadowDom ?? true,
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

  it("resolves a Persian-dominant list on the container, governing its items", () => {
    document.body.innerHTML = `
      <ul id="list">
        <li id="e">نصب و راه‌اندازی پروژه</li>
        <li id="f">پیکربندی سرویس مانیتورینگ</li>
        <li id="g">Install Node.js</li>
      </ul>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    // The list direction is set once, so every marker sits on the same side...
    expect(document.getElementById("list")!.getAttribute("dir")).toBe("rtl");
    // ...and individual items are NOT given their own dir (no split markers).
    expect(document.getElementById("e")!.hasAttribute("dir")).toBe(false);
    expect(document.getElementById("f")!.hasAttribute("dir")).toBe(false);
    expect(document.getElementById("g")!.hasAttribute("dir")).toBe(false);
  });

  it("leaves an English-dominant list at the default direction", () => {
    document.body.innerHTML = `
      <ul id="list">
        <li id="e">Install the application</li>
        <li id="f">Configure the main endpoint</li>
        <li id="g">نصب فارسی</li>
      </ul>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    expect(document.getElementById("list")!.hasAttribute("dir")).toBe(false);
    expect(document.getElementById("g")!.hasAttribute("dir")).toBe(false);
  });

  it("gives a nested list its own independent direction", () => {
    document.body.innerHTML = `
      <ul id="outer">
        <li id="o1">تنظیمات اصلی پروژه فارسی</li>
        <li>
          <ul id="inner">
            <li id="i1">Browser configuration options</li>
            <li id="i2">Direction detection settings</li>
          </ul>
        </li>
      </ul>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    expect(document.getElementById("outer")!.getAttribute("dir")).toBe("rtl");
    // The nested English list sits inside an RTL list, so it is explicitly set
    // to ltr to override the inherited rtl — an independent context.
    expect(document.getElementById("inner")!.getAttribute("dir")).toBe("ltr");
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
    // Balanced bilingual table: columns are not reversed by one Persian cell.
    expect(document.getElementById("t")!.hasAttribute("dir")).toBe(false);
    expect(document.getElementById("r")!.hasAttribute("dir")).toBe(false);
    const cells = Array.from(document.querySelectorAll("#r td")).map((c) => c.id);
    expect(cells).toEqual(["g", "h"]); // logical order preserved
  });

  it("resolves a Persian-dominant table's column direction without touching cells' order", () => {
    document.body.innerHTML = `
      <table id="t"><tbody>
        <tr><td id="c1">بخش معماری</td><td id="c2">توضیحات کامل</td></tr>
        <tr><td id="c3">تشخیص جهت متن</td><td id="c4">Core</td></tr>
      </tbody></table>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    expect(document.getElementById("t")!.getAttribute("dir")).toBe("rtl");
    const cells = Array.from(document.querySelectorAll("#t td")).map((c) => c.id);
    expect(cells).toEqual(["c1", "c2", "c3", "c4"]); // DOM order never changes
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

  it("sets dir=auto on a contenteditable host but never descends into its subtree", () => {
    document.body.innerHTML = `<div id="ce" contenteditable="true"><p id="p">متن قابل ویرایش است و طولانی</p></div>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    // Host gets dir="auto" so the browser picks direction from live content...
    expect(document.getElementById("ce")!.getAttribute("dir")).toBe("auto");
    // ...but we never touch anything inside the editor (caret/selection safety).
    expect(document.getElementById("p")!.hasAttribute("dir")).toBe(false);
  });

  it("sets dir=auto on a text input and textarea, and reverts cleanly", () => {
    document.body.innerHTML = `<input id="t" type="text"><textarea id="ta"></textarea>`;
    const { engine, restore } = makeEngine();
    engine.processTree(document.body);
    expect(document.getElementById("t")!.getAttribute("dir")).toBe("auto");
    expect(document.getElementById("ta")!.getAttribute("dir")).toBe("auto");

    restore.restoreAll(document.body);
    expect(document.getElementById("t")!.hasAttribute("dir")).toBe(false);
    expect(document.getElementById("ta")!.hasAttribute("dir")).toBe(false);
  });

  it("leaves non-text inputs and author-set field directions alone", () => {
    document.body.innerHTML =
      `<input id="cb" type="checkbox"><input id="dt" type="date">` +
      `<input id="auth" type="text" dir="rtl">`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    expect(document.getElementById("cb")!.hasAttribute("dir")).toBe(false);
    expect(document.getElementById("dt")!.hasAttribute("dir")).toBe(false);
    expect(document.getElementById("auth")!.getAttribute("dir")).toBe("rtl"); // author's value kept
    expect(document.getElementById("auth")!.hasAttribute("data-bidifix-applied")).toBe(false);
  });

  it("detects a button's static label like any other block", () => {
    document.body.innerHTML = `<button id="b">ارسال درخواست برای پردازش داده‌ها</button>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    expect(document.getElementById("b")!.getAttribute("dir")).toBe("rtl");
  });

  it("applies a forced policy to form fields over dir=auto", () => {
    document.body.innerHTML = `<input id="t" type="text">`;
    const { engine } = makeEngine("rtl");
    engine.processTree(document.body);
    expect(document.getElementById("t")!.getAttribute("dir")).toBe("rtl");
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

  it("does not re-apply dir on a re-scan of unchanged content", () => {
    document.body.innerHTML = `<p id="a">این یک پاراگراف فارسی طولانی است.</p>`;
    const { engine, restore } = makeEngine();
    const applySpy = vi.spyOn(restore, "apply");
    engine.processTree(document.body);
    expect(applySpy).toHaveBeenCalledTimes(1);
    engine.processTree(document.body);
    engine.processTree(document.body);
    expect(applySpy).toHaveBeenCalledTimes(1); // stable content, no re-apply
  });

  it("updates dir when the element's text changes", () => {
    document.body.innerHTML = `<p id="a">این یک پاراگراف فارسی طولانی است.</p>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    const p = document.getElementById("a")!;
    expect(p.getAttribute("dir")).toBe("rtl");
    p.textContent = "This is now a completely english paragraph.";
    engine.processTree(document.body);
    expect(p.getAttribute("dir")).toBe("ltr");
  });

  it("keeps dir when only neutral characters are added (no re-apply)", () => {
    document.body.innerHTML = `<p id="a">این یک پاراگراف فارسی طولانی است.</p>`;
    const { engine, restore } = makeEngine();
    const applySpy = vi.spyOn(restore, "apply");
    engine.processTree(document.body);
    const p = document.getElementById("a")!;
    p.textContent = `${p.textContent}!!!`;
    engine.processTree(document.body);
    expect(applySpy).toHaveBeenCalledTimes(1); // decision unchanged
    expect(p.getAttribute("dir")).toBe("rtl");
  });

  it("notices a site-side dir change even when content is unchanged", () => {
    document.body.innerHTML = `<p id="a">این یک پاراگراف فارسی طولانی است</p>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    const p = document.getElementById("a")!;
    p.setAttribute("dir", "ltr"); // site overrides; attributes are not observed
    engine.processTree(document.body);
    expect(p.getAttribute("dir")).toBe("ltr"); // site's value preserved
    expect(p.hasAttribute("data-bidifix-applied")).toBe(false); // we yielded
  });

  it("re-resolves a list when its item texts change", () => {
    document.body.innerHTML = `
      <ul id="l">
        <li>نصب و راه‌اندازی پروژه</li>
        <li>پیکربندی سرویس مانیتورینگ</li>
      </ul>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    expect(document.getElementById("l")!.getAttribute("dir")).toBe("rtl");
    for (const li of Array.from(document.querySelectorAll("#l li"))) {
      li.textContent = "Install and configure the service";
    }
    engine.processTree(document.body);
    expect(document.getElementById("l")!.getAttribute("dir")).toBe("ltr");
  });

  it("yields slices early when the time budget runs out", () => {
    const n = 10;
    document.body.innerHTML = Array.from(
      { length: n },
      (_, i) => `<p id="p${i}">این یک پاراگراف فارسی شماره ${i} است</p>`,
    ).join("");
    const { engine } = makeEngine();

    let calls = 0;
    const slices = [
      ...engine.processInChunks(document.body, {
        chunkSize: n, // count bound alone would not slice
        shouldYield: () => (calls += 1) % 3 === 0,
      }),
    ];

    expect(slices).toEqual([3, 3, 3, 1]); // time bound trips first
    for (let i = 0; i < n; i++) {
      expect(document.getElementById(`p${i}`)!.getAttribute("dir")).toBe("rtl");
    }
  });

  it("skips elements matching an excluded selector (and ignores invalid ones)", () => {
    document.body.innerHTML = `
      <p id="a">این پاراگراف باید اصلاح شود و متن کافی دارد</p>
      <div class="no-fix"><p id="b">این پاراگراف نباید اصلاح شود چون مستثنا است</p></div>`;
    const { engine } = makeEngine("auto", { excludedSelectors: [".no-fix", "::::invalid"] });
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

  it("processes elements inside an open shadow root", () => {
    document.body.innerHTML = `<div id="host"></div>`;
    const shadow = document.getElementById("host")!.attachShadow({ mode: "open" });
    shadow.innerHTML = `<p id="sp">این متن داخل شدو دام فارسی و طولانی است</p>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    expect(shadow.querySelector("p")!.getAttribute("dir")).toBe("rtl");
  });

  it("yields when the site overrides a dir we applied, and never fights back", () => {
    document.body.innerHTML = `<p id="a">این یک پاراگراف فارسی طولانی است</p>`;
    const { engine } = makeEngine();
    engine.processTree(document.body);
    const p = document.getElementById("a")!;
    expect(p.getAttribute("dir")).toBe("rtl");

    // The site changes the direction after us, then the content changes (which
    // would otherwise trigger a re-apply).
    p.setAttribute("dir", "ltr");
    p.textContent = "این یک پاراگراف فارسی کاملا متفاوت و جدید است";
    engine.processTree(document.body);

    expect(p.getAttribute("dir")).toBe("ltr"); // site's value preserved
    expect(p.hasAttribute("data-bidifix-applied")).toBe(false); // we relinquished
  });

  it("processInChunks processes everything in bounded slices (no silent drop)", () => {
    const n = 7;
    document.body.innerHTML = Array.from(
      { length: n },
      (_, i) => `<p id="p${i}">این یک پاراگراف فارسی شماره ${i} است</p>`,
    ).join("");
    const { engine } = makeEngine();

    const slices = [...engine.processInChunks(document.body, 3)];

    expect(slices).toEqual([3, 3, 1]); // sliced, and sums to all 7
    for (let i = 0; i < n; i++) {
      expect(document.getElementById(`p${i}`)!.getAttribute("dir")).toBe("rtl");
    }
  });

  it("processTree processes the whole page regardless of slice size", () => {
    const n = 12;
    document.body.innerHTML = Array.from(
      { length: n },
      (_, i) => `<p id="q${i}">این یک پاراگراف فارسی طولانی شماره ${i} است</p>`,
    ).join("");
    const { engine } = makeEngine();
    engine.processTree(document.body);
    for (let i = 0; i < n; i++) {
      expect(document.getElementById(`q${i}`)!.getAttribute("dir")).toBe("rtl");
    }
  });

  it("forces direction from a custom selector rule, overriding detection", () => {
    // English content that detection would leave LTR; the rule forces rtl.
    document.body.innerHTML = `<div class="article">Hello world this is english text here</div>`;
    const { engine } = makeEngine("auto", {
      selectorRules: [{ selector: ".article", direction: "rtl" }],
    });
    engine.processTree(document.body);
    const el = document.getElementById("article") ?? document.querySelector(".article")!;
    expect(el.getAttribute("dir")).toBe("rtl");
    expect(el.getAttribute("data-bidifix-applied")).toBe("rtl");
  });

  it("ignores a custom selector rule on an excluded element", () => {
    document.body.innerHTML = `<div class="article">Hello world this is english text here</div>`;
    const { engine } = makeEngine("auto", {
      excludedSelectors: [".article"],
      selectorRules: [{ selector: ".article", direction: "rtl" }],
    });
    engine.processTree(document.body);
    expect(document.querySelector(".article")!.hasAttribute("dir")).toBe(false);
  });

  it("treats list items as independent blocks when list resolution is off", () => {
    document.body.innerHTML = `<ul><li id="x">این یک مورد فارسی طولانی است</li></ul>`;
    const { engine } = makeEngine("auto", { resolveLists: false });
    engine.processTree(document.body);
    // The <li> is detected on its own rather than governed by the <ul>.
    expect(document.getElementById("x")!.getAttribute("dir")).toBe("rtl");
    expect(document.querySelector("ul")!.hasAttribute("dir")).toBe(false);
  });

  it("does not descend into shadow roots when shadow DOM is disabled", () => {
    document.body.innerHTML = `<div id="host"></div>`;
    const shadow = document.getElementById("host")!.attachShadow({ mode: "open" });
    shadow.innerHTML = `<p id="sp">این متن فارسی داخل شدو دام طولانی است</p>`;
    const { engine } = makeEngine("auto", { includeShadowDom: false });
    engine.processTree(document.body);
    expect(shadow.querySelector("p")!.hasAttribute("dir")).toBe(false);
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
