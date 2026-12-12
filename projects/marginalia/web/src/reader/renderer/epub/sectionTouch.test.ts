import { describe, expect, it } from "vitest";
import { sectionTouchRules } from "./sectionTouch.js";

describe("sectionTouchRules", () => {
  it("keeps native panning off in the paginated flow, where the swipe is ours (M31 C2)", () => {
    expect(sectionTouchRules("paginated")).toEqual({ "html, body": { "touch-action": "none !important" } });
  });

  it("hands the vertical pan back in the scrolled flow, or a touch screen cannot scroll (M53.5)", () => {
    const rules = sectionTouchRules("scrolled");
    expect(rules["html, body"]["touch-action"]).toBe("pan-y !important");
  });

  it("clips the section's root in the scrolled flow so the frame never scrolls by itself", () => {
    expect(sectionTouchRules("scrolled").html).toEqual({ overflow: "hidden !important" });
    expect(sectionTouchRules("paginated").html).toBeUndefined();
  });
});
