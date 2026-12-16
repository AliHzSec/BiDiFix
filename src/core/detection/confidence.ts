import type { ResolvedDirection } from "../../shared/types";
import type { CharCounts } from "./character-counter";

export interface DirectionAnalysis {
  /** Direction with the larger strong-character count ("ltr" on an exact tie). */
  majorityDirection: ResolvedDirection;
  /**
   * Share of strong characters belonging to the majority direction, in
   * [0.5..1] (0 when there are no strong characters). This measures how
   * lopsided the text is; it is deliberately computed from strong (letter)
   * characters only — numbers and punctuation are weak/neutral and never
   * contribute (spec §4.2).
   */
  majorityShare: number;
  rtl: number;
  ltr: number;
  strongTotal: number;
}

export function analyzeDirection(counts: CharCounts): DirectionAnalysis {
  const rtl = counts.strongRtl;
  const ltr = counts.strongLtr;
  const strongTotal = rtl + ltr;

  if (strongTotal === 0) {
    return { majorityDirection: "neutral", majorityShare: 0, rtl, ltr, strongTotal };
  }

  const majorityDirection: ResolvedDirection = rtl > ltr ? "rtl" : "ltr";
  const majorityShare = Math.max(rtl, ltr) / strongTotal;
  return { majorityDirection, majorityShare, rtl, ltr, strongTotal };
}
