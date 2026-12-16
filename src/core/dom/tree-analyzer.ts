import { classifyElement } from "./element-classifier";

/**
 * Collect the text that belongs *directly* to a block element: text in its own
 * text-node children and inline descendants, but NOT text inside nested block,
 * code, editable or skipped elements. Those are independent candidates, so
 * excluding them keeps per-block detection independent (spec §4.4) and prevents
 * a parent container from being swayed by a differently-directioned child.
 */
export function collectOwnText(element: Element): string {
  let out = "";
  const visit = (node: Node): void => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        out += child.nodeValue ?? "";
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        // Descend only through inline flow content; stop at any element that is
        // its own processing candidate (block/code) or is protected (editable)
        // or ignored (skip).
        if (classifyElement(child as Element) === "inline") {
          visit(child);
        }
      }
    }
  };
  visit(element);
  return out;
}
