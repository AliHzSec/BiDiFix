import { beforeEach, describe, expect, it } from "vitest";

import { detectDirection } from "../../src/core/detection/direction-detector";
import { ProcessingEngine } from "../../src/core/engine/processing-engine";
import { EventLogger } from "../../src/core/diagnostics/event-logger";
import { RestoreManager } from "../../src/core/restoration/restore-manager";
import { DEFAULT_SETTINGS } from "../../src/shared/constants";
import {
  NUMBER_CASES,
  PUNCTUATION_CASES,
  SPEC_PARAGRAPHS,
  TECHNICAL_TOKENS,
} from "../fixtures/spec-examples";

const OPTS = { overrideShare: 0.75, minStrongChars: 1 };

function engineFor() {
  const restore = new RestoreManager();
  const engine = new ProcessingEngine({
    config: {
      host: "test.local",
      directionPolicy: "auto",
      overrideShare: 0.75,
      minStrongChars: 1,
      maxElementsPerBatch: 1000,
      excludedSelectors: [],
      selectorRules: [],
      resolveLists: true,
      resolveTables: true,
      includeShadowDom: true,
    },
    logger: new EventLogger(DEFAULT_SETTINGS.diagnostics),
    restore,
  });
  return { engine, restore };
}

beforeEach(() => {
  document.body.innerHTML = "";
});

// §26 prose examples + §5/§6/§7/§14 mandated inputs, detector level.
describe("spec detection fixtures", () => {
  it.each(SPEC_PARAGRAPHS)("§26 $id ($note) -> $expected", ({ text, expected }) => {
    expect(detectDirection(text, OPTS).direction).toBe(expected);
  });

  it.each(PUNCTUATION_CASES)("§5 punctuation $id ($note) -> $expected", ({ text, expected }) => {
    expect(detectDirection(text, OPTS).direction).toBe(expected);
  });

  it.each(NUMBER_CASES)("§6 numbers $id ($note) -> $expected", ({ text, expected }) => {
    const r = detectDirection(text, OPTS);
    expect(r.direction).toBe(expected);
    // Bare numeric/technical values carry no base direction, so are left alone.
    if (expected === "neutral") expect(r.decided).toBe(false);
  });

  it.each(TECHNICAL_TOKENS)("§7/§14 token $id ($note) -> $expected", ({ text, expected }) => {
    expect(detectDirection(text, OPTS).direction).toBe(expected);
  });
});

// §25 regression scenarios with explicit expected behaviour.
describe("spec regression scenarios", () => {
  it("1. Persian paragraph starting with an English word -> rtl", () => {
    expect(detectDirection("API برای ارسال درخواست استفاده می‌شود.", OPTS).direction).toBe("rtl");
  });

  it("2. English paragraph starting with a Persian word -> ltr", () => {
    expect(
      detectDirection("سلام this is a fairly long english sentence here", OPTS).direction,
    ).toBe("ltr");
  });

  it("3. a sentence beginning with a number keeps its Persian direction", () => {
    expect(detectDirection("2026 سال انتشار این نسخه است.", OPTS).direction).toBe("rtl");
  });

  it("5. a URL inside a Persian paragraph does not flip it and is left intact", () => {
    document.body.innerHTML = `<p id="p">برای اطلاعات بیشتر به https://example.com/api مراجعه کنید.</p>`;
    engineFor().engine.processTree(document.body);
    const p = document.getElementById("p")!;
    expect(p.getAttribute("dir")).toBe("rtl");
    expect(p.textContent).toContain("https://example.com/api"); // URL unchanged
  });

  it("6. inline code inside Persian text is isolated LTR without flipping the block", () => {
    document.body.innerHTML = `<p id="p">برای انتخاب عنصر از <code id="c">document.querySelector()</code> استفاده کنید.</p>`;
    engineFor().engine.processTree(document.body);
    expect(document.getElementById("p")!.getAttribute("dir")).toBe("rtl");
    expect(document.getElementById("c")!.getAttribute("dir")).toBe("ltr");
  });

  it("7. a code block with Persian comments stays LTR", () => {
    document.body.innerHTML = `<pre id="code"># بررسی وضعیت کاربر\nuser_status = "فعال"</pre>`;
    engineFor().engine.processTree(document.body);
    expect(document.getElementById("code")!.getAttribute("dir")).toBe("ltr");
  });

  it("8. a mixed-content list resolves to rtl on the container", () => {
    document.body.innerHTML = `<ul id="l"><li>نصب Node.js</li><li>Configure the API endpoint</li><li>استفاده از MutationObserver</li><li>اجرای npm install</li></ul>`;
    engineFor().engine.processTree(document.body);
    expect(document.getElementById("l")!.getAttribute("dir")).toBe("rtl");
  });

  it("9. a nested English list keeps its own direction inside an RTL list", () => {
    document.body.innerHTML = `<ul id="outer"><li>تنظیمات اصلی<ul id="inner"><li>Browser Configuration</li><li>API Direction Detection</li></ul></li></ul>`;
    engineFor().engine.processTree(document.body);
    expect(document.getElementById("outer")!.getAttribute("dir")).toBe("rtl");
    expect(document.getElementById("inner")!.getAttribute("dir")).toBe("ltr");
  });

  it("10. a table with a mixed cell does not reorder its columns", () => {
    document.body.innerHTML = `<table id="t"><tr><th>بخش</th><th>توضیحات</th></tr><tr><td id="cell">Core مستقل از Browser</td><td>MutationObserver</td></tr></table>`;
    engineFor().engine.processTree(document.body);
    const headers = Array.from(document.querySelectorAll("#t th")).map((e) => e.textContent);
    expect(headers).toEqual(["بخش", "توضیحات"]); // logical order preserved
    expect(document.getElementById("cell")!.textContent).toBe("Core مستقل از Browser"); // unchanged
  });

  it("11. a mixed-language input gets dir=auto and its value is untouched", () => {
    document.body.innerHTML = `<input id="i" type="text" value="سلام API world" />`;
    engineFor().engine.processTree(document.body);
    const input = document.getElementById("i") as HTMLInputElement;
    expect(input.getAttribute("dir")).toBe("auto");
    expect(input.value).toBe("سلام API world");
  });

  it("15. an element with a pre-set dir the site later changes is not fought", () => {
    document.body.innerHTML = `<p id="p">این یک پاراگراف فارسی طولانی است</p>`;
    const { engine } = engineFor();
    engine.processTree(document.body);
    const p = document.getElementById("p")!;
    expect(p.getAttribute("dir")).toBe("rtl");
    p.setAttribute("dir", "ltr"); // site overrides
    p.textContent = "این یک متن فارسی کاملا متفاوت و جدید است";
    engine.processTree(document.body);
    expect(p.getAttribute("dir")).toBe("ltr"); // left as the site set it
  });

  it("16. changes are fully reversible via restore", () => {
    document.body.innerHTML = `<p id="p">این یک پاراگراف فارسی طولانی است</p>`;
    const { engine, restore } = engineFor();
    engine.processTree(document.body);
    expect(document.getElementById("p")!.getAttribute("dir")).toBe("rtl");
    restore.restoreAll(document.body);
    expect(document.getElementById("p")!.hasAttribute("dir")).toBe(false);
  });
});
