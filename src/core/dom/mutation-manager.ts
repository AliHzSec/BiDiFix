export interface MutationManagerOptions {
  debounceMs: number;
}

/** Drop nodes that are contained by another node in the set (redundant roots). */
export function dedupeRoots(nodes: Set<Node>): Node[] {
  const arr = Array.from(nodes);
  return arr.filter((node) => !arr.some((other) => other !== node && other.contains(node)));
}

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

  private schedule(): void {
    if (this.timer !== null) return;
    this.timer = setTimeout(() => this.flush(), this.options.debounceMs);
  }

  private flush(): void {
    this.timer = null;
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
    this.pending.clear();
  }
}
