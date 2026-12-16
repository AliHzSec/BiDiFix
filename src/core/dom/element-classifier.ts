/**
 * Classifies DOM elements into how BiDiFix should treat them. Classification is
 * structural and semantic only — it never keys off site-specific CSS classes
 * (spec §2.3).
 */

export type ElementClass =
  | "block" // a text container whose base direction we may set
  | "code" // code/pre — forced LTR, never direction-detected
  | "list" // ul/ol — direction resolved from its items as a whole
  | "table" // table — direction (column order) resolved from its cells
  | "editable" // inputs / contenteditable — protected, skipped for safety
  | "skip" // element (and subtree) we never touch
  | "inline"; // inline flow content handled as part of its block ancestor

/** List containers whose direction is resolved from their items collectively. */
const LIST_TAGS = new Set(["ul", "ol"]);

/** Table containers whose column direction is resolved from their cells. */
const TABLE_TAGS = new Set(["table"]);

/** Elements (and their entire subtrees) we never process. */
const SKIP_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "template",
  "head",
  "link",
  "meta",
  "title",
  "svg",
  "canvas",
  "math",
  "iframe",
  "object",
  "embed",
  "audio",
  "video",
  "img",
  "picture",
  "source",
  "track",
  "map",
  "area",
  "select",
  "option",
  "optgroup",
  "datalist",
]);

/** Code-ish elements: always LTR, never direction-detected (spec §8). */
const CODE_TAGS = new Set(["pre", "code", "kbd", "samp", "var", "tt"]);

/** Form controls whose value/caret behaviour we must not disturb (spec §12). */
const FORM_INPUT_TAGS = new Set(["input", "textarea"]);

/**
 * Block-level / text-container elements whose base direction may be set.
 * Generic containers (div, span, section, …) are included so the scanner also
 * works on framework-rendered markup that avoids semantic tags (spec §4.4).
 */
const BLOCK_TAGS = new Set([
  "p",
  "div",
  "section",
  "article",
  "main",
  "header",
  "footer",
  "aside",
  "nav",
  "li",
  "dd",
  "dt",
  "dl",
  "td",
  "th",
  "caption",
  "blockquote",
  "figcaption",
  "figure",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "label",
  "summary",
  "details",
  "address",
  "fieldset",
  "legend",
]);

function isEditable(element: Element): boolean {
  const tag = element.tagName.toLowerCase();
  if (FORM_INPUT_TAGS.has(tag)) return true;
  // `isContentEditable` reflects inherited editability for attached elements.
  if (element instanceof HTMLElement && element.isContentEditable) return true;
  // Fallback for detached elements (e.g. unit tests) where the property is
  // false: honour an explicit, non-"false" contenteditable attribute.
  const attr = element.getAttribute("contenteditable");
  return attr !== null && attr !== "false";
}

export function classifyElement(element: Element): ElementClass {
  const tag = element.tagName.toLowerCase();
  if (SKIP_TAGS.has(tag)) return "skip";
  if (isEditable(element)) return "editable";
  if (CODE_TAGS.has(tag)) return "code";
  if (LIST_TAGS.has(tag)) return "list";
  if (TABLE_TAGS.has(tag)) return "table";
  if (BLOCK_TAGS.has(tag)) return "block";
  return "inline";
}
