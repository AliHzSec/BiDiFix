import type { Direction, SelectorRule } from "../../shared/types";

/** A validated selector rule that forces a concrete direction (not "auto"). */
export interface CompiledSelectorRule {
  selector: string;
  direction: Direction;
}

/**
 * Compile user-supplied selector rules (spec §18) into a safe, actionable set:
 * drop "auto" rules (they mean "detect normally") and any rule whose selector is
 * syntactically invalid, so a bad rule can never throw during processing. A
 * `probe` element is used to validate selectors once, up front.
 */
export function compileSelectorRules(
  rules: SelectorRule[],
  probe: Element | null,
): CompiledSelectorRule[] {
  const compiled: CompiledSelectorRule[] = [];
  for (const rule of rules) {
    if (rule.direction !== "rtl" && rule.direction !== "ltr") continue;
    if (probe) {
      try {
        probe.matches(rule.selector);
      } catch {
        console.warn("[BiDiFix] ignoring invalid custom-rule selector:", rule.selector);
        continue;
      }
    }
    compiled.push({ selector: rule.selector, direction: rule.direction });
  }
  return compiled;
}

/**
 * Find every element under `root` (inclusive) targeted by a compiled rule, with
 * the direction to force on it. If an element matches several rules the first
 * wins, matching the author's rule order.
 */
export function matchSelectorRules(
  root: Element,
  rules: CompiledSelectorRule[],
): Map<Element, Direction> {
  const matches = new Map<Element, Direction>();
  if (rules.length === 0) return matches;
  for (const rule of rules) {
    if (root.matches(rule.selector) && !matches.has(root)) {
      matches.set(root, rule.direction);
    }
    for (const el of Array.from(root.querySelectorAll(rule.selector))) {
      if (!matches.has(el)) matches.set(el, rule.direction);
    }
  }
  return matches;
}
