import { ATTR_APPLIED, ATTR_ORIGINAL_DIR, ORIGINAL_DIR_NONE } from "../../shared/constants";
import type { AppliedDirection, ElementReport } from "../../shared/types";
import { detectDirection, type DetectionOptions } from "../detection/direction-detector";
import { collectOwnText } from "../dom/tree-analyzer";

const TEXT_SAMPLE_LIMIT = 120;

function computedStyleOf(element: Element): { direction: string; textAlign: string } {
  const view = element.ownerDocument?.defaultView;
  if (!view || typeof view.getComputedStyle !== "function") {
    return { direction: "", textAlign: "" };
  }
  const style = view.getComputedStyle(element);
  return { direction: style.direction, textAlign: style.textAlign };
}

function ancestryOf(element: Element): string[] {
  const chain: string[] = [];
  let current: Element | null = element;
  while (current) {
    chain.push(current.tagName.toLowerCase());
    current = current.parentElement;
  }
  return chain;
}

/** Tag of the containing shadow host, or null if the element is in the light DOM. */
function shadowHostOf(element: Element): string | null {
  const root = element.getRootNode();
  if (typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot) {
    return root.host.tagName.toLowerCase();
  }
  return null;
}

/**
 * Build the detailed, user-facing report for a single element (spec §21,
 * "Report this element"). Pure with respect to extension APIs — it only reads
 * the DOM — so it lives in the browser-agnostic core.
 */
export function buildElementReport(
  element: Element,
  host: string,
  frameUrl: string,
  options: DetectionOptions,
  topFrame = true,
): ElementReport {
  const ownText = collectOwnText(element);
  const detection = detectDirection(ownText, options);
  const computed = computedStyleOf(element);

  const attributes: Record<string, string> = {};
  for (const attr of Array.from(element.attributes)) {
    attributes[attr.name] = attr.value;
  }

  const className = typeof element.className === "string" ? element.className.trim() : "";
  const applied = element.getAttribute(ATTR_APPLIED);
  const original = element.getAttribute(ATTR_ORIGINAL_DIR);

  return {
    timestamp: new Date().toISOString(),
    host,
    frameUrl,
    tag: element.tagName.toLowerCase(),
    id: element.id || null,
    classes: className ? className.split(/\s+/) : [],
    attributes,
    ancestry: ancestryOf(element),
    ownTextSample: ownText.slice(0, TEXT_SAMPLE_LIMIT),
    directionDetected: detection.direction,
    rtlCharacters: detection.rtl,
    ltrCharacters: detection.ltr,
    confidence: Math.round(detection.confidence * 100) / 100,
    decided: detection.decided,
    reason: detection.reason,
    computedDirection: computed.direction,
    computedTextAlign: computed.textAlign,
    appliedDirection:
      applied === "rtl" || applied === "ltr" || applied === "auto"
        ? (applied as AppliedDirection)
        : null,
    originalDir: original === null || original === ORIGINAL_DIR_NONE ? null : original,
    processed: applied !== null,
    topFrame,
    shadowHost: shadowHostOf(element),
  };
}
