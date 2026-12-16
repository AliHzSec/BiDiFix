import type { AppliedDirection } from "../../shared/types";
import { ATTR_APPLIED, ATTR_ORIGINAL_DIR, ORIGINAL_DIR_NONE } from "../../shared/constants";

/**
 * Applies and reverts `dir` changes in a fully traceable, reversible way
 * (spec §2.6, §21).
 *
 * The original `dir` value is recorded in a marker attribute on the element
 * itself rather than in an in-memory map. This makes every change discoverable
 * from the DOM alone (`[data-bidifix-applied]`), survives script restarts, and
 * avoids retaining strong references to removed nodes.
 *
 * Restore is conservative: if the current `dir` no longer equals the value we
 * applied, the site has changed it since, so we leave the value untouched and
 * only remove our markers — we never clobber the site's own change.
 */
export class RestoreManager {
  /** Apply `direction`, recording the element's prior `dir` for later restore. */
  apply(element: Element, direction: AppliedDirection): void {
    // Preserve the very first original value; don't overwrite it if we touch
    // the same element again before a restore.
    if (!element.hasAttribute(ATTR_ORIGINAL_DIR)) {
      const original = element.getAttribute("dir");
      element.setAttribute(ATTR_ORIGINAL_DIR, original ?? ORIGINAL_DIR_NONE);
    }
    element.setAttribute("dir", direction);
    element.setAttribute(ATTR_APPLIED, direction);
  }

  /**
   * True if we applied a direction to this element but the site has since
   * changed `dir` to something else — i.e. the site has taken ownership and we
   * must yield (spec §2.6).
   */
  isForeignOverride(element: Element): boolean {
    const applied = element.getAttribute(ATTR_APPLIED);
    return applied !== null && element.getAttribute("dir") !== applied;
  }

  /**
   * Drop our markers without touching `dir`, leaving the site's value in place.
   * Used when the site has overridden a direction we set.
   */
  relinquish(element: Element): void {
    element.removeAttribute(ATTR_ORIGINAL_DIR);
    element.removeAttribute(ATTR_APPLIED);
  }

  /** Revert a single element if it still carries our markers. */
  restore(element: Element): boolean {
    const applied = element.getAttribute(ATTR_APPLIED);
    if (applied === null) return false;

    // Only revert the direction if nothing external changed it after us.
    if (element.getAttribute("dir") === applied) {
      const original = element.getAttribute(ATTR_ORIGINAL_DIR);
      if (original === null || original === ORIGINAL_DIR_NONE) {
        element.removeAttribute("dir");
      } else {
        element.setAttribute("dir", original);
      }
    }

    element.removeAttribute(ATTR_ORIGINAL_DIR);
    element.removeAttribute(ATTR_APPLIED);
    return true;
  }

  /** Revert every element modified by BiDiFix within `root` (inclusive). */
  restoreAll(root: ParentNode & Element): number {
    let count = 0;
    if (root.hasAttribute(ATTR_APPLIED) && this.restore(root)) count += 1;
    for (const element of Array.from(root.querySelectorAll(`[${ATTR_APPLIED}]`))) {
      if (this.restore(element)) count += 1;
    }
    return count;
  }
}
