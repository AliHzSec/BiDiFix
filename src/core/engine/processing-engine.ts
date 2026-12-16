import type {
  Direction,
  DiagnosticEvent,
  ProcessingReason,
  ProcessingStatus,
  ResolvedDirection,
} from "../../shared/types";
import { detectDirection } from "../detection/direction-detector";
import { getInheritedDirection } from "../detection/direction-context";
import { scanElements } from "../dom/dom-scanner";
import { collectOwnText } from "../dom/tree-analyzer";
import type { ProcessingContext } from "./processing-context";

interface DetectionSummary {
  direction: ResolvedDirection;
  confidence: number;
  rtl: number;
  ltr: number;
}

const EMPTY_SUMMARY: DetectionSummary = { direction: "neutral", confidence: 0, rtl: 0, ltr: 0 };

function describeElement(element: Element): string {
  const tag = element.tagName.toLowerCase();
  const id = element.id ? `#${element.id}` : "";
  const className = typeof element.className === "string" ? element.className.trim() : "";
  const classes = className ? "." + className.split(/\s+/).slice(0, 2).join(".") : "";
  return `${tag}${id}${classes}`;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Orchestrates detection and application across a DOM subtree.
 *
 * Each candidate is handled independently from its own text. A per-element
 * signature cache lets reprocessing (e.g. after a mutation) skip elements whose
 * direction-relevant content is unchanged, which prevents redundant work and
 * helps avoid mutation loops (spec §15, §23).
 */
/** Validate a selector once so a bad user-supplied rule can't throw per call. */
function keepValidSelectors(selectors: string[]): string[] {
  if (selectors.length === 0 || typeof document === "undefined") return selectors;
  const probe = document.createElement("div");
  return selectors.filter((selector) => {
    try {
      probe.matches(selector);
      return true;
    } catch {
      console.warn("[BiDiFix] ignoring invalid exclusion selector:", selector);
      return false;
    }
  });
}

export class ProcessingEngine {
  /** element -> signature of the last decision applied to it. */
  private readonly processed = new WeakMap<Element, string>();
  private readonly excludedSelectors: string[];

  constructor(private readonly ctx: ProcessingContext) {
    this.excludedSelectors = keepValidSelectors(ctx.config.excludedSelectors);
  }

  private isExcluded(element: Element): boolean {
    return this.excludedSelectors.some((selector) => element.matches(selector));
  }

  /** Scan `root` and process every block/code candidate under it. */
  processTree(root: Element): void {
    let budget = this.ctx.config.maxElementsPerBatch;
    const shouldSkip =
      this.excludedSelectors.length > 0 ? (el: Element) => this.isExcluded(el) : undefined;
    for (const candidate of scanElements(root, shouldSkip)) {
      if (budget <= 0) {
        this.emit(candidate.element, EMPTY_SUMMARY, "skipped", "processing-limit-reached", null);
        break;
      }
      budget -= 1;
      try {
        if (candidate.kind === "code") {
          this.processCode(candidate.element);
        } else {
          this.processBlock(candidate.element);
        }
      } catch (error) {
        this.emitError(candidate.element, error);
      }
    }
  }

  private processCode(element: Element): void {
    // Code is forced LTR regardless of content: Persian comments or string
    // literals must never flip a code block to RTL (spec §8.2).
    this.applyDirection(element, "ltr", "code-forced-ltr", EMPTY_SUMMARY);
  }

  private processBlock(element: Element): void {
    const text = collectOwnText(element);
    const result = detectDirection(text, {
      overrideShare: this.ctx.config.overrideShare,
      minStrongChars: this.ctx.config.minStrongChars,
    });
    const summary: DetectionSummary = {
      direction: result.direction,
      confidence: result.confidence,
      rtl: result.rtl,
      ltr: result.ltr,
    };

    const policy = this.ctx.config.directionPolicy;
    const forced = policy === "rtl" || policy === "ltr";
    // The base direction the element already has via inheritance (or the HTML
    // default of LTR when nothing is declared on any ancestor).
    const inherited = getInheritedDirection(element) ?? "ltr";
    const signature = `${policy}|${result.direction}|${inherited}|${result.rtl}|${result.ltr}`;

    // Skip re-work if nothing direction-relevant changed and our fix is intact.
    if (this.processed.get(element) === signature && element.hasAttribute("data-bidifix-applied")) {
      return;
    }
    this.processed.set(element, signature);

    if (forced) {
      this.applyDirection(element, policy, "user-override", summary);
      return;
    }
    if (!result.decided) {
      this.emit(element, summary, "skipped", result.reason, null);
      return;
    }

    const target = result.direction as Direction;
    // Don't add a redundant `dir` when the inherited/base direction already
    // matches — keep DOM manipulation minimal (spec §2.4).
    if (target === inherited && !element.hasAttribute("data-bidifix-applied")) {
      this.emit(
        element,
        summary,
        "unchanged",
        "already-correct",
        null,
        element.getAttribute("dir"),
      );
      return;
    }
    this.applyDirection(element, target, result.reason, summary);
  }

  private applyDirection(
    element: Element,
    direction: Direction,
    reason: ProcessingReason,
    summary: DetectionSummary,
  ): void {
    const previous = element.getAttribute("dir");
    if (previous === direction) {
      this.emit(element, summary, "unchanged", "already-correct", null, previous);
      return;
    }
    this.ctx.restore.apply(element, direction);
    this.emit(element, summary, "fixed", reason, direction, previous);
  }

  private emit(
    element: Element,
    summary: DetectionSummary,
    status: ProcessingStatus,
    reason: ProcessingReason,
    applied: Direction | null,
    previous: string | null = null,
  ): void {
    const event: DiagnosticEvent = {
      timestamp: new Date().toISOString(),
      host: this.ctx.config.host,
      element: describeElement(element),
      directionDetected: summary.direction,
      rtlCharacters: summary.rtl,
      ltrCharacters: summary.ltr,
      confidence: round2(summary.confidence),
      previousDirection: previous,
      appliedDirection: applied,
      status,
      reason,
    };
    this.ctx.logger.add(event);
  }

  private emitError(element: Element, error: unknown): void {
    const event: DiagnosticEvent = {
      timestamp: new Date().toISOString(),
      host: this.ctx.config.host,
      element: describeElement(element),
      directionDetected: "neutral",
      rtlCharacters: 0,
      ltrCharacters: 0,
      confidence: 0,
      previousDirection: null,
      appliedDirection: null,
      status: "error",
      reason: "error",
    };
    this.ctx.logger.add(event);
    // Surface the underlying cause without aborting the batch (global rules:
    // never silently swallow errors).
    console.error("[BiDiFix] processing error on", describeElement(element), error);
  }
}
