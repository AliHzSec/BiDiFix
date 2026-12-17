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

/**
 * Everything that can invalidate a previously made direction decision for an
 * element whose own text was the basis of that decision: the text itself, the
 * base direction inherited from ancestors, and the element's own `dir` value
 * (so a site-side change is noticed on the next scan even when the content is
 * untouched — attributes are not mutation-observed, so nothing else would
 * retrigger processing). While all three are unchanged, re-running direction
 * detection cannot produce a different decision, so it is skipped entirely;
 * this is what keeps re-scans of stable content cheap enough to run often.
 */
interface ContentKey {
  text: string;
  inherited: Direction | null;
  ownDir: string | null;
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
 * content fingerprint lets reprocessing (e.g. after a mutation) skip direction
 * detection entirely when the element's text, inherited direction, and own
 * `dir` are unchanged — re-scans of stable content then cost only the text
 * walk, which keeps mutation-driven scanning cheap enough to run often
 * (spec §15, §23).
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

/**
 * Optional bounds for one lazy processing pass.
 *
 * A slice ends when either bound trips, so a pass can be limited both by
 * candidate count (a hard cap that bounds per-slice work on huge pages) and by
 * wall-clock time (so an input-event burst is never stalled behind one long
 * slice on text-heavy regions).
 */
export interface ChunkOptions {
  /** Upper bound on candidates handled per yielded slice. <= 0 means unbounded. */
  chunkSize?: number;
  /** Called after each candidate; return true to end the current slice early. */
  shouldYield?: () => boolean;
}

export class ProcessingEngine {
  /** element -> signature of the last decision applied to it. */
  private readonly processed = new WeakMap<Element, string>();
  /**
   * element -> last content fingerprint for elements decided on their own
   * text (blocks, lists, tables). An unchanged fingerprint short-circuits
   * before direction detection runs, so steady-state re-scans pay only the
   * text walk, not the per-character regex classification.
   */
  private readonly contentCache = new WeakMap<Element, ContentKey>();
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
   * Lazily process candidates under `root`, pausing when a slice bound trips
   * (candidate count or elapsed-time budget via `shouldYield`) so a caller can
   * yield to the browser (e.g. via requestIdleCallback) and keep the main
   * thread responsive on large pages. Yields the number of elements handled
   * in each slice. Unlike a hard cap, nothing is dropped: the whole tree is
   * processed, just spread across slices (spec §15, §23). A plain number is
   * accepted as shorthand for `{ chunkSize }`.
   */
  *processInChunks(root: Element, options: number | ChunkOptions = {}): Generator<number> {
    const opts = typeof options === "number" ? { chunkSize: options } : options;
    const chunkSize = opts.chunkSize ?? this.ctx.config.maxElementsPerBatch;
    const limit = chunkSize > 0 ? chunkSize : Number.POSITIVE_INFINITY;
    const { shouldYield } = opts;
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
      inSlice += 1;
      // shouldYield is checked only after at least one candidate, so a
      // starved deadline still makes progress instead of yielding empty
      // slices forever.
      if (inSlice >= limit || shouldYield?.() === true) {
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
    // ownDir is included so a site-side change of a `dir` we applied is
    // noticed on the next scan (attributes are not mutation-observed) and
    // reaches applyDirection's foreign-override check.
    const signature = `form|${target}|${element.getAttribute("dir")}`;

    // Nothing to do if our fix is already in place and unchanged.
    if (this.processed.get(element) === signature && element.hasAttribute(APPLIED_ATTR)) {
      return;
    }
    this.processed.set(element, signature);

    if (forced) {
      this.applyDirection(element, policy, "user-override", EMPTY_SUMMARY);
      this.processed.set(element, this.formSignature(element, target));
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
    // Record the post-apply dir so a steady-state re-scan sees a stable
    // signature instead of reprocessing the field once more.
    this.processed.set(element, this.formSignature(element, target));
  }

  private formSignature(element: Element, target: AppliedDirection): string {
    return `form|${target}|${element.getAttribute("dir")}`;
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

  /** Read the element's current decision-relevant state. */
  private readKey(element: Element, text: string): ContentKey {
    return {
      text,
      inherited: getInheritedDirection(element),
      ownDir: element.getAttribute("dir"),
    };
  }

  /** True when both fingerprints exist and are identical in all three fields. */
  private sameKey(a: ContentKey | undefined, b: ContentKey): boolean {
    return (
      a !== undefined && a.text === b.text && a.inherited === b.inherited && a.ownDir === b.ownDir
    );
  }

  /**
   * Record the element's fingerprint, re-reading `dir` so a direction we just
   * applied is captured: the next scan must compare against the state our
   * decision produced, not the pre-decision one, or every re-scan would look
   * like a change and the skip would never fire.
   */
  private refreshKey(element: Element, text: string): void {
    this.contentCache.set(element, this.readKey(element, text));
  }

  /**
   * Resolve a list's direction from its items collectively and set it on the
   * list element so every marker sits on the same side. Items are then governed
   * (they inherit the list direction) rather than getting their own `dir`.
   */
  private processList(element: Element): void {
    const items = Array.from(element.children).filter((child) => child.tagName === "LI");
    const texts = items.map(collectOwnText);
    const key = this.readKey(element, texts.join("\n"));
    if (this.sameKey(this.contentCache.get(element), key)) return; // unchanged
    const resolution = this.resolveContainer(texts);
    const summary = this.containerSummary(resolution);
    const policy = this.ctx.config.directionPolicy;
    const forced = policy === "rtl" || policy === "ltr";
    this.contentCache.set(element, key);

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
    this.applyContainerDirection(
      element,
      target,
      forced ? "user-override" : undefined,
      summary,
      key.inherited,
    );
    this.refreshKey(element, key.text);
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
    const texts = cells.map(collectOwnText);
    const key = this.readKey(element, texts.join("\n"));
    if (this.sameKey(this.contentCache.get(element), key)) return; // unchanged
    const resolution = this.resolveContainer(texts);
    const summary = this.containerSummary(resolution);
    const policy = this.ctx.config.directionPolicy;
    const forced = policy === "rtl" || policy === "ltr";
    this.contentCache.set(element, key);

    if (!forced && !resolution.decided) {
      const reason =
        resolution.rtlItems + resolution.ltrItems === 0
          ? "no-strong-directional"
          : "low-confidence";
      this.emit(element, summary, "skipped", reason, null);
      return;
    }

    const target = forced ? policy : (resolution.direction as Direction);
    this.applyContainerDirection(
      element,
      target,
      forced ? "user-override" : undefined,
      summary,
      key.inherited,
    );
    this.refreshKey(element, key.text);
  }

  private applyContainerDirection(
    element: Element,
    target: Direction,
    forcedReason: "user-override" | undefined,
    summary: DetectionSummary,
    inherited: Direction | null,
  ): void {
    const reason =
      forcedReason ?? (target === "rtl" ? "rtl-dominant-content" : "ltr-dominant-content");
    const base = inherited ?? "ltr";
    if (!forcedReason && target === base && !element.hasAttribute(APPLIED_ATTR)) {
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
    const key = this.readKey(element, text);
    // Text, inherited direction, and own dir all stable — re-detection cannot
    // reach a different decision, so skip it (the expensive part).
    if (this.sameKey(this.contentCache.get(element), key)) return;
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
    const base = key.inherited ?? "ltr";
    // ownDir is part of the signature so a site-side change of a `dir` we
    // applied is noticed on the next scan (attributes are not observed, so
    // nothing else re-triggers this element), reaching applyDirection's
    // foreign-override check instead of being short-circuited here.
    const signature = `${policy}|${result.direction}|${base}|${key.ownDir}|${result.rtl}|${result.ltr}`;
    this.contentCache.set(element, key); // state this decision was based on

    // The decision itself is unchanged (e.g. only punctuation was edited) and
    // our fix is intact — keep the DOM untouched.
    if (this.processed.get(element) === signature && element.hasAttribute(APPLIED_ATTR)) {
      return;
    }
    this.processed.set(element, signature);

    if (forced) {
      this.applyDirection(element, policy, "user-override", summary);
      this.refreshKey(element, text);
      return;
    }
    if (!result.decided) {
      this.emit(element, summary, "skipped", result.reason, null);
      return;
    }

    const target = result.direction as Direction;
    // Don't add a redundant `dir` when the inherited/base direction already
    // matches — keep DOM manipulation minimal (spec §2.4).
    if (target === base && !element.hasAttribute(APPLIED_ATTR)) {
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
    this.refreshKey(element, text);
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
    // Diagnostics are optional; when disabled, skip building the event object
    // altogether so steady-state scans allocate nothing.
    if (!this.ctx.logger.enabled) return;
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
    // Surface the underlying cause without aborting the batch (global rules:
    // never silently swallow errors).
    console.error("[BiDiFix] processing error on", describeElement(element), error);
    if (!this.ctx.logger.enabled) return;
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
  }
}
