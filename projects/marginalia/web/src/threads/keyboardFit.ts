/**
 * M54: keeping an open annotation clear of the on-screen keyboard.
 *
 * On the iPad the keyboard covers roughly the bottom half of the screen and does
 * not resize the page: only `window.visualViewport` shrinks. WebKit sometimes pans
 * the page so the focused field shows, and sometimes doesn't (found on the device
 * 2026-12-10). When it does pan, the field is all that it reveals, and the quote
 * the reader is asking about scrolls off the top. So while a field inside the panel
 * has focus and the keyboard is up, the panel fits itself into the visible strip:
 * its height is capped to the strip (the body between the header and the
 * composer is the part that shrinks, `.body` being the panel's only
 * `min-height: 0` child, M58), and it moves just far
 * enough that its whole box, quote included, sits inside the strip.
 *
 * The visible strip comes from `visualViewport` (its `offsetTop` absorbs any pan
 * WebKit did), so this is right whether WebKit panned or not.
 */

/** Below this much lost height it's a hardware keyboard's shortcut bar, not a keyboard. */
export const KEYBOARD_MIN_INSET_PX = 120;
const MARGIN_PX = 8;

export interface VisibleStrip {
  top: number;
  bottom: number;
}

/**
 * The strip of the layout viewport the reader can see above the keyboard, cut to
 * `bounds` (the panel's roam bounds). Null when no keyboard is up.
 */
export function visibleStrip(
  viewport: { offsetTop: number; height: number },
  layoutHeight: number,
  bounds: { top: number; bottom: number },
): VisibleStrip | null {
  if (layoutHeight - viewport.height < KEYBOARD_MIN_INSET_PX) return null;
  const top = Math.max(viewport.offsetTop, bounds.top) + MARGIN_PX;
  const bottom = Math.min(viewport.offsetTop + viewport.height, bounds.bottom) - MARGIN_PX;
  return bottom > top ? { top, bottom } : null;
}

/**
 * How far to move the panel (added to its `top`) so a box of `height` whose top sits
 * at `naturalTop` lies inside the strip. Bottom first, then top, so a box taller
 * than the strip keeps its top (the quote) visible.
 */
export function keyboardLift(naturalTop: number, height: number, strip: VisibleStrip): number {
  let lift = 0;
  if (naturalTop + height > strip.bottom) lift = strip.bottom - (naturalTop + height);
  if (naturalTop + lift < strip.top) lift = strip.top - naturalTop;
  return lift;
}
