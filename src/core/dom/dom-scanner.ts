import { classifyElement } from "./element-classifier";

export type CandidateKind = "block" | "code";

export interface ScanCandidate {
  element: Element;
  kind: CandidateKind;
}

/**
 * Depth-first scan from `root` collecting block and code candidates. Subtrees
 * of skipped and editable elements are pruned so we never descend into them,
 * and code elements are treated as atomic (we don't look for candidates inside
 * them).
 *
 * `root` itself is included if it is a candidate. An optional `shouldSkip`
 * predicate prunes a matching element and its whole subtree (used for
 * user-configured exclusion selectors), keeping the exclusion policy out of the
 * core itself.
 */
export function scanElements(
  root: Element,
  shouldSkip?: (element: Element) => boolean,
): ScanCandidate[] {
  const results: ScanCandidate[] = [];

  const walk = (element: Element): void => {
    if (shouldSkip?.(element)) return; // prune excluded subtree
    const cls = classifyElement(element);
    if (cls === "skip" || cls === "editable") return; // prune entire subtree

    if (cls === "code") {
      results.push({ element, kind: "code" });
      return; // code is atomic — no nested candidates
    }

    if (cls === "block") {
      results.push({ element, kind: "block" });
    }

    for (const child of Array.from(element.children)) {
      walk(child);
    }
  };

  walk(root);
  return results;
}
