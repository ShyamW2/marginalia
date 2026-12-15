/**
 * The reader's touch state machine (M31 C), moved out of ReaderView.tsx
 * unchanged at M50.5 B3 so it can be tested on its own. ReaderView wires it to
 * two attachment points: `.stage` in the parent document, and each section's
 * own document. Its rules are DESIGN.md's touch table.
 */
import type { GrabDrag } from "./usePageTurnAnimation.js";
import {
  DECLARE_SWIPE_PX,
  DECLARE_TOUCH_DRAG_PX,
  DECLARE_TOUCH_EDGE_PX,
  declaredTurnDirection,
  pinchFontScale,
} from "./readerGeometry.js";
import { declaredDeparture } from "./departureScrub.js";

/** M59: a departure the finger is scrubbing, from its declaration to release.
 * The same shape as the turn's `GrabDrag`: points are viewport px, and release
 * decides close or reopen. */
export interface DepartureDrag {
  move: (viewportX: number, viewportY: number) => void;
  end: () => void;
  cancel: () => void;
}

/**
 * M31 C: one touch state machine, wired up at two independent attachment
 * points — a plain `React.TouchEvent` listener on `.stage` for the parent
 * document's own paper (the outer margins, the spine gutter: genuinely
 * outside the sandboxed epub.js iframe), and a raw, non-passive
 * `addEventListener` straight on each rendered section's `contents.document`
 * for the ink inside it (C2: epub.js's own forwarded touch events are
 * `{ passive: true }`, so `preventDefault()` on them is always a no-op).
 *
 * ⚠️ The two are independent, not one continuous stream. A touch's
 * `touchmove`/`touchend` are dispatched to wherever its `touchstart` first
 * landed (the platform's own "implicit touch capture"), and `TouchEvent
 * .touches` only ever lists touches whose target lives in *that* document —
 * exactly the "events inside the sandboxed iframe never bubble out" fact
 * `handleStagePointerMove`/`handleContentMouseMove` already live with for
 * the mouse. A swipe or pinch that starts and stays within one region (ink
 * only, or paper only) works correctly; one that straddles the ink/paper
 * boundary — a finger planted in the outer margin, the other on the text —
 * is a known gap, recorded in NOTES.md rather than silently unhandled.
 *
 * Per DESIGN.md's touch table, the ink/paper test itself is *not* needed
 * here — "does a selection exist?" is the whole discriminator, because the
 * platform only ever selects over ink via its own hold-then-drag. That is
 * what lets one state machine serve both attachment points identically.
 */
export interface TouchGestureState {
  /** The single finger being watched for a horizontal turn or a vertical
   * departure — its own `Touch.identifier`, or null between gestures. */
  singleId: number | null;
  startX: number;
  startY: number;
  /** A turn or a departure already fired for this touch — ignore the rest
   * of its travel rather than re-firing (C1 is a discrete commit, not a
   * finger-tracked peel; DESIGN.md, "Commit through turnPageRef"). */
  committed: boolean;
  /** C5: a selection appeared, or a second finger arrived — stops tracking
   * `singleId` as a turn/departure candidate for the rest of this touch. */
  disarmed: boolean;
  /** The two fingers of a live pinch (C6), by identifier — null when not
   * pinching. Set the instant a second finger arrives, which also disarms
   * whatever `singleId` was doing (C5: "a second finger cancels an
   * uncommitted swipe"). */
  pinchIds: [number, number] | null;
  pinchStartDist: number;
  pinchStartScale: number;
  /** The last scale `handleTouchMove` computed — what a lifted finger
   * commits, since the touchend that ends a pinch carries no distance of
   * its own to recompute one from. */
  pinchLastScale: number;
  /** M50.5 B3: the live grab-drag this finger is driving, from the move that
   * declared a direction until release. The page follows the finger. */
  drag: GrabDrag | null;
  /** M50.5 B3: the touch landed at the page's outer edge, so it declares on
   * the first few px rather than `DECLARE_TOUCH_DRAG_PX`. */
  edgeStart: boolean;
  /** M59: the scrubbed close this finger is driving, from the move that
   * declared it until release. */
  departure: DepartureDrag | null;
}

export function freshTouchGestureState(): TouchGestureState {
  return {
    singleId: null,
    startX: 0,
    startY: 0,
    committed: false,
    disarmed: false,
    pinchIds: null,
    pinchStartDist: 0,
    pinchStartScale: 1,
    pinchLastScale: 1,
    drag: null,
    edgeStart: false,
    departure: null,
  };
}

export interface TouchGestureCallbacks {
  hasLiveSelection: () => boolean;
  /** M40 §C4: false under `capabilities.advance !== "page"` — a scrolling
   * surface's own vertical swipe *is* the reader's native scroll gesture,
   * not a turn or departure candidate, and a large fast one would otherwise
   * false-trigger `onCommitDeparture` (closing the reader) or eat the touch
   * with a suppressed `preventDefault()` that goes nowhere.
   * `handleTouchStart` never arms `state.singleId` when this is false, so
   * `handleTouchMove` returns `false` for the whole gesture and native
   * scrolling proceeds untouched. Two-finger pinch (font scale) is
   * unaffected — that capability doesn't depend on advance mode. */
  allowTurnGestures: () => boolean;
  /** C9's "disarmed while... being edited" — the AskPill/ThreadPanel/
   * DefinitionCard/Settings text fields all live in the parent document. */
  isEditingSomewhere: () => boolean;
  /** C9's "disarmed while... mid-turn". */
  isMidTurn: () => boolean;
  /** The card's own height, in viewport px — `pageClipRef`'s box, "the whole
   * sheet" (readerGeometry.ts's own framing), for `isDepartureSwipe`'s
   * page-fraction test. */
  getPageHeight: () => number;
  /** Viewport px for a touch's own `clientX`/`clientY` — identity for the
   * parent-document attachment, `+ iframeRect.left/top` for the one inside
   * the sandboxed iframe (the exact conversion `handleContentMouseMove`
   * already does for the mouse). */
  toViewport: (clientX: number, clientY: number) => { x: number; y: number };
  /** The scale a pinch begins from — font scale for EPUB, the native PDF
   * pane's own current zoom (M42 §D1) under `capabilities.zoom`. Whatever
   * this returns must be in the same units `scaleMin`/`scaleMax` bound. */
  fontScale: () => number;
  /** M42 §D1: bounds for the pinch's own clamp (`pinchFontScale`) — text-size
   * bounds for EPUB, `MIN_ZOOM_SCALE`/`MAX_ZOOM_SCALE` for the native PDF
   * pane. Callbacks rather than constants so `handleTouchMove` stays
   * format-neutral; only the caller knows which pane is live. */
  scaleMin: () => number;
  scaleMax: () => number;
  /** M50.5 B3: start the grabbed-page gesture the mouse drives, for a
   * one-finger drag that has just declared a direction. Points are viewport
   * px. Null if no turn can start (one is already running). */
  beginDrag: (
    direction: "prev" | "next",
    down: { x: number; y: number },
    declared: { x: number; y: number },
  ) => GrabDrag | null;
  /** M50.5 B3: whether a viewport point is at the page's outer edge, where a
   * touch lifts the corner at once (`TOUCH_EDGE_PX`). */
  isOuterEdge: (viewportX: number, viewportY: number) => boolean;
  /** M50.5 B3: whether this attachment can keep receiving the touch through
   * a turn in `direction`. False for a touch inside a section's iframe when
   * the turn leaves the section: the iframe is replaced and its touch stream
   * ends mid-gesture. Such a turn is discrete (`onCommitTurn`), as touch was
   * before B3, rather than a drag that would fall back half way. */
  canTrackTurn: (direction: "prev" | "next") => boolean;
  /** A discrete, animated turn (see `canTrackTurn`). */
  onCommitTurn: (direction: "prev" | "next") => void;
  /** M59: start the scrubbed close, for a one-finger drag just declared a
   * departure (`declaredDeparture`). `down` is where the finger landed, in
   * viewport px. Null if the reader cannot be left right now. */
  beginDeparture: (down: { x: number; y: number }) => DepartureDrag | null;
  /** C7: "in immersive mode, a tap anywhere reveals the pebble" — fired for
   * a touch that ends without ever declaring a turn, a departure or a
   * pinch, i.e. a plain tap. Additive (DESIGN.md): whatever else a tap does
   * at that spot — dismiss a pending pill, open a mark's thread, both via
   * the native `click` epub.js still synthesizes — still happens too. */
  onTap: () => void;
  onPinchPreview: (scale: number, viewportX: number, viewportY: number) => void;
  onPinchCommit: (scale: number) => void;
  onPinchEnd: () => void;
}

/** Distance between two touches' viewport points — the pinch's own ruler. */
function touchPairDistance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export function handleTouchStart(
  state: TouchGestureState,
  touches: TouchList,
  callbacks: TouchGestureCallbacks,
): void {
  if (touches.length >= 2) {
    // M31 C6: a second finger is a pinch. A page already following the first
    // finger falls back rather than turning (M50.5 B3), and a close being
    // scrubbed reopens (M59).
    state.drag?.cancel();
    state.drag = null;
    state.departure?.cancel();
    state.departure = null;
    state.singleId = null;
    state.disarmed = true;
    const a = touches[0];
    const b = touches[1];
    state.pinchIds = [a.identifier, b.identifier];
    const va = callbacks.toViewport(a.clientX, a.clientY);
    const vb = callbacks.toViewport(b.clientX, b.clientY);
    state.pinchStartDist = touchPairDistance(va.x, va.y, vb.x, vb.y);
    state.pinchStartScale = callbacks.fontScale();
    state.pinchLastScale = state.pinchStartScale;
    return;
  }
  if (callbacks.hasLiveSelection() || callbacks.isEditingSomewhere() || !callbacks.allowTurnGestures()) return;
  const t = touches[0];
  if (!t) return;
  state.singleId = t.identifier;
  state.startX = t.clientX;
  state.startY = t.clientY;
  state.committed = false;
  state.disarmed = false;
  const v = callbacks.toViewport(t.clientX, t.clientY);
  state.edgeStart = callbacks.isOuterEdge(v.x, v.y);
}

function findTouch(touches: TouchList, id: number): Touch | null {
  for (let i = 0; i < touches.length; i += 1) {
    if (touches[i].identifier === id) return touches[i];
  }
  return null;
}

/** Returns whether the caller should `preventDefault()` the move — true for
 * exactly the cases C2 wants native panning suppressed on: a live pinch, or
 * an un-disarmed single-finger candidate. Never true once a selection exists
 * or a second finger has disarmed the touch — the platform needs the event
 * untouched to keep extending a native selection. */
export function handleTouchMove(
  state: TouchGestureState,
  touches: TouchList,
  callbacks: TouchGestureCallbacks,
): boolean {
  if (state.pinchIds) {
    const a = findTouch(touches, state.pinchIds[0]);
    const b = findTouch(touches, state.pinchIds[1]);
    if (!a || !b) return false;
    const va = callbacks.toViewport(a.clientX, a.clientY);
    const vb = callbacks.toViewport(b.clientX, b.clientY);
    const dist = touchPairDistance(va.x, va.y, vb.x, vb.y);
    const scale = pinchFontScale(
      state.pinchStartDist,
      dist,
      state.pinchStartScale,
      callbacks.scaleMin(),
      callbacks.scaleMax(),
    );
    state.pinchLastScale = scale;
    const centreX = (va.x + vb.x) / 2;
    const centreY = (va.y + vb.y) / 2;
    callbacks.onPinchPreview(scale, centreX, centreY);
    return true;
  }
  if (state.drag && state.singleId !== null) {
    // M50.5 B3: the page is following this finger. Every move goes to it,
    // and native panning stays suppressed until release.
    const t = findTouch(touches, state.singleId);
    if (t) {
      const v = callbacks.toViewport(t.clientX, t.clientY);
      state.drag.move(v.x, v.y);
    }
    return true;
  }
  if (state.departure && state.singleId !== null) {
    // M59: the pane is following this finger, down and back up.
    const t = findTouch(touches, state.singleId);
    if (t) {
      const v = callbacks.toViewport(t.clientX, t.clientY);
      state.departure.move(v.x, v.y);
    }
    return true;
  }
  if (state.singleId === null || state.disarmed || state.committed) return false;
  if (callbacks.hasLiveSelection()) {
    // C5: "a selection disarms the swipe for the rest of that touch" — the
    // platform's own long-press just won; stand down and let it extend
    // natively, untouched by us from here on.
    state.disarmed = true;
    return false;
  }
  const t = findTouch(touches, state.singleId);
  if (!t) return false;
  const dx = t.clientX - state.startX;
  const dy = t.clientY - state.startY;

  const direction = declaredTurnDirection(
    dx,
    dy,
    state.edgeStart ? DECLARE_TOUCH_EDGE_PX : DECLARE_TOUCH_DRAG_PX,
  );
  if (direction && !callbacks.canTrackTurn(direction)) {
    // M50.5 B3: a turn this attachment cannot follow to the end. Commit it
    // discretely, at the swipe threshold touch used before B3, so a slightly
    // sliding tap cannot trigger it. Until then it is still a candidate.
    if (Math.abs(dx) < DECLARE_SWIPE_PX) return true;
    state.committed = true;
    callbacks.onCommitTurn(direction);
    return true;
  }
  if (direction) {
    // M50.5 B3: no longer a discrete commit. The drag starts the same
    // grabbed-page gesture the mouse drives, which lifts the page where the
    // finger first landed and follows it; release decides turn or fall back.
    state.committed = true;
    state.drag = callbacks.beginDrag(
      direction,
      callbacks.toViewport(state.startX, state.startY),
      callbacks.toViewport(t.clientX, t.clientY),
    );
    return true;
  }

  if (!callbacks.isEditingSomewhere() && !callbacks.isMidTurn() && declaredDeparture(dx, dy)) {
    // M59: no longer a discrete trigger at a third of the page. The close is
    // scrubbed from here: the pane follows the finger, and release decides.
    state.committed = true;
    state.departure = callbacks.beginDeparture(callbacks.toViewport(state.startX, state.startY));
    const v = callbacks.toViewport(t.clientX, t.clientY);
    state.departure?.move(v.x, v.y);
    return true;
  }

  // Still undeclared — suppress native panning/back-swipe regardless (C2),
  // since no selection exists yet and this single finger is still a live
  // swipe/departure candidate.
  return true;
}

export function handleTouchEnd(state: TouchGestureState, callbacks: TouchGestureCallbacks): void {
  if (state.drag) {
    // M50.5 B3: release. The gesture turns or falls back by the same
    // threshold as the mouse's.
    state.drag.end();
    state.drag = null;
  }
  if (state.departure) {
    // M59: release. Close or reopen, by M57's position-or-velocity rule.
    state.departure.end();
    state.departure = null;
  }
  if (state.pinchIds) {
    callbacks.onPinchCommit(state.pinchLastScale);
    callbacks.onPinchEnd();
    state.pinchIds = null;
    return;
  }
  if (state.singleId !== null && !state.committed && !state.disarmed) {
    // No turn, no departure, no selection — a plain tap.
    callbacks.onTap();
  }
  state.singleId = null;
  state.committed = false;
  state.disarmed = false;
}

/** A system interruption (an incoming call, the OS taking the gesture for
 * itself) — reset tracking without committing. A turn being dragged falls
 * back, a close being scrubbed reopens (M59), and an in-flight, uncommitted
 * pinch is discarded rather than applied. */
export function handleTouchCancel(
  state: TouchGestureState,
  callbacks: Pick<TouchGestureCallbacks, "onPinchEnd">,
): void {
  if (state.pinchIds) callbacks.onPinchEnd();
  state.drag?.cancel();
  state.departure?.cancel();
  Object.assign(state, freshTouchGestureState());
}
