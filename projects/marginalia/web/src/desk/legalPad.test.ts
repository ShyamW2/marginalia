import { describe, expect, it } from "vitest";
import { MARGIN_GAP, MARGIN_X, PERFORATION_GAP, RULE_LIFT, legalPadLayout } from "./legalPad.js";

// Notepad.module.css's own numbers: 34px binding, 30px band, 22px lines.
const PAD = { width: 260, height: 318, bindingHeight: 34, textTop: 64, lineHeight: 22 };

describe("legalPadLayout", () => {
  const layout = legalPadLayout(PAD);

  it("puts a rule under every line box, RULE_LIFT above its foot, a line height apart", () => {
    expect(layout.rules[0]).toBe(PAD.textTop + PAD.lineHeight - RULE_LIFT);
    for (let i = 1; i < layout.rules.length; i += 1) expect(layout.rules[i] - layout.rules[i - 1]).toBe(PAD.lineHeight);
    expect(layout.rules[layout.rules.length - 1]).toBeLessThan(PAD.height);
  });

  it("matches the 2D stylesheet's rules (a 1px line centred 4px above each line's foot)", () => {
    // `.textarea`'s gradient draws each rule at (line − 4.5px … line − 3.5px).
    expect(RULE_LIFT).toBe(4);
  });

  it("closes the header band half a line above the first line, below the perforation", () => {
    expect(layout.perforation).toBe(PAD.bindingHeight + PERFORATION_GAP);
    expect(layout.headerRule).toBe(PAD.textTop - PAD.lineHeight / 2);
    expect(layout.headerRule).toBeGreaterThan(layout.perforation);
    // `.band`: perforation 7px and header rule 19px below the binding.
    expect(layout.perforation - PAD.bindingHeight).toBe(7);
    expect(layout.headerRule - PAD.bindingHeight).toBe(19);
  });

  it("draws the double margin where the stylesheet's strokes are, clear of the text", () => {
    expect(layout.margins).toEqual([MARGIN_X, MARGIN_X + MARGIN_GAP]);
    // The textarea's left padding is margin-x + 12 = 42px.
    expect(layout.margins[1]).toBeLessThan(42);
  });

  it("draws no rules for a pad with no measured line height", () => {
    expect(legalPadLayout({ ...PAD, lineHeight: 0 }).rules).toEqual([]);
  });
});
