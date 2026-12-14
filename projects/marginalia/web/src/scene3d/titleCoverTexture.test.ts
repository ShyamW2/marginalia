import { describe, expect, it } from "vitest";
import { wrapTitle } from "./titleCoverTexture.js";

// One unit of width per character per font px / 2: a crude but monotonic
// stand-in for canvas measurement.
const measure = (text: string, fontPx: number) => (text.length * fontPx) / 2;

describe("wrapTitle (M56)", () => {
  it("keeps a short title on one line at the largest size", () => {
    expect(wrapTitle("Emma", 300, [40, 20], measure)).toEqual({ fontPx: 40, lines: ["Emma"] });
  });

  it("wraps by words, stepping the size down until it fits the line budget", () => {
    const set = wrapTitle("The Strange Case of Dr Jekyll and Mr Hyde", 200, [40, 30, 20], measure, 4);
    expect(set.lines.length).toBeLessThanOrEqual(4);
    expect(set.lines.every((l) => measure(l, set.fontPx) <= 200)).toBe(true);
    expect(set.lines.join(" ")).toBe("The Strange Case of Dr Jekyll and Mr Hyde");
  });

  it("truncates with an ellipsis when nothing fits", () => {
    const set = wrapTitle("one two three four five six", 10, [20], measure, 2);
    expect(set.lines).toHaveLength(2);
    expect(set.lines[1].endsWith("…")).toBe(true);
  });
});
