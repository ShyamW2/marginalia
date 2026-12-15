/**
 * Pure stage-geometry math for the reader: the `gap` epub.js is told to
 * render with, and which edge zone a point falls in for click-to-turn.
 * Extracted verbatim from ReaderView.tsx (M19.8 refactor) — behaviour
 * unchanged, only the location moved, so this file's tests characterize
 * what the reader already did.
 */
import type { ReaderMargin, SpreadMode } from "@marginalia/shared";

// M12 two-page spread: epub.js's own layout.js falls back from "auto" to a
// single column below this stage width — mirrored here (not read back from
// epub.js) so the *gap* strategy (a measure cap for one page vs. a narrow
// book-spine gutter for two) can be chosen consistently with whatever
// epub.js is about to do at the same width.
export const SPREAD_MIN_WIDTH = 960;

/**
 * The value epub.js's `spread` option is given for a `SpreadMode`.
 *
 * ⚠️ Never pass a `SpreadMode` to epub.js as it is. Its `Layout.spread` turns
 * spreads off only for `"none"`; every other string, `"single"` included,
 * means "spread once the stage is ≥ minSpreadWidth" (M53.5). For years the
 * single-page pane's 800px cap kept the stage under 960, which hid this. A
 * wider pane (a dragged width, fullscreen, the iPad) made epub.js lay out a
 * spread while `computeReaderGap` sized the gap for one page. The column width
 * came out negative, CSS dropped it, and the chapter became one tall clipped
 * column.
 */
export function epubSpreadSetting(spreadMode: SpreadMode): "none" | "auto" {
  return spreadMode === "single" ? "none" : "auto";
}

// The same `gap` value becomes both leaves' native CSS column-gap — this is
// deliberately independent of readerMargin (decisions.md 2026-07-27: "the
// spine gutter in spread mode is independently visible and unchanged by the
// margin setting").
export const SPREAD_GUTTER = 64;

export const READER_TARGET_COLUMN_WIDTH = 520; // ~70ch at 16px body text (Bringhurst range)

// M14 (decisions.md 2026-07-27): the outer edge margin used to be gap's job
// too (M11), but epub.js derives *both* the outer edge padding and the
// inter-leaf column gap from that single number — so a spread's spine
// gutter and the single-page edge margin were forced to share one value.
// The outer margin now lives on a padded wrapper *around* the element
// epub.js renders into (containerRef itself stays padding-free, since
// epub.js sizes the stage from it — see ReaderView's marginWrapper div);
// gap's only remaining job is capping the single-page measure at a
// comfortable width and, in spread mode, being the book-spine gutter.
export const READER_MARGIN_PX: Record<ReaderMargin, number> = {
  narrow: 24, // 1.5rem
  normal: 40, // 2.5rem — matches the old fixed M11 edge padding
  wide: 64, // 4rem
  generous: 96, // 6rem
};

// M42 §D4: the native PDF pane's own `.marginWrapper` padding — the reader's
// margin *setting* is meaningless there (`capabilities.margins` is false;
// M40 §D1's own comment), but the wrapper still needs a sliver of room for
// the page's drop-shadow/edge, not zero. Small and fixed, not one of the
// four `READER_MARGIN_PX` steps — those exist to trade off measure comfort
// for a reflowed column of *text*, which a fixed-page raster has no measure
// to comfort.
export const NATIVE_PDF_MARGIN_PX = 8;

// Shared by click-to-turn and the M11 semicircular turn-zone hover/cursor —
// the outer 30% of the visible page on either side.
export const TURN_ZONE_FRACTION = 0.3;

// M16 "reading text size": READER_TARGET_COLUMN_WIDTH is "~70ch at 16px" —
// that stops being true the moment fontScale != 1, so the target column
// width must scale with it (decisions.md 2026-07-28) or the measure drifts
// out of the 60-75ch band as text grows/shrinks. fontScale doesn't affect
// the spread-mode gutter (SPREAD_GUTTER stays a fixed physical spine width).
export function computeReaderGap(
  containerWidth: number,
  spreadMode: SpreadMode,
  fontScale: number,
): number {
  if (spreadMode === "auto" && containerWidth >= SPREAD_MIN_WIDTH) {
    return SPREAD_GUTTER;
  }
  return Math.max(containerWidth - READER_TARGET_COLUMN_WIDTH * fontScale, 0);
}

/** Which edge zone (if any) a point translated into container-space falls
 * in — shared by the click handler and the hover/cursor handler. */
export function turnZoneForVisibleX(
  visibleX: number,
  containerWidth: number,
): "prev" | "next" | null {
  if (visibleX < containerWidth * TURN_ZONE_FRACTION) return "prev";
  if (visibleX > containerWidth * (1 - TURN_ZONE_FRACTION)) return "next";
  return null;
}

/** M31 A5: how far a press must travel along a dominant horizontal axis
 * before it is a drag at all. The pointer contract's own number (DESIGN.md,
 * "The pointer contract"), and deliberately upstream of — and much smaller
 * than — the fold's commit thresholds (`HINGE_COMMIT_AT`, the slide's 0.35),
 * which decide whether a *declared* drag lands or springs back. */
export const DECLARE_DRAG_PX = 6;

/** M50.5 B3: how far a finger must travel along a dominant horizontal axis
 * before the page lifts and follows it. Until B3 a touch drag was a discrete
 * swipe that *committed* a turn at 24px and then played the curl
 * (M31 C1). It is now the same grabbed-page gesture the mouse drives, and this
 * only declares it. The release decides turn or fall back, by the fold's own
 * thresholds. Bigger than `DECLARE_DRAG_PX`: a touch has no hover to say it is
 * on grabbable paper, and a finger settling onto the glass, or resting for
 * the platform's long-press, reports a few px of travel that must not lift
 * the page. */
export const DECLARE_TOUCH_DRAG_PX = 10;

/** M50.5 B3: the declare threshold for a touch that lands at the page's outer
 * edge (`TOUCH_EDGE_PX`). There is no ink there to select, so the corner lifts
 * on the first few px ("it doesn't pick up at the edge", the operator on the
 * iPad). */
export const DECLARE_TOUCH_EDGE_PX = 2;

/** M50.5 B3: the band, in px either side of the page card's left and right
 * edges, that counts as the outer edge for a touch. 44px is the platform's
 * minimum touch target. */
export const TOUCH_EDGE_PX = 44;

/** M31 C1's original touch threshold, kept for the one case B3 still turns
 * discretely: a touch inside a section's iframe whose turn leaves the section
 * (`TouchGestureCallbacks.canTrackTurn`). It commits the turn outright, so it
 * stays at the size that kept a sliding tap from turning. */
export const DECLARE_SWIPE_PX = 24;

/**
 * Which way a drag on paper turns the page, or `null` while it has not yet
 * said.
 *
 * ⚠️ **The direction is the drag's to give, never the grab point's.** The
 * spine gutter and the foot of a short page belong to both directions; only
 * the travel says which (DESIGN.md). The sheet follows the finger: dragging
 * **left** turns **forward**, dragging **right** turns **back**. A vertical
 * drag has no dominant horizontal axis and does nothing at all — which is also
 * what leaves M31 C9's downward departure gesture a clear field.
 *
 * `thresholdPx` defaults to the pointer's `DECLARE_DRAG_PX`; touch calls this
 * with `DECLARE_TOUCH_DRAG_PX` or `DECLARE_TOUCH_EDGE_PX` (M50.5 B3) instead —
 * same axis-dominance test, a different gate before it fires.
 */
export function declaredTurnDirection(
  dx: number,
  dy: number,
  thresholdPx: number = DECLARE_DRAG_PX,
): "prev" | "next" | null {
  if (Math.abs(dx) < thresholdPx) return null;
  if (Math.abs(dx) <= Math.abs(dy)) return null;
  return dx < 0 ? "next" : "prev";
}

/**
 * M31 C9: the one room-changing touch gesture (DESIGN.md, "Gestures outside
 * the reader") — a long, steep, one-finger downward throw. A separate test
 * from `declaredTurnDirection`'s, not a reuse of it: that test only asks
 * "is this drag dominantly horizontal or not", which a diagonal drag fails
 * without that making it either steep enough or long enough to leave the
 * book — a shallow diagonal must stay a no-op (the touch table's rule),
 * not accidentally depart.
 */
export const DEPARTURE_FRACTION_OF_PAGE = 1 / 3;
export const DEPARTURE_MAX_ANGLE_DEG = 20;

export function isDepartureSwipe(dx: number, dy: number, pageHeight: number): boolean {
  if (dy <= 0 || pageHeight <= 0) return false;
  if (dy < pageHeight * DEPARTURE_FRACTION_OF_PAGE) return false;
  const angleFromVerticalDeg = (Math.atan2(Math.abs(dx), dy) * 180) / Math.PI;
  return angleFromVerticalDeg <= DEPARTURE_MAX_ANGLE_DEG;
}

/**
 * M31 C6: the pinch's live scale — a ratio of the two touches' current
 * distance over their distance when the pinch began, applied to whatever
 * fontScale was in effect at that moment (not to 1) and clamped to the
 * reader's own range. "The pinch drives its value" (DESIGN.md): this is the
 * whole of that math, kept pure and testable rather than inlined into the
 * touch handler.
 */
export function pinchFontScale(
  startDistance: number,
  currentDistance: number,
  startScale: number,
  min: number,
  max: number,
): number {
  if (startDistance <= 0) return Math.min(max, Math.max(min, startScale));
  const scale = startScale * (currentDistance / startDistance);
  return Math.min(max, Math.max(min, scale));
}

export interface LeafRect {
  x: number;
  width: number;
  height: number;
}

/**
 * M20 "spread-aware": in two-page mode the fold must peel the **near leaf
 * only**, not the whole stage (decisions.md 2026-07-20 — "leaf-relative").
 * Mirrors the same `spreadMode`/`SPREAD_MIN_WIDTH` decision epub.js's own
 * layout makes (see `computeReaderGap` above) so the leaf split agrees with
 * whatever epub.js actually rendered at this width, without reading it back
 * — hence `contentWidth`, which is the element epub.js renders into
 * (`.epubContainer`) and the only width that decision may be made on.
 *
 * **The leaf is the paper card, not the text column** (2026-08-02, step 2):
 * `cardWidth`/`cardHeight` are `.pageClip`'s box — the whole sheet, reader
 * margin included — so the margin folds with the page instead of the sheet
 * reading as a rectangle pasted inside it. In card space the spread splits
 * exactly down the middle: each leaf carries its own outer margin and half
 * the spine gutter, and `cardWidth / 2` lands on the gutter's centre line
 * because the two margins are equal (`.marginWrapper`'s padding).
 */
export function nearLeafRect(
  cardWidth: number,
  cardHeight: number,
  contentWidth: number,
  spreadMode: SpreadMode,
  direction: "prev" | "next",
): LeafRect {
  if (spreadMode === "auto" && contentWidth >= SPREAD_MIN_WIDTH) {
    const leafWidth = cardWidth / 2;
    return { x: direction === "next" ? leafWidth : 0, width: leafWidth, height: cardHeight };
  }
  return { x: 0, width: cardWidth, height: cardHeight };
}

/**
 * Where the turning leaf's **back page** sits on the *post-advance* card
 * (M27, decisions.md 2026-08-03 "sign-off").
 *
 * A leaf is one sheet with two sides, so the back of the right leaf of a
 * 10|11 spread is page 12 — and since the drag advances the rendition at
 * grab time (2026-08-02), page 12 is already on screen as the left leaf of
 * the 12|13 spread by the time the sheet lifts. So the back is the *other*
 * half of the card from the one that turned: the left half for a `next`
 * turn, the right half for a `prev`, and the whole card in single-page mode,
 * where the post-advance card *is* the back page.
 *
 * That is exactly `nearLeafRect` with the direction reversed, and it is
 * written as a call to it rather than as its own arithmetic so the two can
 * never drift apart — the split, the spread threshold and the "card, not
 * text column" ruling all have to stay one decision.
 */
export function farLeafRect(
  cardWidth: number,
  cardHeight: number,
  contentWidth: number,
  spreadMode: SpreadMode,
  direction: "prev" | "next",
): LeafRect {
  return nearLeafRect(
    cardWidth,
    cardHeight,
    contentWidth,
    spreadMode,
    direction === "next" ? "prev" : "next",
  );
}

/**
 * M57: how far back a release looks to measure its speed. Long enough to
 * average over a few touch samples (~16 ms apart on a 60 Hz digitiser), short
 * enough that a drag which slowed to a stop before letting go reads as slow.
 */
export const RELEASE_VELOCITY_WINDOW_MS = 80;
/** M57: a release this fast in the turn's direction commits, wherever it is.
 * px/ms of pointer travel. Started at 0.6; raised ~8% after the first iPad run
 * found the flick too eager (operator, 2026-12-14). */
export const FLICK_VELOCITY_PX_PER_MS = 0.65;
/** M57: …provided the turn has got at least this far, in the renderer's own
 * progress coordinate. Stops a twitch at the grab from turning the page.
 * Started at 0.04; raised 10% with the velocity. */
export const FLICK_MIN_PROGRESS = 0.044;
/**
 * M57: a finger that stops at the end of its flick and *then* lifts is holding
 * the page, not flicking it, and the page stays where a slow drag's would
 * (operator, 2026-12-14). Still means within `RELEASE_HOLD_SLOP_PX` of where it
 * lifted, for at least this long before lifting.
 *
 * Shorter than the velocity window on purpose: without it, a pause of up to
 * ~60 ms after a fast flick still averaged out above the flick speed. 45 ms is
 * about three touch samples on a 60 Hz digitiser, and a hand in motion never
 * goes that long without one.
 */
export const RELEASE_HOLD_MS = 45;
/** A resting fingertip still jitters by a pixel or two. */
export const RELEASE_HOLD_SLOP_PX = 3;
/** M57: the shortest a flicked settle may get, as a fraction of its normal
 * duration, so a very fast flick still reads as a page landing, not a cut. */
export const FLICK_MIN_SETTLE_SCALE = 0.4;

/**
 * When an input event happened, in **this** document's `performance.now()`
 * clock. Not when its handler ran: a release handled late because a frame ran
 * long must not read as a hand that had stopped (M57, found driving the flick
 * under a software-rendered fold).
 *
 * A touch inside the section iframe is stamped on *that* document's clock,
 * whose origin is its own, so the two time origins are reconciled. Falls back
 * to now when the event carries no usable stamp.
 */
export function eventTime(event: Event): number {
  const stamp = event.timeStamp;
  if (!(stamp > 0)) return performance.now();
  const view = (event as UIEvent).view;
  const origin = view?.performance?.timeOrigin;
  if (view && view !== window && typeof origin === "number") {
    return stamp + (origin - performance.timeOrigin);
  }
  return stamp;
}

export interface PointerSample {
  x: number;
  y: number;
  /** ms, any monotonic clock — only differences are used. */
  t: number;
}

/**
 * Keeps the samples a release velocity needs: everything inside the window,
 * plus the newest sample before it, so the window always has a start point
 * even when the pointer has been still for longer than the window.
 * Mutates and returns `samples`; the gesture keeps one array per drag.
 */
export function pushPointerSample(
  samples: PointerSample[],
  sample: PointerSample,
  windowMs: number = RELEASE_VELOCITY_WINDOW_MS,
): PointerSample[] {
  samples.push(sample);
  const cutoff = sample.t - windowMs;
  let firstInside = samples.findIndex((s) => s.t >= cutoff);
  if (firstInside === -1) firstInside = samples.length - 1;
  const keepFrom = Math.max(0, firstInside - 1);
  if (keepFrom > 0) samples.splice(0, keepFrom);
  return samples;
}

/**
 * The pointer's horizontal velocity at release, in px/ms, over the last
 * `windowMs`. Positive is rightward.
 *
 * Measured from the oldest sample still inside the window (or the one just
 * before it, when the window holds only one), not fitted: the question is
 * only "was the hand moving fast when it let go", and a two-point slope over
 * ~80 ms answers it without a least-squares fit's sensitivity to the jitter
 * of a single late sample.
 *
 * `releaseT` is when the release happened. A pointer that stopped moving and
 * then lifted has its last sample well before the release, so the stillness
 * counts: velocity is distance over the time **to the release**, not to the
 * last move. Zero with fewer than two samples, and zero for a pointer that was
 * held still before it lifted (`releaseHeld`).
 */
export function releaseVelocityX(
  samples: readonly PointerSample[],
  releaseT: number,
  windowMs: number = RELEASE_VELOCITY_WINDOW_MS,
): number {
  if (samples.length < 2) return 0;
  if (releaseHeld(samples, releaseT)) return 0;
  const last = samples[samples.length - 1]!;
  const cutoff = releaseT - windowMs;
  let start = samples.findIndex((s) => s.t >= cutoff);
  if (start === -1 || start === samples.length - 1) start = Math.max(0, samples.length - 2);
  const first = samples[start]!;
  const dt = Math.max(releaseT, last.t) - first.t;
  if (!(dt > 0)) return 0;
  // A sample older than the window says nothing about the release: the hand
  // that last moved before it was holding still.
  if (last.t < cutoff) return 0;
  return (last.x - first.x) / dt;
}

/**
 * M57: was the pointer at rest, within `slopPx` of where it lifted, for at
 * least `holdMs` before the release? Read off the samples: the rest began at
 * the newest sample that was still outside the slop, or, failing that, the
 * oldest one kept. A pointer that sends no moves while it is still (iOS sends
 * none) counts its rest from its last move.
 */
export function releaseHeld(
  samples: readonly PointerSample[],
  releaseT: number,
  holdMs: number = RELEASE_HOLD_MS,
  slopPx: number = RELEASE_HOLD_SLOP_PX,
): boolean {
  if (samples.length === 0) return false;
  const last = samples[samples.length - 1]!;
  let restFrom = samples[0]!.t;
  for (let i = samples.length - 1; i >= 0; i--) {
    const s = samples[i]!;
    if (Math.hypot(s.x - last.x, s.y - last.y) > slopPx) {
      // At rest from the first sample after it, the first one inside the slop.
      restFrom = samples[i + 1]!.t;
      break;
    }
  }
  return releaseT - restFrom >= holdMs;
}

export interface TurnReleaseDecision {
  commit: boolean;
  /** Multiplies the renderer's settle duration. 1 unless a flick committed. */
  settleScale: number;
}

/**
 * M57: does a released turn commit, and how fast does it land. One rule for
 * every turn that is dragged: the curl, the slide, and M59's scrubbed close.
 *
 * A release commits when it is past the renderer's own position threshold
 * (`commitAt`, in its own progress coordinate) **or** when it is moving at
 * `FLICK_VELOCITY_PX_PER_MS` or more in the turn's direction with at least
 * `FLICK_MIN_PROGRESS` done. A `next` turn travels left, so its forward
 * velocity is `-velocityX`.
 *
 * A flick also shortens the settle, in proportion to how much faster than the
 * flick threshold it was, down to `FLICK_MIN_SETTLE_SCALE`, so a fast flick
 * never lands in slow motion. A release that commits on position alone keeps
 * the normal duration.
 */
export function decideTurnRelease({
  direction,
  progress,
  commitAt,
  velocityX,
}: {
  direction: "prev" | "next";
  progress: number;
  commitAt: number;
  velocityX: number;
}): TurnReleaseDecision {
  const forward = direction === "next" ? -velocityX : velocityX;
  const flicked = forward >= FLICK_VELOCITY_PX_PER_MS && progress >= FLICK_MIN_PROGRESS;
  const commit = progress > commitAt || flicked;
  const settleScale = flicked
    ? Math.max(FLICK_MIN_SETTLE_SCALE, Math.min(1, FLICK_VELOCITY_PX_PER_MS / forward))
    : 1;
  return { commit, settleScale: commit ? settleScale : 1 };
}
