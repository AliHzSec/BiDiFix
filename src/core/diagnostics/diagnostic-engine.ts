import type { DiagnosticEvent, ProcessingStats } from "../../shared/types";

const WARNING_REASONS = new Set(["low-confidence", "insufficient-signal"]);

/** Aggregate a list of diagnostic events into summary statistics (spec §21). */
export function buildStats(events: readonly DiagnosticEvent[]): ProcessingStats {
  const stats: ProcessingStats = {
    processed: 0,
    fixed: 0,
    unchanged: 0,
    skipped: 0,
    warnings: 0,
    errors: 0,
  };

  for (const event of events) {
    stats.processed += 1;
    switch (event.status) {
      case "fixed":
        stats.fixed += 1;
        break;
      case "unchanged":
        stats.unchanged += 1;
        break;
      case "skipped":
        stats.skipped += 1;
        if (WARNING_REASONS.has(event.reason)) stats.warnings += 1;
        break;
      case "error":
        stats.errors += 1;
        break;
    }
  }

  return stats;
}
