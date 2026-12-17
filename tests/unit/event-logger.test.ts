import { describe, expect, it } from "vitest";

import { EventLogger } from "../../src/core/diagnostics/event-logger";
import type { DiagnosticEvent } from "../../src/shared/types";

const OPTS = { enabled: true, maxEvents: 5, retentionDays: 7 };
const DAY_MS = 24 * 60 * 60 * 1000;

function event(element: string, timestamp = new Date().toISOString()): DiagnosticEvent {
  return {
    timestamp,
    host: "test.local",
    element,
    directionDetected: "rtl",
    rtlCharacters: 3,
    ltrCharacters: 0,
    confidence: 1,
    previousDirection: null,
    appliedDirection: "rtl",
    status: "fixed",
    reason: "rtl-dominant-content",
  };
}

describe("EventLogger", () => {
  it("collects events and notifies subscribers while enabled", () => {
    const logger = new EventLogger(OPTS);
    expect(logger.enabled).toBe(true);
    const seen: DiagnosticEvent[] = [];
    logger.subscribe((e) => seen.push(e));
    logger.add(event("a"));
    expect(seen.map((e) => e.element)).toEqual(["a"]);
    expect(logger.getEvents()).toHaveLength(1);
  });

  it("drops events while disabled and reports enabled=false", () => {
    const logger = new EventLogger({ enabled: false, maxEvents: 5, retentionDays: 7 });
    expect(logger.enabled).toBe(false);
    const seen: DiagnosticEvent[] = [];
    logger.subscribe((e) => seen.push(e));
    logger.add(event("a"));
    expect(seen).toHaveLength(0);
    expect(logger.getEvents()).toHaveLength(0);
  });

  it("becomes active when re-enabled via setOptions", () => {
    const logger = new EventLogger({ enabled: false, maxEvents: 5, retentionDays: 7 });
    logger.add(event("dropped"));
    logger.setOptions(OPTS);
    expect(logger.enabled).toBe(true);
    logger.add(event("kept"));
    expect(logger.getEvents().map((e) => e.element)).toEqual(["kept"]);
  });

  it("trims to maxEvents on add, dropping the oldest", () => {
    const logger = new EventLogger(OPTS);
    for (let i = 0; i < 8; i++) logger.add(event(`e${i}`));
    const events = logger.getEvents();
    expect(events).toHaveLength(5);
    expect(events[0].element).toBe("e3");
    expect(events[4].element).toBe("e7");
  });

  it("prunes events older than the retention window on read", () => {
    const logger = new EventLogger(OPTS);
    logger.add(event("fresh"));
    logger.add(event("old", new Date(Date.now() - 8 * DAY_MS).toISOString()));
    expect(logger.getEvents().map((e) => e.element)).toEqual(["fresh"]);
  });
});
