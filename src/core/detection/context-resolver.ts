import type { ResolvedDirection } from "../../shared/types";
import { detectDirection } from "./direction-detector";

/**
 * Minimum share of *voting items* for a container (list/table) to adopt a base
 * direction. Intentionally a simple majority-ish bar: a list that is mostly
 * Persian items should flip its marker side to RTL, whereas a roughly balanced
 * bilingual container stays undecided and lets the document default stand
 * (spec §9: a parent list's direction follows its context; spec §10: one
 * foreign cell must not reverse a table's columns).
 */
export const CONTAINER_DIRECTION_THRESHOLD = 0.6;

export interface ContainerResolution {
  direction: ResolvedDirection;
  decided: boolean;
  /** Share of voting items in the majority direction, in [0.5..1]. */
  majorityShare: number;
  /** Number of items that resolved RTL. */
  rtlItems: number;
  /** Number of items that resolved LTR. */
  ltrItems: number;
}

export interface ContainerResolveOptions {
  minStrongChars: number;
  overrideShare: number;
  threshold: number;
}

/**
 * Resolve a container's base direction by letting each item vote.
 *
 * Each item is classified with the per-element hybrid detector, then the
 * container takes the majority of the *decided* item directions. Counting items
 * rather than characters is what makes a Persian list resolve to RTL even when
 * embedded technical terms (e.g. "Node.js", "MutationObserver") contribute more
 * Latin letters than the Persian words contribute Persian ones. Undecided items
 * (no strong characters) simply don't vote.
 */
export function resolveContainerDirection(
  itemTexts: string[],
  options: ContainerResolveOptions,
): ContainerResolution {
  let rtlItems = 0;
  let ltrItems = 0;
  for (const text of itemTexts) {
    const result = detectDirection(text, {
      overrideShare: options.overrideShare,
      minStrongChars: options.minStrongChars,
    });
    if (!result.decided) continue;
    if (result.direction === "rtl") rtlItems += 1;
    else if (result.direction === "ltr") ltrItems += 1;
  }

  const votes = rtlItems + ltrItems;
  if (votes === 0 || rtlItems === ltrItems) {
    const majorityShare = votes === 0 ? 0 : 0.5;
    return { direction: "neutral", decided: false, majorityShare, rtlItems, ltrItems };
  }

  const direction: ResolvedDirection = rtlItems > ltrItems ? "rtl" : "ltr";
  const majorityShare = Math.max(rtlItems, ltrItems) / votes;
  return {
    direction,
    decided: majorityShare >= options.threshold,
    majorityShare,
    rtlItems,
    ltrItems,
  };
}
