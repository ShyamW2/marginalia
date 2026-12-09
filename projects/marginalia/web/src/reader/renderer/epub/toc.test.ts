import { describe, expect, it } from "vitest";
import { chapterAtPercent, type TocEntry } from "./toc.js";

function stop(label: string, spineIndex: number, percent: number | null): TocEntry {
  return { label, href: `${label}.xhtml`, spineIndex, percent, depth: 0, offset: null };
}

describe("chapterAtPercent", () => {
  // Zero to One and East of Eden both open on a section that owns no generated
  // location, so its stop has no percent. That stop used to end the search.
  const stops = [stop("Title Page", 1, null), stop("One", 4, 2), stop("Two", 9, 30), stop("Three", 15, 70)];

  it("skips a front-matter stop with no percent instead of stopping at it", () => {
    expect(chapterAtPercent(stops, 50)?.label).toBe("Two");
    expect(chapterAtPercent(stops, 70)?.label).toBe("Three");
    expect(chapterAtPercent(stops, 100)?.label).toBe("Three");
  });

  it("falls back to the first stop before any chapter starts", () => {
    expect(chapterAtPercent(stops, 1)?.label).toBe("Title Page");
  });

  it("returns null for a book with no stops", () => {
    expect(chapterAtPercent([], 40)).toBeNull();
  });
});
