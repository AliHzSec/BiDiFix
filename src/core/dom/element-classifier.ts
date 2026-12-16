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
  | "form-field" // text input / textarea / contenteditable — set dir="auto"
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

/**
 * `<input type>` values that are NOT free-text entry. Their direction is either
 * meaningless (checkbox, file, color, range, hidden) or author-controlled chrome
 * (button, submit, reset, image), so we leave them alone. Everything else
 * (text, search, email, url, tel, password, number, or an unknown/absent type,
 * which HTML treats as text) is free-text entry and gets dir="auto" (spec §12).
 */
const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "submit",
  "reset",
  "image",
  "checkbox",
  "radio",
  "file",
  "color",
  "range",
  "hidden",
  "date",
  "datetime-local",
  "month",
  "week",
  "time",
]);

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
  // A button's label is static text, so it is detected like any other block.
  "button",
  "output",
]);

function isContentEditableHost(element: Element): boolean {
  // `isContentEditable` reflects inherited editability for attached elements.
  if (element instanceof HTMLElement && element.isContentEditable) return true;
  // Fallback for detached elements (e.g. unit tests) where the property is
  // false: honour an explicit, non-"false" contenteditable attribute.
  const attr = element.getAttribute("contenteditable");
  return attr !== null && attr !== "false";
}

/**
 * How to treat a form/editable element: "form-field" if it is free-text entry
 * we should set dir="auto" on, "skip" if it is a non-text control, otherwise
 * null (not a form/editable element at all).
 */
function classifyFormElement(element: Element, tag: string): ElementClass | null {
  if (tag === "textarea") return "form-field";
  if (tag === "input") {
    const type = (element.getAttribute("type") ?? "text").toLowerCase();
    return NON_TEXT_INPUT_TYPES.has(type) ? "skip" : "form-field";
  }
  if (isContentEditableHost(element)) return "form-field";
  return null;
}

export function classifyElement(element: Element): ElementClass {
  const tag = element.tagName.toLowerCase();
  if (SKIP_TAGS.has(tag)) return "skip";
  const form = classifyFormElement(element, tag);
  if (form !== null) return form;
  if (CODE_TAGS.has(tag)) return "code";
  if (LIST_TAGS.has(tag)) return "list";
  if (TABLE_TAGS.has(tag)) return "table";
  if (BLOCK_TAGS.has(tag)) return "block";
  return "inline";
}
