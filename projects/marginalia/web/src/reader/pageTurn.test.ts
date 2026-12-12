import { describe, expect, it } from "vitest";
import {
  chapterPageFromGeometry,
  decideTurn,
  scrollProgressFromGeometry,
  scrollPageFromGeometry,
  spreadCount,
  spreadIndex,
  type ScrollGeometry,
  type TurnGeometry,
} from "./pageTurn.js";

/** A section of `pages` page views, sitting on page view `at` (0-based). */
function geometry(at: number, pages: number, error = 0): TurnGeometry {
  const delta = 1025;
  return {
    delta,
    clientWidth: delta,
    scrollWidth: pages * delta,
    scrollLeft: at * delta + error,
  };
}

describe("spreadIndex / spreadCount", () => {
  it("counts page views and locates the current one", () => {
    expect(spreadCount(geometry(0, 4))).toBe(4);
    expect(spreadIndex(geometry(2, 4))).toBe(2);
  });

  it("is unmoved by the sub-pixel scroll error a fractional zoom produces", () => {
    // +0.5555px per turn, measured live at a 0.9 device-scale factor.
    expect(spreadIndex(geometry(2, 4, 1.1111))).toBe(2);
    expect(spreadIndex(geometry(2, 4, -1.1111))).toBe(2);
  });

  it("clamps to the section", () => {
    expect(spreadIndex(geometry(9, 4))).toBe(3);
    expect(spreadIndex(geometry(-1, 4))).toBe(0);
  });

  it("survives a zero delta rather than dividing by it", () => {
    const g = { delta: 0, clientWidth: 0, scrollWidth: 0, scrollLeft: 0 };
    expect(spreadCount(g)).toBe(1);
    expect(spreadIndex(g)).toBe(0);
  });
});

describe("chapterPageFromGeometry", () => {
  it("reads 1-based, and reaches the total on the last page view", () => {
    expect(chapterPageFromGeometry(geometry(0, 4))).toEqual({ page: 1, total: 4 });
    expect(chapterPageFromGeometry(geometry(3, 4))).toEqual({ page: 4, total: 4 });
  });

  it("does not lose a page to a negative sub-pixel error", () => {
    // epub.js's own Math.floor(start / pageWidth) reports 3 of 4 here.
    expect(chapterPageFromGeometry(geometry(3, 4, -0.6))).toEqual({
      page: 4,
      total: 4,
    });
  });
});

describe("decideTurn", () => {
  it("scrolls to the next page view inside the section", () => {
    expect(decideTurn("next", geometry(0, 4))).toEqual({ kind: "scroll", offset: 1025 });
    expect(decideTurn("next", geometry(1, 4))).toEqual({ kind: "scroll", offset: 2050 });
  });

  it("reaches the last page view of the section — the page that was skipped", () => {
    // The exact case measured live: page view 2 of 0..3, where epub.js's
    // `left <= scrollWidth` is an exact equality and lost to a +1.11px error.
    expect(decideTurn("next", geometry(2, 4, 1.1111))).toEqual({
      kind: "scroll",
      offset: 3075,
    });
  });

  it("advances the section only from the last page view", () => {
    expect(decideTurn("next", geometry(3, 4))).toEqual({ kind: "section" });
    expect(decideTurn("next", geometry(3, 4, 1.1111))).toEqual({ kind: "section" });
    expect(decideTurn("next", geometry(3, 4, -1.1111))).toEqual({ kind: "section" });
  });

  it("advances the section from a single-page-view section", () => {
    expect(decideTurn("next", geometry(0, 1))).toEqual({ kind: "section" });
  });

  it("steps back a page view, then into the previous section", () => {
    expect(decideTurn("prev", geometry(2, 4))).toEqual({ kind: "scroll", offset: 1025 });
    expect(decideTurn("prev", geometry(1, 4))).toEqual({ kind: "scroll", offset: 0 });
    expect(decideTurn("prev", geometry(0, 4))).toEqual({ kind: "section" });
    // A positive error at the first page view must not eat the turn: epub.js's
    // own `left > 0` test scrolls to a clamped 0 and does nothing visible.
    expect(decideTurn("prev", geometry(0, 4, 0.6))).toEqual({ kind: "section" });
  });

  it("tolerates a half-pixel content width in spread mode", () => {
    // An odd container width makes delta / 2 (a column) fractional, so the
    // expanded content width lands half a pixel short of a whole page view.
    const g = { delta: 1025, clientWidth: 1025, scrollWidth: 4100 - 0.5, scrollLeft: 2050 };
    expect(decideTurn("next", g)).toEqual({ kind: "scroll", offset: 3075 });
  });
});

// M40 §C5/§C8: `flow: "scrolled"`'s own progress + "reached the end" —
// PDF.md §7.4's "measure the scroll directly", never derived from the
// paginated pair above.
function scrollGeometry(scrollTop: number, scrollHeight: number, clientHeight = 800): ScrollGeometry {
  return { scrollTop, scrollHeight, clientHeight };
}

describe("scrollProgressFromGeometry", () => {
  it("reports 0% at the top of a scrollable section", () => {
    const { percent, atBottom } = scrollProgressFromGeometry(scrollGeometry(0, 4000));
    expect(percent).toBe(0);
    expect(atBottom).toBe(false);
  });

  it("reports partial progress proportionally", () => {
    const { percent, atBottom } = scrollProgressFromGeometry(scrollGeometry(1600, 4000));
    // scrollable = 4000 - 800 = 3200; 1600 / 3200 = 0.5
    expect(percent).toBeCloseTo(0.5);
    expect(atBottom).toBe(false);
  });

  it("reaches the bottom within tolerance, not only at an exact match", () => {
    // scrollable = 3200; one pixel short of exact.
    const { percent, atBottom } = scrollProgressFromGeometry(scrollGeometry(3199, 4000));
    expect(percent).toBeCloseTo(1, 2);
    expect(atBottom).toBe(true);
  });

  it("is not at the bottom well before it, even close", () => {
    const { atBottom } = scrollProgressFromGeometry(scrollGeometry(3190, 4000));
    expect(atBottom).toBe(false);
  });

  it("clamps rather than overshoots past a scrollTop beyond the scrollable range", () => {
    const { percent } = scrollProgressFromGeometry(scrollGeometry(9999, 4000));
    expect(percent).toBe(1);
  });

  it("treats a section that fits entirely on screen as fully read, not a division by zero", () => {
    const { percent, atBottom } = scrollProgressFromGeometry(scrollGeometry(0, 500));
    expect(percent).toBe(1);
    expect(atBottom).toBe(true);
    expect(Number.isNaN(percent)).toBe(false);
  });
});

// M53.5: a page in the scrolled flow is a screenful of the section's scroller.
describe("scrollPageFromGeometry", () => {
  it("counts the section in screenfuls, rounding the remainder up to a page", () => {
    // 4000 / 800 = 5 exactly; 4100 leaves a sliver that is still a page.
    expect(scrollPageFromGeometry(scrollGeometry(0, 4000))).toEqual({ page: 1, total: 5 });
    expect(scrollPageFromGeometry(scrollGeometry(0, 4100))).toEqual({ page: 1, total: 6 });
  });

  it("advances one page per screenful scrolled", () => {
    expect(scrollPageFromGeometry(scrollGeometry(799, 4000))?.page).toBe(1);
    expect(scrollPageFromGeometry(scrollGeometry(800, 4000))?.page).toBe(2);
    expect(scrollPageFromGeometry(scrollGeometry(2500, 4000))?.page).toBe(4);
  });

  it("reads the last page at the bottom, though the scroller stops short of that page's top", () => {
    // 2935 tall, 871 visible: 4 pages, and scrollTop tops out at 2064 (< 3 × 871).
    expect(scrollPageFromGeometry(scrollGeometry(2064, 2935, 871))).toEqual({ page: 4, total: 4 });
    expect(scrollPageFromGeometry(scrollGeometry(2063, 2935, 871))).toEqual({ page: 4, total: 4 });
    expect(scrollPageFromGeometry(scrollGeometry(2000, 2935, 871))).toEqual({ page: 3, total: 4 });
  });

  it("is one page when the section fits on screen", () => {
    expect(scrollPageFromGeometry(scrollGeometry(0, 600))).toEqual({ page: 1, total: 1 });
  });

  it("has no answer before the scroller has a height", () => {
    expect(scrollPageFromGeometry(scrollGeometry(0, 4000, 0))).toBeNull();
  });
});
