import { classifyElement } from "./element-classifier";

export type CandidateKind = "block" | "code" | "list" | "table" | "form-field";

export interface ScanCandidate {
  element: Element;
  kind: CandidateKind;
}

/**
 * Depth-first scan from `root` collecting block and code candidates. Subtrees
 * of skipped elements are pruned so we never descend into them, and code and
 * form-field elements are treated as atomic (we don't look for candidates
 * inside them — in particular we never descend into a contenteditable host,
 * which protects editor caret/selection behaviour).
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
    if (cls === "skip") return; // prune entire subtree

    if (cls === "code" || cls === "form-field") {
      results.push({ element, kind: cls });
      return; // atomic — no nested candidates
    }

    // Containers (list/table) and blocks are all recorded, then we keep
    // descending so nested lists, cells, and blocks are found and resolved in
    // their own right (pre-order ensures a container is handled before its
    // items — the engine relies on this).
    if (cls === "list") {
      results.push({ element, kind: "list" });
    } else if (cls === "table") {
      results.push({ element, kind: "table" });
    } else if (cls === "block") {
      results.push({ element, kind: "block" });
    }

    for (const child of Array.from(element.children)) {
      walk(child);
    }

    // Descend into an open shadow root so elements inside web components are
    // processed too. Closed shadow roots return null and are unreachable.
    if (element.shadowRoot) {
      for (const child of Array.from(element.shadowRoot.children)) {
        walk(child);
      }
    }
  };

  walk(root);
  return results;
}
