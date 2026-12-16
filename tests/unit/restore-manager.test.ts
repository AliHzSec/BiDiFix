import { beforeEach, describe, expect, it } from "vitest";
import { RestoreManager } from "../../src/core/restoration/restore-manager";

describe("RestoreManager", () => {
  let rm: RestoreManager;

  beforeEach(() => {
    rm = new RestoreManager();
    document.body.innerHTML = "";
  });

  it("applies dir and reverts to no attribute when there was none", () => {
    const div = document.createElement("div");
    rm.apply(div, "rtl");
    expect(div.getAttribute("dir")).toBe("rtl");
    expect(div.getAttribute("data-bidifix-applied")).toBe("rtl");

    expect(rm.restore(div)).toBe(true);
    expect(div.hasAttribute("dir")).toBe(false);
    expect(div.hasAttribute("data-bidifix-applied")).toBe(false);
  });

  it("reverts to the original dir value", () => {
    const div = document.createElement("div");
    div.setAttribute("dir", "ltr");
    rm.apply(div, "rtl");
    rm.restore(div);
    expect(div.getAttribute("dir")).toBe("ltr");
  });

  it("does not clobber a dir the site changed after us", () => {
    const div = document.createElement("div");
    rm.apply(div, "rtl");
    div.setAttribute("dir", "ltr"); // site overwrote it
    rm.restore(div);
    expect(div.getAttribute("dir")).toBe("ltr"); // left as the site set it
    expect(div.hasAttribute("data-bidifix-applied")).toBe(false); // markers cleared
  });

  it("restoreAll reverts every marked element under a root (inclusive)", () => {
    document.body.innerHTML = `<section><p>a</p><p>b</p></section>`;
    const section = document.body.firstElementChild as Element;
    const [p1, p2] = Array.from(section.querySelectorAll("p"));
    rm.apply(section, "rtl");
    rm.apply(p1!, "rtl");
    rm.apply(p2!, "rtl");

    expect(rm.restoreAll(document.body)).toBe(3);
    expect(section.hasAttribute("dir")).toBe(false);
    expect(p1!.hasAttribute("dir")).toBe(false);
    expect(p2!.hasAttribute("dir")).toBe(false);
  });
});
