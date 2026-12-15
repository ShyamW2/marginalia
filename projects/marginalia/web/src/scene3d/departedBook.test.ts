import { afterEach, describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { claimDeparture, isBookDeparted, resetDeparturesForTest, useDepartedVisibility } from "./departedBook.js";

afterEach(() => resetDeparturesForTest());

describe("departure claims (M59)", () => {
  it("hides a book while any claim holds it, and shows it when the last goes", () => {
    const releaseBridge = claimDeparture("a");
    const release3D = claimDeparture("a");
    expect(isBookDeparted("a")).toBe(true);
    releaseBridge();
    // The put-down's own claim is gone, but its 3D copy is still drawn.
    expect(isBookDeparted("a")).toBe(true);
    release3D();
    expect(isBookDeparted("a")).toBe(false);
  });

  it("treats a second release of the same claim as a no-op", () => {
    const first = claimDeparture("a");
    const second = claimDeparture("a");
    first();
    first();
    expect(isBookDeparted("a")).toBe(true);
    second();
    expect(isBookDeparted("a")).toBe(false);
  });

  it("writes visibility synchronously, inside the call that claims", () => {
    const seen: boolean[] = [];
    renderHook(() => useDepartedVisibility("a", (visible) => seen.push(visible)));
    expect(seen).toEqual([true]);
    const release = claimDeparture("a");
    // No render, no effect flush: the listener ran inside claimDeparture, which
    // is what lets a claim made in a frame callback land before that frame.
    expect(seen).toEqual([true, false]);
    claimDeparture("b")();
    expect(seen).toEqual([true, false]);
    release();
    expect(seen).toEqual([true, false, true]);
  });

  it("starts hidden when the book is already claimed at mount", () => {
    const release = claimDeparture("a");
    const seen: boolean[] = [];
    renderHook(() => useDepartedVisibility("a", (visible) => seen.push(visible)));
    expect(seen).toEqual([false]);
    release();
  });
});
