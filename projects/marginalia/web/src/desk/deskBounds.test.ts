import { describe, expect, it } from "vitest";
import {
  BOOK_FOOTPRINT_HEIGHT,
  BOOK_FOOTPRINT_WIDTH,
  CONTENT_BOTTOM_PADDING,
  DESK_RIM_WIDTH,
  clampToDesk,
  deskDragBounds,
  deskRequestedHeight,
  legacyDeskHeight,
  lowestBookBottom,
  rotatedHalfExtents,
} from "./deskBounds.js";

const DESK = { width: 1200, height: 900 };

/**
 * The four corners of a book's cover, rotated the way CSS rotates the element
 * (clockwise-positive, about the footprint's centre) — computed from the
 * corners themselves rather than from `rotatedHalfExtents`, so the test is not
 * the implementation checking itself.
 */
function footprintCorners(x: number, y: number, rotationDeg: number): { x: number; y: number }[] {
  const cx = x + BOOK_FOOTPRINT_WIDTH / 2;
  const cy = y + BOOK_FOOTPRINT_HEIGHT / 2;
  const r = (rotationDeg * Math.PI) / 180;
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sy]) => {
    const dx = (sx * BOOK_FOOTPRINT_WIDTH) / 2;
    const dy = (sy * BOOK_FOOTPRINT_HEIGHT) / 2;
    return {
      x: cx + dx * Math.cos(r) - dy * Math.sin(r),
      y: cy + dx * Math.sin(r) + dy * Math.cos(r),
    };
  });
}

function extent(x: number, y: number, rotationDeg: number) {
  const corners = footprintCorners(x, y, rotationDeg);
  return {
    left: Math.min(...corners.map((c) => c.x)),
    right: Math.max(...corners.map((c) => c.x)),
    top: Math.min(...corners.map((c) => c.y)),
    bottom: Math.max(...corners.map((c) => c.y)),
  };
}

const FAR = 100_000;
const CASES: { name: string; position: { x: number; y: number }; edges: ("left" | "right" | "top" | "bottom")[] }[] = [
  { name: "left edge", position: { x: -FAR, y: 300 }, edges: ["left"] },
  { name: "right edge", position: { x: FAR, y: 300 }, edges: ["right"] },
  { name: "top edge", position: { x: 400, y: -FAR }, edges: ["top"] },
  { name: "bottom edge", position: { x: 400, y: FAR }, edges: ["bottom"] },
  { name: "top-left corner", position: { x: -FAR, y: -FAR }, edges: ["left", "top"] },
  { name: "top-right corner", position: { x: FAR, y: -FAR }, edges: ["right", "top"] },
  { name: "bottom-left corner", position: { x: -FAR, y: FAR }, edges: ["left", "bottom"] },
  { name: "bottom-right corner", position: { x: FAR, y: FAR }, edges: ["right", "bottom"] },
];

describe("clampToDesk", () => {
  for (const rotation of [-4, 0, 4]) {
    for (const { name, position, edges } of CASES) {
      it(`stops a book at the rim's inner edge — ${name}, ${rotation}°`, () => {
        const clamped = clampToDesk(position, rotation, DESK);
        const box = extent(clamped.x, clamped.y, rotation);
        // Inside the rim on every side…
        expect(box.left).toBeGreaterThanOrEqual(DESK_RIM_WIDTH - 1e-9);
        expect(box.top).toBeGreaterThanOrEqual(DESK_RIM_WIDTH - 1e-9);
        expect(box.right).toBeLessThanOrEqual(DESK.width - DESK_RIM_WIDTH + 1e-9);
        expect(box.bottom).toBeLessThanOrEqual(DESK.height - DESK_RIM_WIDTH + 1e-9);
        // …and touching it on the side(s) it was pushed into — a corner of the
        // rotated cover, not the unrotated element, is what meets the rim.
        const touching = {
          left: box.left - DESK_RIM_WIDTH,
          top: box.top - DESK_RIM_WIDTH,
          right: DESK.width - DESK_RIM_WIDTH - box.right,
          bottom: DESK.height - DESK_RIM_WIDTH - box.bottom,
        };
        for (const edge of edges) expect(touching[edge]).toBeCloseTo(0, 9);
      });
    }
  }

  it("leaves a book that is already on the desk exactly where it is", () => {
    expect(clampToDesk({ x: 300, y: 200 }, 4, DESK)).toEqual({ x: 300, y: 200 });
  });

  it("lets a rotated book sit further in than its unrotated element would allow", () => {
    // At 0° the element's own left edge is the cover's; at 4° a corner pokes
    // out past it, so the book must stop a little further in.
    expect(deskDragBounds(4, DESK).left).toBeGreaterThan(deskDragBounds(0, DESK).left);
  });

  it("pins a book to the top-left bound when the desk is too small to hold it", () => {
    const tiny = { width: 100, height: 100 };
    const bounds = deskDragBounds(0, tiny);
    expect(bounds.right).toBe(bounds.left);
    expect(bounds.bottom).toBe(bounds.top);
    expect(clampToDesk({ x: 50, y: 50 }, 0, tiny)).toEqual({ x: DESK_RIM_WIDTH, y: DESK_RIM_WIDTH });
  });
});

describe("rotatedHalfExtents", () => {
  it("is the footprint's own half size unrotated, and swaps at a quarter turn", () => {
    expect(rotatedHalfExtents(0)).toEqual({
      halfWidth: BOOK_FOOTPRINT_WIDTH / 2,
      halfHeight: BOOK_FOOTPRINT_HEIGHT / 2,
    });
    const quarter = rotatedHalfExtents(90);
    expect(quarter.halfWidth).toBeCloseTo(BOOK_FOOTPRINT_HEIGHT / 2, 9);
    expect(quarter.halfHeight).toBeCloseTo(BOOK_FOOTPRINT_WIDTH / 2, 9);
  });
});

describe("lowestBookBottom", () => {
  it("is the lowest rotated corner of any book, plus the rim", () => {
    const books = [
      { y: 100, rotationDeg: 0 },
      { y: 400, rotationDeg: -4 },
    ];
    const expected = extent(0, 400, -4).bottom + DESK_RIM_WIDTH;
    expect(lowestBookBottom(books)).toBeCloseTo(expected, 9);
  });

  it("is zero for an empty desk", () => {
    expect(lowestBookBottom([])).toBe(0);
  });
});

describe("deskRequestedHeight", () => {
  const fit = (top: number) => top + BOOK_FOOTPRINT_HEIGHT + CONTENT_BOTTOM_PADDING;
  const flat = (...tops: number[]) => tops.map((y) => ({ y, rotationDeg: 0 }));

  it("uses the saved height when the books fit inside it", () => {
    expect(deskRequestedHeight({ savedHeight: 1000, defaultPlaced: [], placed: flat(0, 300) })).toBe(1000);
  });

  it("still grows past a saved height for books that have never been placed", () => {
    expect(deskRequestedHeight({ savedHeight: 600, defaultPlaced: [560], placed: [] })).toBe(fit(560));
  });

  it("keeps a just-placed book on the desk when it leaves the default layout", () => {
    // Placed at 1000 while the default layout held the desk open; the layout
    // term is gone now, and the book itself has to hold the rail.
    const height = deskRequestedHeight({ savedHeight: 600, defaultPlaced: [], placed: flat(0, 1000) });
    expect(height).toBe(1000 + BOOK_FOOTPRINT_HEIGHT + DESK_RIM_WIDTH);
  });

  it("doesn't grow when a placed book sits against the bottom rim", () => {
    // The rim stopped the book at exactly this height, so it asks for no more.
    const saved = 1200;
    const atRim = saved - DESK_RIM_WIDTH - BOOK_FOOTPRINT_HEIGHT;
    expect(deskRequestedHeight({ savedHeight: saved, defaultPlaced: [], placed: flat(atRim) })).toBe(saved);
  });

  it("asks for nothing on an empty desk, leaving the viewport minimum to CSS", () => {
    expect(deskRequestedHeight({ savedHeight: 0, defaultPlaced: [], placed: [] })).toBe(0);
  });
});

describe("legacyDeskHeight", () => {
  it("is the pre-M49 fit: the lowest stored book plus its info-strip room", () => {
    expect(legacyDeskHeight([0, 1400, 300])).toBe(1400 + BOOK_FOOTPRINT_HEIGHT + CONTENT_BOTTOM_PADDING);
    expect(legacyDeskHeight([])).toBe(0);
  });
});
