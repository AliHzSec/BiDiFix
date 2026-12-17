import type { DiagnosticEvent } from "../../shared/types";

export interface EventLoggerOptions {
  enabled: boolean;
  maxEvents: number;
  retentionDays: number;
}

/**
 * Minimum interval between age-based retention sweeps on the hot path (add).
 * Size is trimmed on every add, but re-parsing every timestamp in the buffer
 * per event — what the previous per-add sweep did once the buffer filled —
 * cost more than the scanning itself. Age pruning therefore runs lazily: a
 * cheap timestamp check per add, and the actual sweep at most this often and
 * on every read (reads are off the hot path).
 */
const RETENTION_SWEEP_INTERVAL_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * In-memory ring buffer of diagnostic events with size and age caps
 * (spec §22 defaults: 5000 events / 7 days). Persistence across page loads is
 * the content script's responsibility via the platform storage adapter — the
 * core stays free of any browser API.
 */
export type EventListener = (event: DiagnosticEvent) => void;

export class EventLogger {
  private events: DiagnosticEvent[] = [];
  private lastSweep = Date.now();
  private readonly listeners = new Set<EventListener>();

  constructor(private options: EventLoggerOptions) {}

  /** Whether collection is active; lets hot-path callers skip building events. */
  get enabled(): boolean {
    return this.options.enabled;
  }

  /** Observe each accepted event (used to forward events to a central store). */
  subscribe(listener: EventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  add(event: DiagnosticEvent): void {
    if (!this.options.enabled) return;
    this.events.push(event);
    this.trimToSize();
    this.sweepIfDue();
    for (const listener of this.listeners) listener(event);
  }

  getEvents(): readonly DiagnosticEvent[] {
    // Unthrottled sweep: reads (popup stats, flush handlers) are rare and
    // must reflect the retention window exactly.
    this.sweepRetention();
    this.trimToSize();
    return this.events;
  }

  clear(): void {
    this.events = [];
  }

  setOptions(options: EventLoggerOptions): void {
    this.options = options;
    this.sweepRetention();
    this.trimToSize();
  }

  private trimToSize(): void {
    const excess = this.events.length - this.options.maxEvents;
    if (excess > 0) this.events.splice(0, excess);
  }

  private sweepIfDue(): void {
    if (Date.now() - this.lastSweep < RETENTION_SWEEP_INTERVAL_MS) return;
    this.sweepRetention();
  }

  private sweepRetention(): void {
    this.lastSweep = Date.now();
    const cutoff = this.lastSweep - this.options.retentionDays * DAY_MS;
    this.events = this.events.filter((e) => Date.parse(e.timestamp) >= cutoff);
  }
}
