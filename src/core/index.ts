/**
 * Public surface of the browser-agnostic core. Nothing reachable from here may
 * import a browser-extension API (`chrome.*` / `browser.*`) — only the DOM and
 * standard language features (spec §2.1).
 */

export { classifyChar, isStrong, type CharCategory } from "./detection/unicode-ranges";
export { countCharacters, type CharCounts } from "./detection/character-counter";
export { analyzeDirection, type DirectionAnalysis } from "./detection/confidence";
export {
  detectDirection,
  type DetectionOptions,
  type DetectionResult,
} from "./detection/direction-detector";
export { getInheritedDirection } from "./detection/direction-context";
export {
  resolveContainerDirection,
  CONTAINER_DIRECTION_THRESHOLD,
  type ContainerResolution,
} from "./detection/context-resolver";

export { classifyElement, type ElementClass } from "./dom/element-classifier";
export { scanElements, type ScanCandidate, type CandidateKind } from "./dom/dom-scanner";
export { collectOwnText } from "./dom/tree-analyzer";
export { collectOpenShadowRoots } from "./dom/shadow-dom";
export { MutationManager, type MutationManagerOptions } from "./dom/mutation-manager";

export { ProcessingEngine } from "./engine/processing-engine";
export { type EngineConfig, type ProcessingContext } from "./engine/processing-context";
export {
  compileSelectorRules,
  matchSelectorRules,
  type CompiledSelectorRule,
} from "./engine/rule-engine";

export {
  EventLogger,
  type EventLoggerOptions,
  type EventListener,
} from "./diagnostics/event-logger";
export { buildStats } from "./diagnostics/diagnostic-engine";
export { buildElementReport } from "./diagnostics/report-builder";

export { RestoreManager } from "./restoration/restore-manager";
