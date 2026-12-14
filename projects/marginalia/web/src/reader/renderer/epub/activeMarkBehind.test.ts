import { describe, expect, it } from "vitest";
import {
  ACTIVE_HIGHLIGHT_NAME,
  activeHighlightCss,
  clearActiveBehind,
  nudgeRepaint,
  paintActiveBehind,
  supportsHighlightApi,
} from "./activeMarkBehind.js";

describe("activeMarkBehind (M56)", () => {
  it("colours the named highlight behind the text at the given strength", () => {
    expect(activeHighlightCss("#d9a", 0.95)).toBe(
      `::highlight(${ACTIVE_HIGHLIGHT_NAME}) { background-color: color-mix(in srgb, #d9a 95%, transparent); }`,
    );
  });

  it("reports no support, and paints nothing, where the API is missing (jsdom)", () => {
    expect(supportsHighlightApi(window)).toBe(false);
    const range = document.createRange();
    range.selectNodeContents(document.body);
    expect(paintActiveBehind(range, "#000", 0.5)).toBe(false);
    expect(() => clearActiveBehind(document)).not.toThrow();
  });

  it("registers one Highlight and one style rule where the API exists", () => {
    const registry = new Map<string, unknown>();
    class FakeHighlight {
      ranges: Range[];
      constructor(...ranges: Range[]) {
        this.ranges = ranges;
      }
    }
    const win = window as unknown as { CSS: unknown; Highlight: unknown };
    const savedCss = win.CSS;
    win.CSS = { highlights: registry };
    win.Highlight = FakeHighlight;
    try {
      document.body.innerHTML = "<p>some text</p>";
      const range = document.createRange();
      range.selectNodeContents(document.body.firstChild!);
      expect(paintActiveBehind(range, "#abc", 0.6)).toBe(true);
      expect(paintActiveBehind(range, "#abc", 0.6)).toBe(true);
      expect((registry.get(ACTIVE_HIGHLIGHT_NAME) as FakeHighlight).ranges[0]).toBe(range);
      expect(document.querySelectorAll("#marginalia-active-highlight")).toHaveLength(1);
      clearActiveBehind(document);
      expect(registry.has(ACTIVE_HIGHLIGHT_NAME)).toBe(false);
    } finally {
      win.CSS = savedCss;
      delete win.Highlight;
    }
  });

  it("nudges the body for two frames and restores its own opacity, once per burst", async () => {
    document.body.style.opacity = "";
    nudgeRepaint(document);
    nudgeRepaint(document);
    expect(document.body.style.opacity).toBe("0.9999");
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))));
    expect(document.body.style.opacity).toBe("");
  });
});
