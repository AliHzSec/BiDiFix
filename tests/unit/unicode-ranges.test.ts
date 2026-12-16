import { describe, expect, it } from "vitest";
import { classifyChar, isStrong } from "../../src/core/detection/unicode-ranges";

describe("classifyChar", () => {
  it("classifies strong LTR letters", () => {
    expect(classifyChar("A")).toBe("strong-ltr");
    expect(classifyChar("z")).toBe("strong-ltr");
    expect(classifyChar("中")).toBe("strong-ltr"); // CJK renders LTR
    expect(classifyChar("Я")).toBe("strong-ltr"); // Cyrillic
  });

  it("classifies strong RTL letters across scripts", () => {
    expect(classifyChar("ا")).toBe("strong-rtl"); // Arabic alef
    expect(classifyChar("ب")).toBe("strong-rtl"); // used by Persian
    expect(classifyChar("گ")).toBe("strong-rtl"); // Persian gaf
    expect(classifyChar("א")).toBe("strong-rtl"); // Hebrew alef
  });

  it("separates digit systems by their Unicode bidi class", () => {
    expect(classifyChar("5")).toBe("european-number"); // ASCII, EN
    expect(classifyChar("٥")).toBe("arabic-number"); // U+0665, AN
    expect(classifyChar("۵")).toBe("european-number"); // U+06F5 Persian, EN
  });

  it("does not treat RTL punctuation/digits as strong", () => {
    expect(classifyChar("،")).toBe("punctuation"); // Arabic comma
    expect(classifyChar("؟")).toBe("punctuation"); // Arabic question mark
    expect(isStrong(classifyChar("٥"))).toBe(false);
  });

  it("classifies neutrals, whitespace, punctuation and formatting", () => {
    expect(classifyChar(" ")).toBe("whitespace");
    expect(classifyChar(".")).toBe("punctuation");
    expect(classifyChar("(")).toBe("punctuation");
    expect(classifyChar("/")).toBe("punctuation");
    expect(classifyChar("‏")).toBe("formatting"); // RLM
    expect(classifyChar("‌")).toBe("formatting"); // ZWNJ
    expect(classifyChar("😀")).toBe("neutral");
    expect(classifyChar("%")).toBe("punctuation"); // U+0025 has gc=Po
  });
});
