import type { DirectionOverride } from "../../shared/types";
import type { EventLogger } from "../diagnostics/event-logger";
import type { RestoreManager } from "../restoration/restore-manager";

export interface EngineConfig {
  /** Host the engine is running on (for diagnostics). */
  host: string;
  /**
   * Direction policy for this run:
   *   "auto" — detect from content;
   *   "rtl" / "ltr" — force that direction on every processable block.
   * This is independent of enable/disable (spec §18 "Direction Override").
   */
  directionPolicy: DirectionOverride;
  overrideShare: number;
  minStrongChars: number;
  /** Upper bound on candidates handled per processTree() call (spec §23). */
  maxElementsPerBatch: number;
  /** CSS selectors whose matching elements and subtrees are skipped. */
  excludedSelectors: string[];
}

/** Collaborators and configuration handed to the {@link ProcessingEngine}. */
export interface ProcessingContext {
  config: EngineConfig;
  logger: EventLogger;
  restore: RestoreManager;
}
