import { describe, expect, it } from "vitest";
import { keyboardLift, visibleStrip } from "./keyboardFit.js";

const bounds = { top: 90, bottom: 820 };

describe("visibleStrip", () => {
  it("is null with no keyboard, or only a hardware keyboard's bar", () => {
    expect(visibleStrip({ offsetTop: 0, height: 834 }, 834, bounds)).toBeNull();
    expect(visibleStrip({ offsetTop: 0, height: 780 }, 834, bounds)).toBeNull();
  });

  it("is the part above the keyboard, cut to the bounds", () => {
    expect(visibleStrip({ offsetTop: 0, height: 420 }, 834, bounds)).toEqual({ top: 98, bottom: 412 });
  });

  it("follows a WebKit pan through offsetTop", () => {
    expect(visibleStrip({ offsetTop: 300, height: 420 }, 834, bounds)).toEqual({ top: 308, bottom: 712 });
  });
});

describe("keyboardLift", () => {
  const strip = { top: 98, bottom: 412 };

  it("leaves a panel that already fits alone", () => {
    expect(keyboardLift(120, 250, strip)).toBe(0);
  });

  it("lifts a panel whose composer is under the keyboard", () => {
    expect(keyboardLift(300, 300, strip)).toBe(-188);
  });

  it("keeps the top (the quote) visible when the panel is taller than the strip", () => {
    expect(keyboardLift(300, 500, strip)).toBe(-202);
  });

  it("moves a panel down into a strip that WebKit panned past it", () => {
    expect(keyboardLift(200, 300, { top: 308, bottom: 712 })).toBe(108);
  });
});
