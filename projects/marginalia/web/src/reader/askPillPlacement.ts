/**
 * M50.5 B2: where the selection pill goes.
 *
 * **When iOS shows its text edit menu** (a touch selection in Safari: web
 * content cannot suppress it, NOTES.md "M50.5 §A" A3), the pill takes the other
 * side of the selection. iOS puts its menu ~15 px below the selection while the
 * selection sits in the top half of the viewport, and above it from halfway
 * down (operator-calibrated on the iPad, 2026-12-09). So the pill is above in
 * the top half and below in the bottom half.
 *
 * **When there is no iOS menu** (a mouse, an iPad trackpad, or the app once
 * M54 suppresses the menu natively), the pill is above the selection, unless
 * there is no room above, near the top of the window. Then it goes below.
 */

export type PillPlacement = "above" | "below";
export type SelectionInput = "touch" | "mouse";

/** Fraction of the viewport's height, at the selection's bottom edge, from
 * which iOS draws its menu above the selection. Measured on the device. */
export const IOS_MENU_FLIP_FRACTION = 0.5;

/** Whether the host shows iOS's edit menu over a touch selection. True in
 * Safari, where nothing can suppress it. ⚠️ M54: the Capacitor app suppresses
 * the menu natively (decisions.md 2026-12-08, M50.5 §A), and must report that
 * as a host capability that replaces this constant, never as a platform check
 * (IPAD.md §3.4). */
export const HOST_SHOWS_EDIT_MENU = true;

/** The room an `above` pill needs between the selection's top and the window's
 * top: its height (one row, ~40 px), its 8 px gap, and the 8 px edge margin. */
export const PILL_CLEARANCE_PX = 56;

export function pillPlacement(
  input: SelectionInput,
  selectionTopViewportY: number,
  selectionBottomViewportY: number,
  viewportHeight: number,
  hostShowsEditMenu: boolean = HOST_SHOWS_EDIT_MENU,
): PillPlacement {
  if (input === "touch" && hostShowsEditMenu && viewportHeight > 0) {
    return selectionBottomViewportY >= viewportHeight * IOS_MENU_FLIP_FRACTION ? "below" : "above";
  }
  return selectionTopViewportY < PILL_CLEARANCE_PX ? "below" : "above";
}

/** Space kept between the pill and the window's edge. */
export const PILL_EDGE_MARGIN_PX = 8;

/**
 * How far to shift the pill along one axis so that `[start, end]` (its box, in
 * viewport px) sits inside `[margin, extent - margin]`. Zero when it already
 * fits. When the box is wider than the space, its start edge wins, so the
 * pill's first controls (the kind dots) stay on screen.
 */
export function edgeNudge(start: number, end: number, extent: number, margin = PILL_EDGE_MARGIN_PX): number {
  const min = margin;
  const max = extent - margin;
  if (start < min) return min - start;
  if (end > max) return Math.max(max - end, min - start);
  return 0;
}
