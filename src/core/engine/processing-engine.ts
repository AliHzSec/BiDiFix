import type {
  AppliedDirection,
  Direction,
  DiagnosticEvent,
  ProcessingReason,
  ProcessingStatus,
  ResolvedDirection,
} from "../../shared/types";
import {
  CONTAINER_DIRECTION_THRESHOLD,
  resolveContainerDirection,
  type ContainerResolution,
} from "../detection/context-resolver";
import { detectDirection } from "../detection/direction-detector";
import { getInheritedDirection } from "../detection/direction-context";
import { scanElements, type ScanCandidate } from "../dom/dom-scanner";
import { collectOwnText } from "../dom/tree-analyzer";
import type { ProcessingContext } from "./processing-context";
import { compileSelectorRules, matchSelectorRules, type CompiledSelectorRule } from "./rule-engine";

const APPLIED_ATTR = "data-bidifix-applied";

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
  /**
   * List items whose text direction is governed by a resolved ancestor list,
   * so they inherit it instead of getting their own `dir` (which would split
   * marker sides — spec §9).
   */
  private readonly governed = new WeakSet<Element>();
  /** Elements the site has taken over (changed our `dir`); we stop touching them. */
  private readonly yielded = new WeakSet<Element>();
  /** Elements whose direction a custom selector rule has forced this pass. */
  private readonly selectorForced = new WeakSet<Element>();
  private readonly excludedSelectors: string[];
  private readonly compiledSelectorRules: CompiledSelectorRule[];

  constructor(private readonly ctx: ProcessingContext) {
    this.excludedSelectors = keepValidSelectors(ctx.config.excludedSelectors);
    const probe = typeof document !== "undefined" ? document.createElement("div") : null;
    this.compiledSelectorRules = compileSelectorRules(ctx.config.selectorRules, probe);
  }

  private isExcluded(element: Element): boolean {
    return this.excludedSelectors.some((selector) => element.matches(selector));
  }

  /** Scan `root` and process every candidate under it, in one synchronous pass. */
  processTree(root: Element): void {
    // Drain the chunked generator fully; callers that must not block the main
    // thread use processInChunks directly and yield between slices instead.
    for (const _ of this.processInChunks(root)) void _;
  }

  /**
   * Lazily process candidates under `root`, pausing after every `chunkSize`
   * elements so a caller can yield to the browser (e.g. via requestIdleCallback)
   * and keep the main thread responsive on large pages. Yields the number of
   * elements handled in each slice. Unlike a hard cap, nothing is dropped: the
   * whole tree is processed, just spread across slices (spec §15, §23).
   */
  *processInChunks(
    root: Element,
    chunkSize: number = this.ctx.config.maxElementsPerBatch,
  ): Generator<number> {
    const limit = chunkSize > 0 ? chunkSize : Number.POSITIVE_INFINITY;
    // Custom selector rules win over detection, so apply them before scanning.
    this.applySelectorRules(root);
    const shouldSkip =
      this.excludedSelectors.length > 0 ? (el: Element) => this.isExcluded(el) : undefined;
    let inSlice = 0;
    for (const candidate of scanElements(root, {
      shouldSkip,
      includeShadow: this.ctx.config.includeShadowDom,
    })) {
      this.handleCandidate(candidate);
      if (++inSlice >= limit) {
        yield inSlice;
        inSlice = 0;
      }
    }
    if (inSlice > 0) yield inSlice;
  }

  /**
   * Force the direction of elements matching a custom selector rule (spec §18).
   * These win over content detection, so handleCandidate skips them afterwards.
   */
  private applySelectorRules(root: Element): void {
    if (this.compiledSelectorRules.length === 0) return;
    for (const [element, direction] of matchSelectorRules(root, this.compiledSelectorRules)) {
      if (this.isExcluded(element)) continue;
      this.selectorForced.add(element);
      this.applyDirection(element, direction, "user-override", EMPTY_SUMMARY);
    }
  }

  private handleCandidate(candidate: ScanCandidate): void {
    // A custom selector rule already forced this element's direction.
    if (this.selectorForced.has(candidate.element)) return;
    try {
      switch (candidate.kind) {
        case "code":
          this.processCode(candidate.element);
          break;
        case "list":
          // When list resolution is off, fall through: the <li> blocks are
          // scanned as independent candidates and detected on their own.
          if (this.ctx.config.resolveLists) this.processList(candidate.element);
          break;
        case "table":
          if (this.ctx.config.resolveTables) this.processTable(candidate.element);
          break;
        case "form-field":
          this.processFormField(candidate.element);
          break;
        case "block":
          this.processBlock(candidate.element);
          break;
      }
    } catch (error) {
      this.emitError(candidate.element, error);
    }
  }

  private processCode(element: Element): void {
    // Code is forced LTR regardless of content: Persian comments or string
    // literals must never flip a code block to RTL (spec §8.2).
    this.applyDirection(element, "ltr", "code-forced-ltr", EMPTY_SUMMARY);
  }

  /**
   * Free-text form fields (text inputs, textareas, contenteditable hosts) get
   * `dir="auto"` rather than a detected direction: their content changes live as
   * the user types, so there is no single static direction to detect, and
   * `dir="auto"` lets the browser's bidi algorithm pick direction per content
   * without us ever touching the value or caret (spec §12). A user-forced
   * policy still wins.
   */
  private processFormField(element: Element): void {
    if (this.yielded.has(element)) return;

    const policy = this.ctx.config.directionPolicy;
    const forced = policy === "rtl" || policy === "ltr";
    const target: AppliedDirection = forced ? policy : "auto";
    const signature = `form|${target}`;

    // Nothing to do if our fix is already in place and unchanged.
    if (this.processed.get(element) === signature && element.hasAttribute(APPLIED_ATTR)) {
      return;
    }
    this.processed.set(element, signature);

    if (forced) {
      this.applyDirection(element, policy, "user-override", EMPTY_SUMMARY);
      return;
    }

    // Respect an author-set `dir` we did not write: the page is in control.
    if (!element.hasAttribute(APPLIED_ATTR) && element.hasAttribute("dir")) {
      this.emit(
        element,
        EMPTY_SUMMARY,
        "unchanged",
        "already-correct",
        null,
        element.getAttribute("dir"),
      );
      return;
    }

    this.applyDirection(element, "auto", "form-auto-direction", EMPTY_SUMMARY);
  }

  private resolveContainer(itemTexts: string[]): ContainerResolution {
    return resolveContainerDirection(itemTexts, {
      minStrongChars: this.ctx.config.minStrongChars,
      overrideShare: this.ctx.config.overrideShare,
      threshold: CONTAINER_DIRECTION_THRESHOLD,
    });
  }

  private containerSummary(resolution: ContainerResolution): DetectionSummary {
    return {
      direction: resolution.direction,
      confidence: resolution.majorityShare,
      rtl: resolution.rtlItems,
      ltr: resolution.ltrItems,
    };
  }

  /**
   * Resolve a list's direction from its items collectively and set it on the
   * list element so every marker sits on the same side. Items are then governed
   * (they inherit the list direction) rather than getting their own `dir`.
   */
  private processList(element: Element): void {
    const items = Array.from(element.children).filter((child) => child.tagName === "LI");
    const resolution = this.resolveContainer(items.map(collectOwnText));
    const summary = this.containerSummary(resolution);
    const policy = this.ctx.config.directionPolicy;
    const forced = policy === "rtl" || policy === "ltr";

    if (!forced && !resolution.decided) {
      // Genuinely mixed: leave the list undecided and let each item decide for
      // itself (fallback). Ensure items are not governed by a stale decision.
      for (const item of items) this.governed.delete(item);
      const reason =
        resolution.rtlItems + resolution.ltrItems === 0
          ? "no-strong-directional"
          : "low-confidence";
      this.emit(element, summary, "skipped", reason, null);
      return;
    }

    for (const item of items) this.governed.add(item);
    const target = forced ? policy : (resolution.direction as Direction);
    this.applyContainerDirection(element, target, forced ? "user-override" : undefined, summary);
  }

  /**
   * Resolve a table's column direction from its cells. Cell *text* direction is
   * handled per-cell (as blocks) and is independent of column order, so a
   * single foreign cell never reverses the columns (spec §10).
   */
  private processTable(element: Element): void {
    const cells = Array.from(element.querySelectorAll("th, td")).filter(
      (cell) => cell.closest("table") === element,
    );
    const resolution = this.resolveContainer(cells.map(collectOwnText));
    const summary = this.containerSummary(resolution);
    const policy = this.ctx.config.directionPolicy;
    const forced = policy === "rtl" || policy === "ltr";

    if (!forced && !resolution.decided) {
      const reason =
        resolution.rtlItems + resolution.ltrItems === 0
          ? "no-strong-directional"
          : "low-confidence";
      this.emit(element, summary, "skipped", reason, null);
      return;
    }

    const target = forced ? policy : (resolution.direction as Direction);
    this.applyContainerDirection(element, target, forced ? "user-override" : undefined, summary);
  }

  private applyContainerDirection(
    element: Element,
    target: Direction,
    forcedReason: "user-override" | undefined,
    summary: DetectionSummary,
  ): void {
    const reason =
      forcedReason ?? (target === "rtl" ? "rtl-dominant-content" : "ltr-dominant-content");
    const inherited = getInheritedDirection(element) ?? "ltr";
    if (!forcedReason && target === inherited && !element.hasAttribute(APPLIED_ATTR)) {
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
    this.applyDirection(element, target, reason, summary);
  }

  private processBlock(element: Element): void {
    // The site owns this element now (see applyDirection) — leave it alone.
    if (this.yielded.has(element)) return;

    // Items of a resolved list inherit the list's direction; do not give them
    // their own `dir` (that would shift this item's marker out of line).
    if (this.governed.has(element)) {
      this.emit(
        element,
        EMPTY_SUMMARY,
        "unchanged",
        "already-correct",
        null,
        element.getAttribute("dir"),
      );
      return;
    }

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
    if (this.processed.get(element) === signature && element.hasAttribute(APPLIED_ATTR)) {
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
    if (target === inherited && !element.hasAttribute(APPLIED_ATTR)) {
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
    direction: AppliedDirection,
    reason: ProcessingReason,
    summary: DetectionSummary,
  ): void {
    // Respect the site: if it changed a `dir` we applied, yield permanently and
    // never overwrite its value (spec §2.6). This is the single write chokepoint,
    // so checking here guarantees we never fight the site.
    if (this.yielded.has(element)) return;
    if (this.ctx.restore.isForeignOverride(element)) {
      this.ctx.restore.relinquish(element);
      this.yielded.add(element);
      this.emit(element, summary, "skipped", "user-override", null, element.getAttribute("dir"));
      return;
    }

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
    applied: AppliedDirection | null,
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
