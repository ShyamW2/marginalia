import type { RendererOptions } from "../types.js";

/**
 * How a finger on the section document may move it, per flow.
 *
 * Paginated: M31 C2. epub.js forwards touchstart/move/end `{ passive: true }`
 * (epubjs/src/contents.js), so `preventDefault()` on the forwarded event is
 * always a no-op: the real suppression of native panning has to come from CSS,
 * and the swipe is ours.
 *
 * ⚠️ Scrolled (M53.5): the same `none` killed the only way to scroll on a touch
 * screen, because the section iframe covers the whole scroller — every touch
 * starts inside it. The chapter % "stayed at 0" on the iPad because nothing
 * moved. `pan-y` hands the vertical pan back to the browser; the swipe turn is
 * already off in this flow (`allowTurnGestures` is `advance === "page"`).
 *
 * ⚠️ And the section's root must not scroll by itself. epub.js sizes the
 * iframe to the bottom of the last line of text (`Contents#textHeight` is a
 * range's `rect.bottom`), so the trailing margin always overflows the frame
 * (16 px measured). epub.js leaves the root at `overflow: visible` in this
 * flow and relies on `scrolling="no"`, which iOS ignores, so the frame turns
 * into a 16 px scroller that the pan latches onto instead of epub.js's
 * container — the one `readScrollGeometry` measures. Clipping the root can
 * only clip that blank margin: the frame already reaches the last line.
 */
export function sectionTouchRules(flow: RendererOptions["flow"]): Record<string, Record<string, string>> {
  return flow === "scrolled"
    ? { "html, body": { "touch-action": "pan-y !important" }, html: { overflow: "hidden !important" } }
    : { "html, body": { "touch-action": "none !important" } };
}
