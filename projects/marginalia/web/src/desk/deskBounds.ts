/**
 * Pure geometry for keeping books on the desk (M49 §B), kept apart from the
 * components for the same reason as `deskDepthMath.ts`: it is unit-testable
 * without a DOM or a GPU.
 *
 * Every rect here is in **desk-local px**: the origin is the top-left of the
 * desk's own layer (`DeskCanvas.tsx`'s `tiltLayer`), which is the same space a
 * book's stored `ShelfState.x/y` and its `x`/`y` motion values live in.
 */

/** A book's cover footprint — `BookCover.module.css` fixes it at 168px wide,
 * 2:3. This is the book, not the draggable element around it, which also
 * carries the hover info strip (`BookActionCard`, absolutely positioned, so it
 * doesn't change the element's box — the element is exactly this size and
 * rotates about this rect's centre). */
export const BOOK_FOOTPRINT_WIDTH = 168;
export const BOOK_FOOTPRINT_HEIGHT = 252;

/** The rim around the desk, in px — owned here rather than by
 * `DeskScene3D.tsx`'s `DeskSurface` because the clamp's bound *is* the rim's
 * inner edge, and the two must not drift. The rim sits inside the desk's rect,
 * so its inner edge is this far in from each side. M49 §D widened it from
 * 10×7 to the moulding's 22×12 (`deskMoulding.ts` scales its profile from
 * these two numbers). */
export const DESK_RIM_WIDTH = 22;
export const DESK_RIM_HEIGHT = 12;

export interface DeskSize {
  width: number;
  height: number;
}

export interface DeskPoint {
  x: number;
  y: number;
}

/**
 * Half the width and height of the axis-aligned box around a footprint
 * rotated by `rotationDeg` about its own centre — which is how CSS rotates the
 * book element (default `transform-origin`), and how `DeskScene3D` yaws the 3D
 * book about the same point.
 */
export function rotatedHalfExtents(
  rotationDeg: number,
  width = BOOK_FOOTPRINT_WIDTH,
  height = BOOK_FOOTPRINT_HEIGHT,
): { halfWidth: number; halfHeight: number } {
  const radians = (rotationDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  return {
    halfWidth: (width / 2) * cos + (height / 2) * sin,
    halfHeight: (width / 2) * sin + (height / 2) * cos,
  };
}

export interface DragBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * The range a book's `x`/`y` may take on a desk this size — the shape
 * `motion`'s `dragConstraints` wants, and the whole of `clampToDesk`.
 *
 * A desk too small to hold the book on one axis pins it to that axis's
 * top/left bound rather than inverting the range: the book's top-left then
 * stays reachable, which is the edge a reader grabs.
 */
export function deskDragBounds(rotationDeg: number, desk: DeskSize, rim = DESK_RIM_WIDTH): DragBounds {
  const { halfWidth, halfHeight } = rotatedHalfExtents(rotationDeg);
  // Stored x/y is the unrotated element's top-left, so the footprint's centre
  // is half a footprint in from it.
  const left = rim + halfWidth - BOOK_FOOTPRINT_WIDTH / 2;
  const top = rim + halfHeight - BOOK_FOOTPRINT_HEIGHT / 2;
  const right = desk.width - rim - halfWidth - BOOK_FOOTPRINT_WIDTH / 2;
  const bottom = desk.height - rim - halfHeight - BOOK_FOOTPRINT_HEIGHT / 2;
  return {
    left,
    top,
    right: Math.max(left, right),
    bottom: Math.max(top, bottom),
  };
}

/**
 * Where a book stored at `position` is drawn on a desk this size: inside the
 * rim's inner edge, judged by the **rotated cover footprint**. Never written
 * back — see `DeskCanvas.tsx` for why a stored position outlives the window it
 * was saved in.
 */
export function clampToDesk(
  position: DeskPoint,
  rotationDeg: number,
  desk: DeskSize,
  rim = DESK_RIM_WIDTH,
): DeskPoint {
  const bounds = deskDragBounds(rotationDeg, desk, rim);
  return {
    x: clampToBounds(position.x, bounds.left, bounds.right),
    y: clampToBounds(position.y, bounds.top, bounds.bottom),
  };
}

/**
 * The shortest the desk may be made without the bottom rail pushing a book:
 * the lowest point of any book's rotated footprint, plus the rim. The resize
 * handle stops here (TASKS.md M49 §B: "never move a book to make room").
 */
export function lowestBookBottom(
  books: readonly { y: number; rotationDeg: number }[],
  rim = DESK_RIM_WIDTH,
): number {
  let lowest = 0;
  for (const book of books) {
    const { halfHeight } = rotatedHalfExtents(book.rotationDeg);
    lowest = Math.max(lowest, book.y + BOOK_FOOTPRINT_HEIGHT / 2 + halfHeight + rim);
  }
  return lowest;
}

/** Room below the lowest default-placed book for its hover info strip plus a
 * margin that echoes `shelfDefaults.ts`'s own 32px edge padding. */
export const CONTENT_BOTTOM_PADDING = 160;

/**
 * The height the desk asks for, before the viewport's own minimum (which CSS
 * applies, since only CSS knows `100dvh`).
 *
 * - `savedHeight` is the reader's own, from the bottom-edge handle, or
 *   `legacyDeskHeight` for a reader who has never used it; `0` for neither.
 * - `defaultPlaced` are the top edges of books with no stored position, so a
 *   fresh library still grows the desk to fit its default layout, with room
 *   under the last row for its info strip.
 * - `placed` are the books with a stored position. Each holds the desk open
 *   only as far as its own footprint and the rim. That can't push past the
 *   height the reader chose, because the rim stopped the book there, but it
 *   does stop a book being cut off the moment it leaves the default layout.
 */
export function deskRequestedHeight({
  savedHeight,
  defaultPlaced,
  placed,
  rim = DESK_RIM_WIDTH,
}: {
  savedHeight: number;
  defaultPlaced: readonly number[];
  placed: readonly { y: number; rotationDeg: number }[];
  rim?: number;
}): number {
  return Math.max(savedHeight, fitLayout(defaultPlaced), lowestBookBottom(placed, rim));
}

/**
 * The height a desk arranged before M49 had: it grew to fit its books
 * (M20.7). Taken once, from the stored rows as loaded, and used in place of a
 * saved height until the reader sets one — clamping that arrangement into a
 * viewport-high desk would rearrange it without the reader touching anything,
 * and recomputing it as books move would let every drop near the bottom grow
 * the desk again, which is the soft edge M49 replaces.
 */
export function legacyDeskHeight(storedTops: readonly number[]): number {
  return fitLayout(storedTops);
}

function fitLayout(tops: readonly number[]): number {
  return tops.length === 0 ? 0 : Math.max(...tops) + BOOK_FOOTPRINT_HEIGHT + CONTENT_BOTTOM_PADDING;
}

/** Keyboard steps for the bottom-edge handle, in px. */
export const DESK_HEIGHT_STEP = 20;
export const DESK_HEIGHT_STEP_LARGE = 120;

/** One axis of `clampToDesk`, for a caller that already has the bounds. */
export function clampToBounds(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
