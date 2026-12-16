import type { Direction } from "../../shared/types";

/**
 * Walk up the ancestor chain and return the nearest explicitly declared `dir`
 * ("ltr" | "rtl"), or null if none is set. "auto" is treated as "not declared"
 * because it does not pin a base direction we can inherit.
 *
 * Operates purely on the DOM (a web standard), with no dependency on any
 * browser-extension API, keeping the core portable per spec §2.1.
 */
export function getInheritedDirection(element: Element): Direction | null {
  let current: Element | null = element.parentElement;
  while (current) {
    const dir = current.getAttribute("dir");
    if (dir === "rtl" || dir === "ltr") {
      return dir;
    }
    current = current.parentElement;
  }
  return null;
}
