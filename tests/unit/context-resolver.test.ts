import { describe, expect, it } from "vitest";
import {
  CONTAINER_DIRECTION_THRESHOLD,
  resolveContainerDirection,
} from "../../src/core/detection/context-resolver";

const OPTS = { minStrongChars: 1, overrideShare: 0.75, threshold: CONTAINER_DIRECTION_THRESHOLD };

describe("resolveContainerDirection", () => {
  it("resolves a Persian-dominant list to rtl", () => {
    const r = resolveContainerDirection(
      [
        "نصب Node.js",
        "Configure the API endpoint",
        "استفاده از MutationObserver",
        "اجرای npm install",
      ],
      OPTS,
    );
    expect(r.decided).toBe(true);
    expect(r.direction).toBe("rtl");
  });

  it("resolves an English-dominant list to ltr", () => {
    const r = resolveContainerDirection(
      ["Install the application", "Configure the endpoint", "نصب فارسی"],
      OPTS,
    );
    expect(r.decided).toBe(true);
    expect(r.direction).toBe("ltr");
  });

  it("leaves a roughly balanced bilingual container undecided", () => {
    const r = resolveContainerDirection(["سلام دنیا", "hello world"], OPTS);
    expect(r.decided).toBe(false);
    expect(r.direction).toBe("neutral");
  });

  it("is undecided when there are no strong characters", () => {
    const r = resolveContainerDirection(["123", "456 / 789", "::"], OPTS);
    expect(r.decided).toBe(false);
  });

  it("counts items, not character volume", () => {
    // A long English item contributes far more letters, yet three Persian items
    // outvote it — exactly the spec list case (نصب Node.js, etc.).
    const r = resolveContainerDirection(
      ["Install Node.js and configure the whole thing here now", "نصب", "راه‌اندازی", "پیکربندی"],
      OPTS,
    );
    expect(r.decided).toBe(true);
    expect(r.direction).toBe("rtl");
    expect(r.rtlItems).toBe(3);
    expect(r.ltrItems).toBe(1);
  });
});
