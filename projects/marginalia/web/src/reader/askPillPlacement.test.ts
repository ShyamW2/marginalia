import { describe, expect, it } from "vitest";
import { PILL_CLEARANCE_PX, edgeNudge, pillPlacement } from "./askPillPlacement.js";

describe("pillPlacement (M50.5 B2)", () => {
  describe("iOS's menu showing (touch in Safari)", () => {
    it("is above in the top half, where iOS's menu is below", () => {
      expect(pillPlacement("touch", 100, 120, 1000, true)).toBe("above");
      expect(pillPlacement("touch", 470, 499, 1000, true)).toBe("above");
    });
    it("is below from halfway down, where iOS's menu flips above", () => {
      expect(pillPlacement("touch", 480, 500, 1000, true)).toBe("below");
      expect(pillPlacement("touch", 830, 850, 1000, true)).toBe("below");
    });
  });

  describe("no iOS menu (mouse, trackpad, or the app after M54)", () => {
    it("is above wherever there is room", () => {
      expect(pillPlacement("mouse", 500, 520, 1000, true)).toBe("above");
      expect(pillPlacement("mouse", 970, 990, 1000, true)).toBe("above");
      expect(pillPlacement("touch", 900, 920, 1000, false)).toBe("above");
    });
    it("goes below only when the selection is too close to the top", () => {
      expect(pillPlacement("mouse", PILL_CLEARANCE_PX - 1, 70, 1000, true)).toBe("below");
      expect(pillPlacement("touch", 20, 40, 1000, false)).toBe("below");
      expect(pillPlacement("mouse", PILL_CLEARANCE_PX, 80, 1000, true)).toBe("above");
    });
  });
});

describe("edgeNudge", () => {
  it("is zero when the pill already fits", () => {
    expect(edgeNudge(100, 400, 800)).toBe(0);
  });

  it("pushes right off the left edge, keeping the margin", () => {
    expect(edgeNudge(-60, 260, 800)).toBe(68);
  });

  it("pulls left off the right edge, keeping the margin", () => {
    expect(edgeNudge(600, 900, 800)).toBe(-108);
  });

  it("keeps the start edge on screen when the pill is wider than the window", () => {
    expect(edgeNudge(-10, 900, 800)).toBe(18);
    expect(edgeNudge(100, 1000, 800)).toBe(-92);
  });
});
