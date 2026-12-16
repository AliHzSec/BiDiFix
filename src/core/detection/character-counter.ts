import { classifyChar, type CharCategory } from "./unicode-ranges";

export interface CharCounts {
  strongLtr: number;
  strongRtl: number;
  europeanNumber: number;
  arabicNumber: number;
  whitespace: number;
  punctuation: number;
  combiningMark: number;
  formatting: number;
  neutral: number;
  /** Total number of code points examined. */
  total: number;
}

function emptyCounts(): CharCounts {
  return {
    strongLtr: 0,
    strongRtl: 0,
    europeanNumber: 0,
    arabicNumber: 0,
    whitespace: 0,
    punctuation: 0,
    combiningMark: 0,
    formatting: 0,
    neutral: 0,
    total: 0,
  };
}

const CATEGORY_FIELD: Record<CharCategory, keyof Omit<CharCounts, "total">> = {
  "strong-ltr": "strongLtr",
  "strong-rtl": "strongRtl",
  "european-number": "europeanNumber",
  "arabic-number": "arabicNumber",
  whitespace: "whitespace",
  punctuation: "punctuation",
  "combining-mark": "combiningMark",
  formatting: "formatting",
  neutral: "neutral",
};

/**
 * Count characters by category. Iterates by code point (via the string
 * iterator) so surrogate pairs — emoji, astral-plane letters — are handled as
 * single units rather than two halves.
 */
export function countCharacters(text: string): CharCounts {
  const counts = emptyCounts();
  for (const ch of text) {
    counts.total += 1;
    counts[CATEGORY_FIELD[classifyChar(ch)]] += 1;
  }
  return counts;
}
