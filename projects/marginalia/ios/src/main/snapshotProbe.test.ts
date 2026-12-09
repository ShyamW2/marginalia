import { describe, expect, it } from "vitest";
import { pixelStats } from "./snapshotProbe.js";

function image(w: number, h: number, paint: (x: number, y: number) => [number, number, number, number]) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(paint(x, y), (y * w + x) * 4);
  return px;
}

describe("pixelStats (M54: the snapshot hole, re-measured in the app)", () => {
  it("counts a transparent strip as a hole, and ink against the paper", () => {
    const px = image(100, 10, (x, y) => (x >= 96 ? [0, 0, 0, 0] : y === 5 && x < 50 ? [20, 20, 20, 255] : [248, 248, 248, 255]));
    const stats = pixelStats(px, 100, 10);
    expect(stats.transparentPct).toBe(4);
    expect(stats.inkPct).toBe(5);
    expect(stats.paper).toBe("rgb(248,248,248)");
    expect(stats.inkRows).toEqual({ first: 5, last: 5, of: 10 });
  });
  it("reports 0% for an opaque page", () => {
    expect(pixelStats(image(8, 8, () => [255, 255, 255, 255]), 8, 8).transparentPct).toBe(0);
  });
});
