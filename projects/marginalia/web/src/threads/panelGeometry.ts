/** Small, deterministic string hash — good enough to seed a stable jitter,
 * not for security. Same pattern as the desk's shelfDefaults.ts. */
function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

/**
 * M14 sticky-note tilt (decisions.md 2026-07-27): "a deterministic 0.5-1.5°
 * tilt derived from the highlight id so it never jitters between renders" —
 * derived once per highlight, never randomized, so re-renders (and reopening
 * the same highlight later) always land on the same angle.
 */
export function panelTiltDeg(highlightId: string): number {
  const hash = hashString(highlightId);
  const magnitude = 0.5 + (hash % 100) / 100; // 0.5-1.5°
  const sign = hash & 1 ? 1 : -1;
  return magnitude * sign;
}

/**
 * Pulls a rect back inside a bounding rect by the smallest amount necessary,
 * expressed as an adjustment to the (dx, dy) offset that produced it — used
 * both to keep a live drag inside the stage and to clamp a persisted offset
 * that's gone stale (the stage resized, the margin setting changed, etc.)
 * back into view on reopen.
 */
export function clampPanelOffset(
  panelRect: { left: number; right: number; top: number; bottom: number },
  stageRect: { left: number; right: number; top: number; bottom: number },
  dx: number,
  dy: number,
): { dx: number; dy: number } {
  let clampedDx = dx;
  let clampedDy = dy;
  if (panelRect.left < stageRect.left) clampedDx += stageRect.left - panelRect.left;
  if (panelRect.right > stageRect.right) clampedDx -= panelRect.right - stageRect.right;
  if (panelRect.top < stageRect.top) clampedDy += stageRect.top - panelRect.top;
  if (panelRect.bottom > stageRect.bottom) clampedDy -= panelRect.bottom - stageRect.bottom;
  return { dx: clampedDx, dy: clampedDy };
}

/**
 * M58: the panel's box **without its transforms**, where it will sit once the
 * unfold has finished: its layout position plus the drag offset.
 *
 * ⚠️ Not `getBoundingClientRect()`. The panel mounts with motion's `initial`
 * pose applied, `scaleY: 0.06` about its top edge. Measured in that frame its
 * box is about 6% of its real height, so a clamp run at mount always thinks the
 * panel fits. It then unfolds past the bounds' bottom edge, and when the anchor
 * is low enough the header (the only drag handle) ends up out of reach too.
 * That was "sometimes opens across the page edge, and sometimes can't be
 * dragged" (TASKS.md M58), and it never happened under reduced motion, which
 * has no fold. The offset properties ignore transforms, so they read the final
 * box from the first frame on. The ±1.5° tilt is left out: at 600px tall it
 * moves a corner by about 8px.
 */
export function untransformedPanelRect(
  layout: {
    parentLeft: number;
    parentTop: number;
    offsetLeft: number;
    offsetTop: number;
    offsetWidth: number;
    offsetHeight: number;
  },
  dx: number,
  dy: number,
): { left: number; right: number; top: number; bottom: number } {
  const left = layout.parentLeft + layout.offsetLeft + dx;
  const top = layout.parentTop + layout.offsetTop + dy;
  return { left, top, right: left + layout.offsetWidth, bottom: top + layout.offsetHeight };
}
