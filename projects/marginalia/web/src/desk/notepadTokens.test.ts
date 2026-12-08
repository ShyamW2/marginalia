import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrastRatio, hexToRgb } from "../controls/colorMath.js";

/**
 * M49 §E: the legal pad's text must pass contrast on its paper and on its
 * binding tape, in every theme — and dark themes get their own, dimmed yellow,
 * so the pale text there is checked against that, not the paper theme's.
 * Read straight from theme.css so a retune can't slip past.
 */
// Through a variable: Vite rewrites `new URL(literal, import.meta.url)` as one
// expression (PdfRenderer.test.ts has the same note).
const thisFileUrl = import.meta.url;
const css = readFileSync(fileURLToPath(new URL("../theme.css", thisFileUrl)), "utf8");

function block(selector: string): string {
  const start = css.indexOf(selector);
  expect(start).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf("\n}", start));
}

function token(source: string, name: string): string {
  const match = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(source);
  expect(match, name).not.toBeNull();
  return match![1];
}

function luminance(hex: string): number {
  const linear = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

const contrast = (a: string, b: string) => contrastRatio(luminance(a), luminance(b));

const THEMES = {
  paper: block(":root {"),
  ink: block(':root[data-theme="ink"]'),
  "ink (system dark)": block(':root:not([data-theme="paper"])'),
};

describe("the legal pad's colours (M49 §E)", () => {
  for (const [name, source] of Object.entries(THEMES)) {
    it(`typed text passes AA on the paper — ${name}`, () => {
      expect(contrast(token(source, "--notepad-text"), token(source, "--notepad-paper"))).toBeGreaterThanOrEqual(4.5);
    });

    it(`the binding's label passes AA on the tape — ${name}`, () => {
      expect(
        contrast(token(source, "--notepad-binding-text"), token(source, "--notepad-binding")),
      ).toBeGreaterThanOrEqual(4.5);
    });

    it(`the placeholder (text at 62%) stays legible — ${name}`, () => {
      // Composited over the paper at the stylesheet's opacity.
      const [tr, tg, tb] = hexToRgb(token(source, "--notepad-text"));
      const [pr, pg, pb] = hexToRgb(token(source, "--notepad-paper"));
      const mix = (t: number, p: number) => Math.round(p + (t - p) * 0.62);
      const hex = `#${[mix(tr, pr), mix(tg, pg), mix(tb, pb)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
      expect(contrast(hex, token(source, "--notepad-paper"))).toBeGreaterThanOrEqual(3);
    });
  }

  it("dark themes get their own, dimmed yellow", () => {
    expect(luminance(token(THEMES.ink, "--notepad-paper"))).toBeLessThan(
      luminance(token(THEMES.paper, "--notepad-paper")) / 4,
    );
    expect(token(THEMES.ink, "--notepad-paper")).toBe(token(THEMES["ink (system dark)"], "--notepad-paper"));
  });
});
