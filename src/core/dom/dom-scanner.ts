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
 *
 * This is a lazy generator: the DOM walk advances only as candidates are pulled,
 * so a consumer that stops early (e.g. after a time slice) never pays to scan
 * the rest of the tree, and no large intermediate array is allocated (spec §15).
 */
export interface ScanOptions {
  /** Prune a matching element and its subtree (e.g. user exclusions). */
  shouldSkip?: ((element: Element) => boolean) | undefined;
  /** Descend into open shadow roots (default true; spec §16). */
  includeShadow?: boolean | undefined;
}

export function* scanElements(root: Element, options: ScanOptions = {}): Generator<ScanCandidate> {
  const { shouldSkip, includeShadow = true } = options;
  function* walk(element: Element): Generator<ScanCandidate> {
    if (shouldSkip?.(element)) return; // prune excluded subtree
    const cls = classifyElement(element);
    if (cls === "skip") return; // prune entire subtree

    if (cls === "code" || cls === "form-field") {
      yield { element, kind: cls };
      return; // atomic — no nested candidates
    }

    // Containers (list/table) and blocks are all emitted, then we keep
    // descending so nested lists, cells, and blocks are found and resolved in
    // their own right (pre-order ensures a container is yielded before its
    // items — the engine relies on this).
    if (cls === "list" || cls === "table" || cls === "block") {
      yield { element, kind: cls };
    }

    for (const child of Array.from(element.children)) {
      yield* walk(child);
    }

    // Descend into an open shadow root so elements inside web components are
    // processed too. Closed shadow roots return null and are unreachable.
    if (includeShadow && element.shadowRoot) {
      for (const child of Array.from(element.shadowRoot.children)) {
        yield* walk(child);
      }
    }
  }

  yield* walk(root);
}
