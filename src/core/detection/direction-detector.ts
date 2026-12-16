import type { ProcessingReason, ResolvedDirection } from "../../shared/types";
import { countCharacters } from "./character-counter";
import { analyzeDirection } from "./confidence";
import { classifyChar } from "./unicode-ranges";

export interface DetectionOptions {
  /** Minimum count of strong directional characters required to act. */
  minStrongChars: number;
  /**
   * Minimum share of strong characters [0.5..1] the majority direction must
   * reach to override the first strong character's direction. See the hybrid
   * rationale below. Default: 0.75.
   */
  overrideShare: number;
}

export interface DetectionResult {
  direction: ResolvedDirection;
  /** Lopsidedness of the strong-character counts (see DirectionAnalysis). */
  confidence: number;
  rtl: number;
  ltr: number;
  strongTotal: number;
  /** Whether the result is trustworthy enough to apply. */
  decided: boolean;
  reason: ProcessingReason;
}

/** Direction of the first strongly-directional character, or null if none. */
function firstStrongDirection(text: string): ResolvedDirection | null {
  for (const ch of text) {
    const category = classifyChar(ch);
    if (category === "strong-rtl") return "rtl";
    if (category === "strong-ltr") return "ltr";
  }
  return null;
}

/**
 * Detect the dominant base direction of a run of text.
 *
 * Neither heuristic works alone:
 *   - `dir="auto"` (first strong character) mislabels "API برای ..." as LTR
 *     because it leads with an acronym (spec §4);
 *   - a pure strong-character count mislabels short Persian list items such as
 *     "نصب Node.js" as LTR because the embedded technical term has more Latin
 *     letters than the Persian word.
 *
 * BiDiFix combines them: take the first strong character's direction, but let a
 * *clear* count majority (>= overrideShare) override it. This matches every
 * worked example in the spec. Contextual refinement for genuinely ambiguous
 * short strings (using the surrounding list/page direction) is a later phase.
 */
export function detectDirection(text: string, options: DetectionOptions): DetectionResult {
  const counts = countCharacters(text);
  const analysis = analyzeDirection(counts);
  const base = {
    confidence: analysis.majorityShare,
    rtl: analysis.rtl,
    ltr: analysis.ltr,
    strongTotal: analysis.strongTotal,
  };

  if (analysis.strongTotal === 0) {
    return { ...base, direction: "neutral", decided: false, reason: "no-strong-directional" };
  }
  if (analysis.strongTotal < options.minStrongChars) {
    return {
      ...base,
      direction: analysis.majorityDirection,
      decided: false,
      reason: "insufficient-signal",
    };
  }
  // Exact tie: no majority and no decisive lead — genuinely ambiguous.
  if (analysis.rtl === analysis.ltr) {
    return { ...base, direction: "neutral", decided: false, reason: "low-confidence" };
  }

  const first = firstStrongDirection(text);
  let direction: ResolvedDirection;
  if (first === analysis.majorityDirection || first === null) {
    direction = analysis.majorityDirection;
  } else if (analysis.majorityShare >= options.overrideShare) {
    direction = analysis.majorityDirection; // overwhelming count overrides position
  } else {
    direction = first; // leading character breaks a non-decisive count
  }

  return {
    ...base,
    direction,
    decided: true,
    reason: direction === "rtl" ? "rtl-dominant-content" : "ltr-dominant-content",
  };
}
