import styles from "./DwellRing.module.css";

interface DwellRingProps {
  x: number;
  y: number;
  durationMs: number;
  refused: boolean;
  /** M50.5 B3b: the touch form. The ring becomes a button, and the sweep runs
   * only while `timed` (a finger is known to be holding); otherwise it waits
   * for a tap. */
  onActivate?: () => void;
  timed?: boolean;
  zone?: "prev" | "next";
}

/**
 * M19.6 "highlight across a page boundary" (decisions.md 2026-07-30 later):
 * the filling-ring cursor decoration shown while a drag-selection dwells at
 * the page edge. An SVG stroke-dashoffset sweep, driven by a CSS
 * `@keyframes` (DwellRing.module.css) rather than an animated custom
 * property — stroke-dashoffset is a standard animatable property, so it
 * needs no `@property` registration for smooth interpolation the way a
 * conic-gradient custom property would. `key`'d by the caller on every new
 * dwell so the animation restarts from empty each time; `refused` swaps to
 * a static, fully-filled red ring instead — the section-boundary case never
 * lets the sweep animation finish on its own.
 */
export function DwellRing({ x, y, durationMs, refused, onActivate, timed = true, zone = "next" }: DwellRingProps) {
  const ring = (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <circle className={styles.track} cx="14" cy="14" r="11" />
      <circle
        className={`${styles.sweep} ${refused || !timed ? "" : styles.sweepAnimating}`}
        cx="14"
        cy="14"
        r="11"
        style={{ animationDuration: `${durationMs}ms` }}
      />
      {onActivate && !refused && (
        <path
          className={styles.chevron}
          d={zone === "next" ? "M12 9.5 L16.5 14 L12 18.5" : "M16 9.5 L11.5 14 L16 18.5"}
        />
      )}
    </svg>
  );
  if (onActivate) {
    // The selection lives in the section's iframe. A button in the parent
    // document takes the tap without clearing it, as the pill's buttons do.
    return (
      <button
        type="button"
        className={`${styles.dwellRing} ${styles.dwellRingTappable} ${refused ? styles.dwellRingRefused : ""}`}
        style={{ left: x, top: y }}
        aria-label={zone === "next" ? "Continue the selection onto the next page" : "Continue the selection onto the previous page"}
        onPointerDown={(event) => event.preventDefault()}
        onClick={onActivate}
      >
        {ring}
      </button>
    );
  }
  return (
    <div
      className={`${styles.dwellRing} ${refused ? styles.dwellRingRefused : ""}`}
      style={{ left: x, top: y }}
      aria-hidden="true"
    >
      {ring}
    </div>
  );
}
