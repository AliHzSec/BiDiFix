/**
 * Classification of Unicode code points into the categories that matter for
 * base-direction detection.
 *
 * This is intentionally NOT a full implementation of the Unicode Bidirectional
 * Algorithm (UAX #9) — the browser already runs that when it renders text. Our
 * only job is to determine the *dominant base direction* of a run of text so we
 * can set the correct `dir`, then let the browser's BiDi engine handle the
 * per-character reordering.
 *
 * Strong/weak terminology follows UAX #9:
 *   - Strong: L (left-to-right), R/AL (right-to-left) letters drive direction.
 *   - Weak: numbers follow the surrounding context and must NOT be weighted the
 *     same as strong characters (BiDiFix spec §4.2).
 *   - Neutral: punctuation, symbols, whitespace take on surrounding direction.
 *
 * Script detection uses ECMAScript Unicode property escapes (`\p{...}`), which
 * expose General_Category and Script but not Bidi_Class. We therefore detect
 * RTL by (is a letter) AND (belongs to an RTL script), which correctly excludes
 * Arabic-Indic digits (category Nd, not L) and Arabic punctuation (category P).
 */

export type CharCategory =
  | "strong-ltr"
  | "strong-rtl"
  | "european-number"
  | "arabic-number"
  | "whitespace"
  | "punctuation"
  | "combining-mark"
  | "formatting"
  | "neutral";

const FORMAT = /\p{Cf}/u;
const WHITESPACE = /\p{White_Space}/u;
const COMBINING = /\p{Mark}/u;
const DIGIT = /\p{Nd}/u;
const LETTER = /\p{L}/u;
const PUNCTUATION = /\p{P}/u;

/**
 * Scripts whose letters have a right-to-left base direction (UAX #9 R/AL).
 * Covers the scripts for which Unicode defines bidirectional behaviour,
 * including Persian and Arabic (both in the Arabic script) and Hebrew.
 */
const RTL_SCRIPT =
  /\p{Script=Arabic}|\p{Script=Hebrew}|\p{Script=Syriac}|\p{Script=Thaana}|\p{Script=Nko}|\p{Script=Samaritan}|\p{Script=Mandaic}|\p{Script=Adlam}|\p{Script=Mende_Kikakui}|\p{Script=Hanifi_Rohingya}/u;

/** Arabic-Indic digits (U+0660–U+0669) have Bidi_Class AN (Arabic Number). */
function isArabicIndicDigit(cp: number): boolean {
  return cp >= 0x0660 && cp <= 0x0669;
}

/**
 * Extended Arabic-Indic (Persian/Urdu) digits (U+06F0–U+06F9) have Bidi_Class
 * EN (European Number) per Unicode, even though they render as Persian numerals.
 */
function isExtendedArabicIndicDigit(cp: number): boolean {
  return cp >= 0x06f0 && cp <= 0x06f9;
}

/** Classify a single character (a string containing one code point). */
export function classifyChar(ch: string): CharCategory {
  const cp = ch.codePointAt(0);
  if (cp === undefined) return "neutral";

  // Explicit numeric ranges first: they share scripts/categories with letters
  // and must be resolved before the generic letter/digit tests below.
  if (isArabicIndicDigit(cp)) return "arabic-number";
  if (isExtendedArabicIndicDigit(cp)) return "european-number";

  // Format characters (bidi controls, ZWNJ/ZWJ, soft hyphen, …) are neither
  // strong nor layout-affecting for our purposes.
  if (FORMAT.test(ch)) return "formatting";
  if (WHITESPACE.test(ch)) return "whitespace";
  if (COMBINING.test(ch)) return "combining-mark";
  if (DIGIT.test(ch)) return "european-number";

  if (LETTER.test(ch)) {
    return RTL_SCRIPT.test(ch) ? "strong-rtl" : "strong-ltr";
  }

  if (PUNCTUATION.test(ch)) return "punctuation";
  return "neutral";
}

export function isStrong(category: CharCategory): boolean {
  return category === "strong-ltr" || category === "strong-rtl";
}
