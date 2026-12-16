import { beforeEach, describe, expect, it } from "vitest";
import { buildElementReport } from "../../src/core/diagnostics/report-builder";
import { RestoreManager } from "../../src/core/restoration/restore-manager";

const OPTS = { overrideShare: 0.75, minStrongChars: 1 };

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("buildElementReport", () => {
  it("captures element identity, detection, and applied state", () => {
    document.body.innerHTML = `<p id="para" class="a b">API برای ارسال درخواست استفاده می‌شود.</p>`;
    const element = document.getElementById("para")!;
    new RestoreManager().apply(element, "rtl"); // sets dir + markers as the engine would

    const report = buildElementReport(element, "example.com", "https://example.com/x", OPTS);

    expect(report.tag).toBe("p");
    expect(report.id).toBe("para");
    expect(report.classes).toEqual(["a", "b"]);
    expect(report.host).toBe("example.com");
    expect(report.frameUrl).toBe("https://example.com/x");
    expect(report.directionDetected).toBe("rtl");
    expect(report.decided).toBe(true);
    expect(report.rtlCharacters).toBeGreaterThan(report.ltrCharacters);
    expect(report.appliedDirection).toBe("rtl");
    expect(report.originalDir).toBeNull(); // sentinel => had no original dir
    expect(report.processed).toBe(true);
    expect(report.ancestry).toContain("body");
    expect(report.attributes.id).toBe("para");
    expect(report.topFrame).toBe(true); // default
    expect(report.shadowHost).toBeNull(); // light DOM
  });

  it("records shadow and frame context", () => {
    document.body.innerHTML = `<div id="host"></div>`;
    const shadow = document.getElementById("host")!.attachShadow({ mode: "open" });
    shadow.innerHTML = `<p id="sp">متن فارسی داخل شدو دام و طولانی است</p>`;
    const report = buildElementReport(
      shadow.getElementById("sp")!,
      "example.com",
      "https://example.com/frame",
      OPTS,
      false, // inside an iframe
    );
    expect(report.topFrame).toBe(false);
    expect(report.shadowHost).toBe("div");
  });

  it("reports an unprocessed element with no markers", () => {
    document.body.innerHTML = `<p id="p">Plain english paragraph with enough words here.</p>`;
    const report = buildElementReport(
      document.getElementById("p")!,
      "example.com",
      "https://example.com/",
      OPTS,
    );
    expect(report.appliedDirection).toBeNull();
    expect(report.processed).toBe(false);
    expect(report.directionDetected).toBe("ltr");
  });
});
