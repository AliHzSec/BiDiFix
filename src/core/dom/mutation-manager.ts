export interface MutationManagerOptions {
  debounceMs: number;
}

/**
 * Drop nodes that are contained by another node in the set (redundant roots).
 * A node is redundant iff one of its strict ancestors is also in the set, so a
 * single parentNode walk per node replaces the pairwise O(n²) `contains` scan;
 * re-render bursts can add thousands of siblings, where the quadratic form
 * stalled the debounced flush itself. Ancestor walks stop at shadow-root
 * boundaries, matching `contains()` semantics (no boundary crossing).
 */
export function dedupeRoots(nodes: Set<Node>): Node[] {
  const out: Node[] = [];
  for (const node of nodes) {
    let current = node.parentNode;
    let redundant = false;
    while (current !== null) {
      if (nodes.has(current)) {
        redundant = true;
        break;
      }
      current = current.parentNode;
    }
    if (!redundant) out.push(node);
  }
  return out;
}

/**
 * Longest a mutation burst may be deferred before a flush is forced, as a
 * multiple of debounceMs. Without a cap, a page mutating continuously (live
 * counters, animations) could postpone fixes indefinitely.
 */
const MAX_WAIT_FACTOR = 4;

/**
 * Batches DOM mutations and hands the callback a minimal set of changed roots.
 *
 * Observes childList + characterData + subtree, but deliberately NOT attributes:
 * BiDiFix applies its fixes through the `dir` attribute, so observing attributes
 * would make our own writes retrigger the observer and risk a mutation loop
 * (spec §15, §23). Reacting to site-driven `dir` changes is a later-phase
 * concern and is called out as such.
 */
export class MutationManager {
  private observer: MutationObserver | null = null;
  private observed = new WeakSet<Node>();
  private readonly pending = new Set<Node>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pendingSince: number | null = null;

  constructor(
    private readonly onBatch: (roots: Node[]) => void,
    private readonly options: MutationManagerOptions,
  ) {}

  /**
   * Observe a target subtree. May be called for several targets (e.g. the
   * document plus each open shadow root) — mutations in a shadow tree do not
   * surface to a light-DOM observer, so each root is observed in its own right.
   */
  observe(target: Node): void {
    if (this.observed.has(target)) return;
    if (!this.observer) {
      this.observer = new MutationObserver((records) => this.enqueue(records));
    }
    this.observer.observe(target, { childList: true, characterData: true, subtree: true });
    this.observed.add(target);
  }

  private enqueue(records: MutationRecord[]): void {
    for (const record of records) {
      if (record.type === "characterData") {
        const parent = record.target.parentElement;
        if (parent) this.pending.add(parent);
        continue;
      }
      for (const node of Array.from(record.addedNodes)) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          this.pending.add(node);
        } else if (node.nodeType === Node.TEXT_NODE && node.parentElement) {
          this.pending.add(node.parentElement);
        }
      }
    }
    if (this.pending.size > 0) this.schedule();
  }

  /**
   * Trailing-edge debounce: the timer restarts on every batch, so a scan runs
   * once the page has been quiet for debounceMs instead of firing mid-typing
   * (the leading-edge form re-scanned every debounceMs throughout a typing
   * session). The delay shrinks as the burst ages so a flush still happens by
   * MAX_WAIT_FACTOR × debounceMs after the first mutation of the burst.
   */
  private schedule(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    if (this.pendingSince === null) this.pendingSince = Date.now();
    const elapsed = Date.now() - this.pendingSince;
    const maxWait = MAX_WAIT_FACTOR * this.options.debounceMs;
    const delay = Math.min(this.options.debounceMs, Math.max(maxWait - elapsed, 0));
    this.timer = setTimeout(() => this.flush(), delay);
  }

  private flush(): void {
    this.timer = null;
    this.pendingSince = null;
    if (this.pending.size === 0) return;
    const roots = dedupeRoots(this.pending);
    this.pending.clear();
    this.onBatch(roots);
  }

  disconnect(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.observed = new WeakSet<Node>();
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.pendingSince = null;
    this.pending.clear();
  }
}
