import { describe, expect, it } from "vitest";

import { classifyElement } from "../../src/core/dom/element-classifier";

function el(html: string): Element {
  const container = document.createElement("div");
  container.innerHTML = html;
  return container.firstElementChild!;
}

describe("classifyElement", () => {
  it("classifies text-entry inputs and textareas as form-field", () => {
    expect(classifyElement(el(`<input type="text">`))).toBe("form-field");
    expect(classifyElement(el(`<input type="search">`))).toBe("form-field");
    expect(classifyElement(el(`<input type="email">`))).toBe("form-field");
    expect(classifyElement(el(`<input>`))).toBe("form-field"); // defaults to text
    expect(classifyElement(el(`<textarea></textarea>`))).toBe("form-field");
  });

  it("classifies a contenteditable host as form-field", () => {
    expect(classifyElement(el(`<div contenteditable="true"></div>`))).toBe("form-field");
    expect(classifyElement(el(`<div contenteditable=""></div>`))).toBe("form-field");
    expect(classifyElement(el(`<div contenteditable="false"></div>`))).toBe("block");
  });

  it("skips non-text input controls", () => {
    for (const type of [
      "checkbox",
      "radio",
      "submit",
      "button",
      "file",
      "color",
      "range",
      "date",
    ]) {
      expect(classifyElement(el(`<input type="${type}">`))).toBe("skip");
    }
  });

  it("treats a button element as a detectable block", () => {
    expect(classifyElement(el(`<button>Send</button>`))).toBe("block");
    expect(classifyElement(el(`<output>0</output>`))).toBe("block");
  });

  it("keeps existing classifications intact", () => {
    expect(classifyElement(el(`<pre></pre>`))).toBe("code");
    expect(classifyElement(el(`<ul></ul>`))).toBe("list");
    expect(classifyElement(el(`<table></table>`))).toBe("table");
    expect(classifyElement(el(`<select></select>`))).toBe("skip");
    expect(classifyElement(el(`<p></p>`))).toBe("block");
    expect(classifyElement(el(`<span></span>`))).toBe("inline");
  });
});
