import { describe, expect, it } from "vitest";
import { detectDirection } from "../../src/core/detection/direction-detector";

const OPTS = { overrideShare: 0.75, minStrongChars: 1 };
const detect = (text: string) => detectDirection(text, OPTS);

describe("detectDirection", () => {
  it("1. Persian paragraph starting with an English word -> rtl", () => {
    const r = detect("API برای ارسال درخواست استفاده می‌شود.");
    expect(r.direction).toBe("rtl");
    expect(r.decided).toBe(true);
  });

  it("starting with an English word, Persian body -> rtl", () => {
    expect(detect("Browser باید این مقدار را دریافت کند.").direction).toBe("rtl");
  });

  it("2. English paragraph starting with a Persian word -> ltr", () => {
    const r = detect("سلام this is a mostly english sentence with many words");
    expect(r.direction).toBe("ltr");
    expect(r.decided).toBe(true);
  });

  it("3./4. numbers and punctuation do not flip a Persian sentence", () => {
    const r = detect("نسخه 2.5 در تاریخ 2026-12-16 منتشر شد.");
    expect(r.direction).toBe("rtl");
    expect(r.decided).toBe(true);
  });

  it("number-only / technical values have no base direction", () => {
    expect(detect("2026-12-16").decided).toBe(false);
    expect(detect("2026-12-16").reason).toBe("no-strong-directional");
    expect(detect("127.0.0.1:8080").decided).toBe(false);
    expect(detect("75%").decided).toBe(false);
  });

  it("5. a bare URL is LTR", () => {
    const r = detect("https://example.com/api?user=ali&id=10");
    expect(r.direction).toBe("ltr");
    expect(r.decided).toBe(true);
  });

  it("pure English prose -> ltr", () => {
    expect(detect("The quick brown fox jumps over the lazy dog.").direction).toBe("ltr");
  });

  it("a near-tie is rejected as low confidence", () => {
    const r = detect("ab با"); // 2 strong LTR vs 2 strong RTL
    expect(r.decided).toBe(false);
    expect(r.reason).toBe("low-confidence");
    expect(r.confidence).toBeCloseTo(0.5, 5);
  });

  it("respects minStrongChars", () => {
    const r = detectDirection("x", { overrideShare: 0.75, minStrongChars: 3 });
    expect(r.decided).toBe(false);
    expect(r.reason).toBe("insufficient-signal");
  });

  it("the leading character decides short mixed items (spec list example)", () => {
    // Persian-intent items whose embedded technical term has more Latin letters.
    expect(detect("نصب Node.js").direction).toBe("rtl");
    expect(detect("استفاده از MutationObserver").direction).toBe("rtl");
    expect(detect("اجرای npm install").direction).toBe("rtl");
    expect(detect("Configure the API endpoint").direction).toBe("ltr");
  });
});
