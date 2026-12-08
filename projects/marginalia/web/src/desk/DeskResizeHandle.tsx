import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { DESK_HEIGHT_STEP, DESK_HEIGHT_STEP_LARGE } from "./deskBounds.js";
import styles from "./DeskResizeHandle.module.css";

/** How close to the viewport's bottom edge the pointer has to be before the
 * page starts scrolling to follow the growing desk, and how fast it goes. */
const AUTO_SCROLL_ZONE = 36;
const AUTO_SCROLL_MAX_SPEED = 18;

interface DeskResizeHandleProps {
  /** The desk's rendered height right now, in px. */
  height: number;
  /** The shortest the desk may be made: the lowest book plus the rim. */
  minHeight: number;
  /** Every intermediate height while dragging (or per key press). */
  onPreview: (height: number) => void;
  /** The height to keep. */
  onCommit: (height: number) => void;
}

/**
 * M49 §B: the grip on the desk's bottom rail. Dragging it sets the desk's
 * height; it stops at the lowest book rather than pushing one (the rim is a
 * hard edge, so a shorter desk would have to move books to fit).
 *
 * Not `controls/dragGesture.ts`: that gesture locks the pointer for unbounded
 * travel along a value scale, where this one has to track the pointer on the
 * page, since the rail is the thing being moved. It still belongs to the
 * `paper` register (settled decision 12) — every colour, shadow and ring below
 * is a `--control-*` token.
 *
 * Focusable, with ↑/↓ to step (Shift for a bigger step): the list view is the
 * library's accessibility floor (settled decision 15), but a control that
 * exists should still be operable.
 */
export function DeskResizeHandle({ height, minHeight, onPreview, onCommit }: DeskResizeHandleProps) {
  const drag = useRef<{
    pointerId: number;
    startPageY: number;
    startHeight: number;
    clientY: number;
    last: number;
  } | null>(null);
  const scrollFrame = useRef<number | null>(null);
  const handleRef = useRef<HTMLDivElement>(null);

  // Read inside the scroll loop, which outlives the render that started it.
  const minRef = useRef(minHeight);
  minRef.current = minHeight;
  const previewRef = useRef(onPreview);
  previewRef.current = onPreview;

  useEffect(
    () => () => {
      if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current);
    },
    [],
  );

  function heightAt(clientY: number): number {
    const active = drag.current;
    if (!active) return height;
    // In page coordinates, so a page that scrolls under a still pointer (the
    // auto-scroll below) keeps growing the desk rather than stalling it.
    const pageY = clientY + window.scrollY;
    return Math.max(minRef.current, Math.round(active.startHeight + pageY - active.startPageY));
  }

  function update(clientY: number) {
    const active = drag.current;
    if (!active) return;
    active.clientY = clientY;
    const next = heightAt(clientY);
    if (next !== active.last) {
      active.last = next;
      previewRef.current(next);
    }
  }

  function autoScroll() {
    scrollFrame.current = null;
    const active = drag.current;
    if (!active) return;
    const intoZone = active.clientY - (window.innerHeight - AUTO_SCROLL_ZONE);
    if (intoZone <= 0) return;
    const speed = Math.min(AUTO_SCROLL_MAX_SPEED, Math.ceil((intoZone / AUTO_SCROLL_ZONE) * AUTO_SCROLL_MAX_SPEED));
    // The page padding under the rail is always there to scroll into; the
    // still pointer then sits further down the page, which grows the desk,
    // which makes room for the next step.
    window.scrollBy(0, speed);
    update(active.clientY);
    scrollFrame.current = requestAnimationFrame(autoScroll);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      startPageY: event.clientY + window.scrollY,
      startHeight: height,
      clientY: event.clientY,
      last: height,
    };
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId !== event.pointerId) return;
    update(event.clientY);
    if (scrollFrame.current === null && event.clientY > window.innerHeight - AUTO_SCROLL_ZONE) {
      scrollFrame.current = requestAnimationFrame(autoScroll);
    }
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (active?.pointerId !== event.pointerId) return;
    drag.current = null;
    if (scrollFrame.current !== null) {
      cancelAnimationFrame(scrollFrame.current);
      scrollFrame.current = null;
    }
    onCommit(active.last);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const step = event.shiftKey ? DESK_HEIGHT_STEP_LARGE : DESK_HEIGHT_STEP;
    const next = Math.max(minHeight, height + (event.key === "ArrowDown" ? step : -step));
    if (next === height) return;
    onPreview(next);
    onCommit(next);
    // Keep the rail in view as it moves, the keyboard's "page scrolls to it".
    requestAnimationFrame(() => handleRef.current?.scrollIntoView({ block: "nearest" }));
  }

  return (
    <div
      ref={handleRef}
      className={styles.handle}
      role="separator"
      aria-orientation="horizontal"
      aria-label="Desk height"
      aria-valuenow={Math.round(height)}
      aria-valuemin={Math.round(minHeight)}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onKeyDown={handleKeyDown}
    >
      <span className={styles.grip} aria-hidden="true" />
    </div>
  );
}
