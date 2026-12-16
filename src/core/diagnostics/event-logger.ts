import type { DiagnosticEvent } from "../../shared/types";

export interface EventLoggerOptions {
  enabled: boolean;
  maxEvents: number;
  retentionDays: number;
}

/**
 * In-memory ring buffer of diagnostic events with size and age caps
 * (spec §22 defaults: 5000 events / 7 days). Persistence across page loads is
 * the content script's responsibility via the platform storage adapter — the
 * core stays free of any browser API.
 */
export class EventLogger {
  private events: DiagnosticEvent[] = [];

  constructor(private options: EventLoggerOptions) {}

  add(event: DiagnosticEvent): void {
    if (!this.options.enabled) return;
    this.events.push(event);
    this.enforceLimits();
  }

  getEvents(): readonly DiagnosticEvent[] {
    this.enforceLimits();
    return this.events;
  }

  clear(): void {
    this.events = [];
  }

  setOptions(options: EventLoggerOptions): void {
    this.options = options;
    this.enforceLimits();
  }

  private enforceLimits(): void {
    const cutoff = Date.now() - this.options.retentionDays * 24 * 60 * 60 * 1000;
    this.events = this.events.filter((e) => Date.parse(e.timestamp) >= cutoff);
    if (this.events.length > this.options.maxEvents) {
      this.events = this.events.slice(this.events.length - this.options.maxEvents);
    }
  }
}
