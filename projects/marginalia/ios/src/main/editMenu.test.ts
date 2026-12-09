import { describe, expect, it } from "vitest";
import { isEditable } from "./editMenu.js";

describe("isEditable (M54: where iOS's edit menu is kept)", () => {
  it("keeps the menu in text fields, so Paste survives", () => {
    expect(isEditable({ tagName: "INPUT", type: "password" })).toBe(true);
    expect(isEditable({ tagName: "INPUT", type: "" })).toBe(true);
    expect(isEditable({ tagName: "textarea" })).toBe(true);
    expect(isEditable({ tagName: "DIV", isContentEditable: true })).toBe(true);
  });
  it("suppresses it everywhere else, reading text included", () => {
    expect(isEditable(null)).toBe(false);
    expect(isEditable({ tagName: "BODY" })).toBe(false);
    expect(isEditable({ tagName: "IFRAME" })).toBe(false);
    expect(isEditable({ tagName: "INPUT", type: "checkbox" })).toBe(false);
    expect(isEditable({ tagName: "INPUT", type: "range" })).toBe(false);
    expect(isEditable({ tagName: "TEXTAREA", readOnly: true })).toBe(false);
  });
});
